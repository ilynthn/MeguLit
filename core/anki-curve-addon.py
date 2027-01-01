# SPDX-License-Identifier: GPL-3.0-or-later
"""MeguLit：给 AnkiConnect 加一个动作，读和换 Anki 的记忆曲线（FSRS）开关。

AnkiConnect 自己没有这个动作。开关走的是 Anki 保存牌组选项的那条路，别的选项原样交回去，
不重新安排已有的卡（fsrs_reschedule 一直是 False），所以到期日不变。
MeguLit 不问，这里什么都不做。services/anki-curve.cjs 把这个文件放进 Anki 的插件文件夹。
"""
import sys

from aqt import gui_hooks


def _switch(col, on):
    """on 是 None 时只读。这一版 Anki 保证不了到期日不变时返回 None。"""
    from anki import deck_config_pb2 as pb

    request = pb.UpdateDeckConfigsRequest
    fields = request.DESCRIPTOR.fields_by_name
    deck = 1
    now = col.decks.get_deck_configs_for_update(deck)
    if "fsrs_reschedule" not in fields or not hasattr(now, "fsrs"):
        return None
    if on is not None and bool(on) != now.fsrs:
        values = {
            "target_deck_id": deck,
            "configs": [one.config for one in now.all_config if one.config.id == now.current_deck.config_id],
            "limits": now.current_deck.limits,
            "fsrs": bool(on),
            "fsrs_reschedule": False,
        }
        for name in ("card_state_customizer", "new_cards_ignore_review_limit", "apply_all_parent_limits", "fsrs_health_check"):
            if name in fields and hasattr(now, name):
                values[name] = getattr(now, name)
        col.decks.update_deck_configs(request(**values))
        now = col.decks.get_deck_configs_for_update(deck)
    return now.fsrs


def _attach():
    for module in list(sys.modules.values()):
        owner = getattr(module, "AnkiConnect", None)
        api = getattr(getattr(module, "util", None), "api", None)
        if not isinstance(owner, type) or not callable(api):
            continue
        if not hasattr(owner, "megulitCurve"):

            @api()
            def megulitCurve(self, on=None):
                value = _switch(self.collection(), on)
                return {"supported": value is not None, "on": bool(value)}

            owner.megulitCurve = megulitCurve
        return True
    return False


if not _attach():
    # AnkiConnect 的文件夹名排在后面时，等插件都载入了再加
    gui_hooks.main_window_did_init.append(_attach)
