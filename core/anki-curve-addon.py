# SPDX-License-Identifier: GPL-3.0-or-later
"""MeguLit：给 AnkiConnect 加两个动作，AnkiConnect 自己没有。

- megulitCurve：读和换 Anki 的记忆曲线（FSRS）开关。
- megulitCurveOwn：MeguLit 自己的牌组用单独一份选项，从原来那份原样复制，参数由 Anki 按用户的复习记录算。

写入走的都是 Anki 保存牌组选项的那条路，别的选项原样交回去，不重新安排已有的卡
（fsrs_reschedule 一直是 False），所以到期日不变。用户自己的牌组和选项不写。
MeguLit 不问，这里什么都不做。services/anki-curve.cjs 把这个文件放进 Anki 的插件文件夹。
"""
import datetime
import os
import sqlite3
import sys
import tempfile
import threading

from aqt import gui_hooks

PREFIX = "MeguLit · "
# 正在算、算好了还没写、或者没算成的那一次。每份收藏各算各的：换了 Anki 用户，别人的参数不能写进来。
# {收藏的路径: {"reviews", "thread", "params"}}
_work = {}


def _state(col, deck=1):
    return col.decks.get_deck_configs_for_update(deck)


def _write(col, deck, preset, on):
    """把 preset 存好并交给 deck 用，开关是 on。两样都没变时只是原样再存一次。"""
    from anki import deck_config_pb2 as pb

    request = pb.UpdateDeckConfigsRequest
    fields = request.DESCRIPTOR.fields_by_name
    now = _state(col, deck)
    values = {
        "target_deck_id": deck,
        "configs": [preset],
        "limits": now.current_deck.limits,
        "fsrs": bool(on),
        "fsrs_reschedule": False,
    }
    for name in ("card_state_customizer", "new_cards_ignore_review_limit", "apply_all_parent_limits", "fsrs_health_check"):
        if name in fields and hasattr(now, name):
            values[name] = getattr(now, name)
    col.decks.update_deck_configs(request(**values))


def _switch(col, on):
    """on 是 None 时只读。这一版 Anki 保证不了到期日不变时返回 None。"""
    from anki import deck_config_pb2 as pb

    now = _state(col)
    if "fsrs_reschedule" not in pb.UpdateDeckConfigsRequest.DESCRIPTOR.fields_by_name or not hasattr(now, "fsrs"):
        return None
    if on is not None and bool(on) != now.fsrs:
        _write(col, 1, _presets(now)[now.current_deck.config_id], on)
        now = _state(col)
    return now.fsrs


def _presets(now):
    return {one.config.id: one.config for one in now.all_config}


def _params_field(preset):
    """这一版 Anki 用的那个参数字段，名字末尾的数字最大的。"""
    names = [name for name in preset.config.DESCRIPTOR.fields_by_name if name.startswith("fsrs_params_")]
    return max(names, key=lambda name: int(name.rsplit("_", 1)[1]))


def _params(preset):
    return list(getattr(preset.config, _params_field(preset)))


def _look(col, tops, mine, known):
    """MeguLit 的牌组里还没登记过的 → {牌组: 原来的选项}。里面有用户自己的卡的不算。"""
    presets, found = _presets(_state(col)), {}
    for one in col.decks.all_names_and_ids(include_filtered=False):
        if one.id == 1 or str(one.id) in known or not any(one.name == top or one.name.startswith(top + "::") for top in tops):
            continue
        # 25.9 的 did: 展开时少一层括号，后面的条件会失效，所以自己括上
        if col.find_cards(f"(did:{one.id}) -({mine})"):
            continue
        used = col.decks.get(one.id)["conf"]
        found[str(one.id)] = _original(presets, used)
    return found


def _original(presets, used):
    """另一台电脑同步过来的已经在用 MeguLit 那份：按名字找回原来的。"""
    name = presets[used].name if used in presets else ""
    if not name.startswith(PREFIX):
        return used
    return next((key for key, one in presets.items() if one.name == name[len(PREFIX) :]), 1)


def _place(col, decks, on):
    for deck, original in decks.items():
        deck, now = int(deck), _state(col)
        presets = _presets(now)
        if not col.decks.get(deck, default=False) or original not in presets:
            continue
        name = PREFIX + presets[original].name
        own = next((one for one in presets.values() if one.name == name), None)
        if own is None:
            made = col.decks.add_config_returning_id(name, clone_from=col.decks.get_config(original))
            own = _presets(_state(col))[made]
        elif not any(one.use_count for one in now.all_config if one.config.id == own.id):
            # 关过又打开：选项照用户现在的，算好的参数留着
            params = _params(own)
            own.config.CopyFrom(presets[original].config)
            if params:
                field = getattr(own.config, _params_field(own))
                del field[:]
                field.extend(params)
        _write(col, deck, own, on)


def _back(col, decks, on):
    """放回原来的选项。用户在 Anki 里另外换过的不动。"""
    for deck, original in decks.items():
        deck, presets = int(deck), _presets(_state(col))
        there = col.decks.get(deck, default=False)
        if there and there["conf"] in presets and presets[there["conf"]].name.startswith(PREFIX):
            _write(col, deck, presets.get(original) or presets[1], on)


def _reviews(col):
    return col.db.scalar("select count() from revlog where type = 1 and ease between 1 and 4 and cid in (select id from cards where queue != -1)")


def _fit(col, preset):
    """在另一个线程里算。Anki 算的时候会占住收藏，所以只把复习记录抄进一份临时的，没有卡片内容，算完就删。"""
    log = col.db.all("select * from revlog where cid in (select id from cards where queue != -1)")
    cards = col.db.all("select id, ord, mod, type, queue, due, ivl, factor, reps, lapses, left from cards where queue != -1")
    created, settings = col.db.scalar("select crt from col"), {key: col.get_config(key) for key in ("rollover", "creationOffset", "localOffset")}
    before = preset.config.ignore_revlogs_before_date
    since = int(datetime.datetime.strptime(before, "%Y-%m-%d").timestamp() * 1000) if before else 0
    current, steps = _params(preset), len(preset.config.relearn_steps)
    job = {"reviews": _reviews(col), "params": None}

    def run():
        from anki.collection import Collection

        with tempfile.TemporaryDirectory(prefix="megulit-curve-", ignore_cleanup_errors=True) as folder:
            file = os.path.join(folder, "collection.anki2")
            copy = Collection(file)
            for key, value in settings.items():
                if value is not None:
                    copy.set_config(key, value)
            copy.close()
            with sqlite3.connect(file) as db:
                db.execute("update col set crt = ?", (created,))
                db.executemany("insert into revlog values (?,?,?,?,?,?,?,?,?)", log)
                db.executemany(
                    "insert into cards (id, nid, did, ord, mod, usn, type, queue, due, ivl, factor, reps, lapses, left, odue, odid, flags, data)"
                    " values (?1, ?1, 1, ?2, ?3, 0, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, 0, 0, 0, '')",
                    cards,
                )
            db.close()
            copy = Collection(file)
            try:
                answer = copy._backend.compute_fsrs_params(
                    search="deck:*", current_params=current, ignore_revlogs_before_ms=since, num_of_relearning_steps=steps, health_check=False
                )
                job["params"] = list(answer.params)
            finally:
                copy.close()

    # Anki 退出时不等它
    job["thread"] = threading.Thread(target=run, daemon=True)
    _work[col.path] = job
    job["thread"].start()


def _own(col, tops, mine, known, move, back, fit):
    on = _switch(col, None)
    if back:
        _back(col, back, on)
        return {}
    if move:
        _place(col, move, on)
    found = _look(col, tops, mine, known)
    now = _state(col)
    used = {one.config.id for one in now.all_config if one.use_count}
    ours = [one for one in _presets(now).values() if one.name.startswith(PREFIX) and one.id in used]
    answer = {"found": found, "reviews": _reviews(col), "working": False}
    job = _work.get(col.path)
    if job and not job["thread"].is_alive():
        if job["params"] is None:
            # 没算成：这次开着 Anki 就不再试，参数不变
            return {**answer, "personal": any(_params(preset) for preset in ours)}
        del _work[col.path]
        decks = {deck["conf"]: deck["id"] for deck in col.decks.all() if not deck["dyn"]}
        for preset in ours:
            if job["params"] and job["params"] != _params(preset):
                field = getattr(preset.config, _params_field(preset))
                del field[:]
                field.extend(job["params"])
                _write(col, decks[preset.id], preset, on)
        answer["fitted"] = job["reviews"]
    elif job:
        answer["working"] = True
    elif ours and fit and answer["reviews"] >= fit:
        _fit(col, ours[0])
        answer["working"] = True
    answer["personal"] = any(_params(preset) for preset in ours)
    return answer


def _same(connect, profile):
    """MeguLit 问的时候开着的是 profile。这会儿已经换成别的用户，就什么都不写。"""
    if profile is not None and connect.window().pm.name != profile:
        raise Exception("megulit: another profile is open")


def _attach():
    for module in list(sys.modules.values()):
        owner = getattr(module, "AnkiConnect", None)
        api = getattr(getattr(module, "util", None), "api", None)
        if not isinstance(owner, type) or not callable(api):
            continue
        if not hasattr(owner, "megulitCurve"):

            @api()
            def megulitCurve(self, on=None, profile=None):
                _same(self, profile)
                value = _switch(self.collection(), on)
                return {"supported": value is not None, "on": bool(value)}

            @api()
            def megulitCurveOwn(self, tops=(), mine="", known=(), move=None, back=None, fit=0, profile=None):
                _same(self, profile)
                # 用户正在 Anki 里背卡，这次什么都不动
                if self.window().state == "review":
                    return {"busy": True}
                return _own(self.collection(), tops, mine, set(known), move or {}, back or {}, fit)

            owner.megulitCurve = megulitCurve
            owner.megulitCurveOwn = megulitCurveOwn
        return True
    return False


if not _attach():
    # AnkiConnect 的文件夹名排在后面时，等插件都载入了再加
    gui_hooks.main_window_did_init.append(_attach)
