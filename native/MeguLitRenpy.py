# SPDX-License-Identifier: GPL-3.0-or-later
# E301 Ren'Py sentence positions (user 2026-11-10: every engine should place each sentence of a full-screen page where
# the game drew it, with the game's own line breaks, as ISLAND and KiriKiri do). MeguLitRenpy32/64.dll runs this file
# inside the game's own Python (native/renpytext/RenpyText.cpp) every two seconds; the first run that finds Ren'Py
# installs two wrappers, later runs only re-check them (a script reload replaces modules):
#   renpy.character.display_say (and renpy.exports.display_say): a new sentence, NVL when shown by nvl_show_core;
#   renpy.display.render.render_screen: after each frame is laid out, the sentence's Text is looked up in the render
#   tree (Render.render_of), its glyphs are read from its Layout and placed on the virtual screen (config.screen_width
#   x screen_height) through the children offsets and reverse matrices, the way Ren'Py's own focus code does.
# Each sentence is reported once, begin and end in the same frame (the layout already holds every glyph, slow text too):
#   ToMe_RENPY begin|end line=N same=0|1 nvl=0|1 x0= y0= x1= y1= size= sw= sh= n= [text=...]
# same=0 for the first entry of an NVL page (nvl_list holds only it). ADV sentences send one begin with nvl=0, so
# MeguLit keeps its usual single-line reader there.
# Text architecture 3 (docs/text-architecture.md, 2026-11-14: MeguLit draws all game text itself): every located sentence,
# ADV and NVL, also sends one record with the box of each drawn character (core/text-paths.cjs):
#   ToMe_CHARS engine=renpy line=N hidden=0|1 sw= sh= vx= vy= vw= vh= n= rects=x,y,w,h;... text=...
# While HookBridge asks for it (event Local\MeguLitRenpyHide-<pid> set, and the pipe to it connected) the say Text's own
# Render is drawn at alpha 0: Ren'Py lays out, wraps and waits as always, only the pixels of that one Text are left out.
# hidden=1 is sent only after a frame really rendered the sentence that way; when the event is reset the next frame
# draws the text again. Nothing in the game's store, saves or files changes.
# engine-draw (docs/engine-draw-protocol.md, 2026-11-21): MeguLit's control file %TEMP%\MeguLit\draw\<pid>.txt (UTF-16LE,
# `#cfg roles= embed= zh=` then `<sentence without blanks> TAB <start:len:reading|...> TAB <Chinese>`; no file = as before):
#   roles: the speaker's name Text (role=name) is reported with its box when enabled. Standard menu captions
#   (role=choice) are read by the existing menu wrapper, without asking for optional draw roles.
#   embed: once the sentence's replacement is there its say Text gets new text through Text.set_text (ruby as {rb}{rt}
#   tags, the Chinese as a smaller second paragraph) and Ren'Py lays it out and draws it itself; the record carries emb=1|2
#   and the Japanese only. Nothing is hidden while embedding. Lines go to \\.\pipe\MeguLitRenpy-<pid> from a writer thread;
# nothing in the game's store or saves is touched, and every wrapper falls back to the game's own function.
#   embedAll (owner 2026-12-10: the game never draws MeguLit's text; docs/engine-renpy-embed.md): while MeguLit hides the
#   game's text, every Text that shows a dialogue line (the say window, NVL, the history screen), the speaker's name or a menu
#   caption is drawn at alpha 0 from its first frame (Text.render), and the reader draws it at that place: the line as its
#   usual record (hidden=1), the name and the captions as UI items with a box per character (hidden=1), the history rows as
#   one snapshot (role=system id=H:<n>, hidden=1) while ToMe_ENGINE_LOG engine=renpy says the history screen is up. No Text
#   gets other text, the game's own strings (store, history entries, saves) are never changed, and when MeguLit stops hiding
#   every Text is drawn again.
def _megulit_renpy_main():
    import sys
    core = getattr(sys, '_megulit_renpy', None)
    if core is not None:
        try:
            core.refresh()
        except Exception:
            pass
        return
    if 'renpy' not in sys.modules:
        return
    import os, re, threading, time, binascii
    try:
        unichr_ = unichr  # noqa: F821 (Python 2, Ren'Py 7 and older)
        text_types = (str, unicode)  # noqa: F821
    except NameError:
        unichr_ = chr
        text_types = (str,)
    skip = set([0xFEFF, 0xFFFC, 0x200B, 0x200C, 0x200D])
    ruby_tags = re.compile(r'\{(rt|art)\}.*?\{/\1\}')
    blank = re.compile(u'[ \u3000\r\n\t]')
    # embedAll keys: blanks of every kind and U+001F left out (one regex for Python 2 and 3); the rest of the script keeps `blank` as it was
    key_blank = re.compile(u'[\t\n\x0b\x0c\r \x1f\xa0\u1680\u2000-\u200a\u2028\u2029\u202f\u205f\u3000\ufeff]')

    class Core(object):
        def __init__(self):
            self.line = 0
            self.cur = None
            self.status = ''
            self.queue = []
            self.lock = threading.Lock()
            self.wake = threading.Event()
            self.sink = getattr(sys, '_megulit_renpy_sink', None)
            self.pipe_name = '\\\\.\\pipe\\MeguLitRenpy-%d' % os.getpid()
            self.connected = self.sink is not None
            self.hide_event = None
            self.hide_tried = 0.0
            self.page, self.want, self.hidden = [], False, []
            self.embedded = []
            self.restart_pending = False
            self.name_visible = False
            self.cfg, self.emb, self.ctl_raw, self.ctl_at, self.ui, self.menu = {'roles': 0, 'embed': 0, 'zh': 1, 'embedAll': 0}, {}, None, 0.0, 0, None
            # embedAll state: the keys of lines / names said or kept in the history, the Texts rendered lately (redrawn when
            # the mode comes on), whether the history screen is up and the history rows last reported
            self.full, self.said, self.names, self.log_keys, self.log_sig = False, set(), set(), set(), None
            self.recent, self.who_widget, self.refresh_full, self.key_memo = {}, None, False, {}
            self.log_up, self.log_rows = False, None
            if self.sink is None:
                t = threading.Thread(target=self.writer, name='MeguLitRenpy')
                t.daemon = True
                t.start()

        # ---- output ---------------------------------------------------------------------------------------------------
        def send(self, s):
            s = s.replace('\r', ' ').replace('\n', '\x1f')
            if self.sink is not None:
                self.sink(s)
                return
            with self.lock:
                if len(self.queue) >= 512:
                    self.queue.pop(0)
                self.queue.append(s)
            self.wake.set()

        def writer(self):
            pipe = None
            while True:
                self.wake.wait(5)
                self.wake.clear()
                with self.lock:
                    items, self.queue = self.queue, []
                if not items:
                    continue
                if pipe is None:
                    try:
                        pipe = open(self.pipe_name, 'wb', 0)
                        items.insert(0, 'ToMe_RENPY status ' + self.status)
                        self.connected = True
                    except Exception:
                        pipe = None
                        self.connected = False
                        time.sleep(1)
                        continue
                try:
                    pipe.write(('\n'.join(items) + '\n').encode('utf-8'))
                    pipe.flush()
                except Exception:
                    try:
                        pipe.close()
                    except Exception:
                        pass
                    pipe = None
                    self.connected = False

        def set_status(self, value):
            if value != self.status:
                self.status = value
                self.send('ToMe_RENPY status ' + value)

        # ---- engine-draw control ---------------------------------------------------------------------------------------
        def ctl(self):
            now = time.time()
            if now - self.ctl_at < 0.3:
                return
            self.ctl_at = now
            path = getattr(sys, '_megulit_renpy_ctl', None) or os.path.join(os.environ.get('TEMP') or os.environ.get('TMP') or '.', 'MeguLit', 'draw', '%d.txt' % os.getpid())
            try:
                with open(path, 'rb') as f:
                    data = f.read(1024 * 1024 + 1)
            except Exception:
                data = b''
            if len(data) > 1024 * 1024:
                data = b''
            if data == self.ctl_raw:
                if not self.cfg.get('embed') and self.embedded:
                    self.restore_embed()
                return
            self.ctl_raw = data
            cfg, emb = {'roles': 0, 'embed': 0, 'zh': 1, 'embedAll': 0}, {}
            try:
                if data[:2] == b'\xff\xfe':
                    text = data[2:].decode('utf-16le')
                elif len(data) > 1 and data[1:2] == b'\x00':
                    text = data.decode('utf-16le')
                else:
                    text = (data[3:] if data[:3] == b'\xef\xbb\xbf' else data).decode('utf-8')
                first = text.index(u'\n')
                header = text[:first].rstrip(u'\r')
                if len(header) > 1024 or any(ord(ch) > 127 or ord(ch) < 32 and ch != u'\t' for ch in header):
                    raise ValueError('invalid control header')
                tokens = re.split(u'[ \t]+', header)
                if len(tokens) < 2 or tokens[0] != u'#cfg':
                    raise ValueError('missing first cfg line')
                seen = set()
                for token in tokens[1:]:
                    match = re.match(u'^([A-Za-z][A-Za-z0-9]*)=([01])$', token)
                    if match is None or match.group(0) != token or match.group(1) in seen:
                        raise ValueError('invalid or duplicate control token')
                    key = match.group(1)
                    seen.add(key)
                    if key in cfg:
                        cfg[key] = int(match.group(2))
            except Exception:
                text = u''
                cfg = {'roles': 0, 'embed': 0, 'zh': 1, 'embedAll': 0}
            for ln in text.split(u'\n')[1:-1]:
                ln = ln.rstrip(u'\r')
                parts = ln.split(u'\t')
                if len(parts) < 2 or not parts[0] or ln.startswith(u'#'):
                    continue
                spans = []
                for one in parts[1].split(u'|'):
                    bits = one.split(u':', 2)
                    try:
                        if len(bits) == 3 and bits[2]:
                            spans.append((int(bits[0]), int(bits[1]), bits[2]))
                    except Exception:
                        pass
                emb[parts[0]] = (spans, (parts[2] if len(parts) > 2 else u'').replace(u'\x1f', u'\n'))
            restored = self.restore_embed()
            if not restored:
                cfg['embed'] = 0
            if self.cfg.get('roles') and not cfg.get('roles'):
                self.ui_empty('name', 'N:')
                self.name_visible = False
            if self.cur is not None:
                self.cur['who_sent'] = False
            self.cfg, self.emb = cfg, emb

        def restore_embed(self):
            pending, restored = [], False
            for d, original, replacement, c, bounds in self.embedded:
                try:
                    # Do not overwrite a newer value that the engine set independently.
                    if self.text_of(d) == replacement:
                        d.set_text(original)
                        if self.text_of(d) != original:
                            raise RuntimeError('Text refused original restoration')
                        for attr, value in bounds.items():
                            setattr(d, attr, value)
                        self.redraw(d)
                        restored = True
                    c['wanted'].discard(replacement)
                    c['flat'], c['emb'], c['jp_n'], c['emb_tried'], c['done'] = None, 0, 0, False, False
                except Exception:
                    pending.append((d, original, replacement, c, bounds))
            self.embedded = pending
            if restored:
                # Redraw requested from inside render_screen may otherwise remain behind a cached screen Render.
                # Let the interaction rebuild it before reporting the restored original's layout.
                if self.cur is not None:
                    self.cur['settle_frames'] = 2
                self.restart_pending = True
            if pending:
                self.set_status('error embed restore pending')
            return not pending

        def hide_wanted(self):
            if self.cfg.get('embed') and not self.cfg.get('embedAll'):
                return False
            if not self.connected:
                return False
            test = getattr(sys, '_megulit_renpy_hide', None)
            if test is not None:
                return bool(test())
            try:
                import ctypes
                k32 = ctypes.windll.kernel32
                if not self.hide_event:
                    now = time.time()
                    if now - self.hide_tried < 1.0:
                        return False
                    self.hide_tried = now
                    self.hide_event = k32.OpenEventW(0x00100000, False, u'Local\\MeguLitRenpyHide-%d' % os.getpid())
                    if not self.hide_event:
                        return False
                return k32.WaitForSingleObject(self.hide_event, 0) == 0
            except Exception:
                return False

        def redraw(self, d):
            try:
                if d is not None:
                    sys.modules['renpy.display.render'].redraw(d, 0)
            except Exception:
                pass

        def invisible(self, r):
            # Ren'Py 7 (gl) honours Render.alpha; the gl2 renderer (Ren'Py 7.4+, 8) ignores it and draws alpha through
            # its "renpy.alpha" shader, as Transform(alpha=...) does (live check 2026-11-14, Ren'Py 8.4: alpha alone
            # left the text on screen).
            r.alpha = 0.0
            if getattr(sys.modules.get('renpy.display.render'), 'models', False):
                r.add_shader('renpy.alpha')
                r.add_uniform('u_renpy_alpha', 0.0)
                r.add_uniform('u_renpy_over', 0.0)

        def is_invisible(self, r):
            if getattr(r, 'alpha', 1.0) != 0.0:
                return False
            if getattr(sys.modules.get('renpy.display.render'), 'models', False):
                u = getattr(r, 'uniforms', None) or {}
                return u.get('u_renpy_alpha', 1.0) == 0.0
            return True

        def unhide(self):
            # MeguLit stopped asking (or went away): every Render drawn invisible is visible again, at once
            items, self.hidden = self.hidden, []
            for d, r in items:
                try:
                    r.alpha = 1.0
                    u = getattr(r, 'uniforms', None)
                    if u and 'u_renpy_alpha' in u:
                        u['u_renpy_alpha'] = 1.0
                        u['u_renpy_over'] = 1.0
                except Exception:
                    pass
                self.redraw(d)

        def num(self, n):
            n = round(float(n), 2)
            return ('%d' % n) if n == int(n) else ('%s' % n)

        def chars_text(self, c):
            v = c['view']
            return 'ToMe_CHARS engine=renpy line=%d hidden=%d sw=%d sh=%d vx=%s vy=%s vw=%s vh=%s n=%d rects=%s%s text=%s' % (
                c['line'], 1 if c['hid'] else 0, c['sw'], c['sh'], v[0], v[1], v[2], v[3], len(c['rects']),
                ';'.join(','.join(self.num(n) for n in r) for r in c['rects']),
                ((' emb=%d' % c['emb']) if c.get('emb') else '') + c.get('ruby', ''), c['text'])

        def ruby_wire(self, spans, count):
            if not spans or len(spans) > 64:
                return ''
            fields, end = [], 0
            for start, length, reading in spans:
                if start < end or length < 1 or length > 80 or start + length > count:
                    return ''
                if not reading or len(reading) > 160 or any(ord(ch) < 32 or 0x7f <= ord(ch) <= 0x9f or 0xd800 <= ord(ch) <= 0xdfff for ch in reading):
                    return ''
                fields.append('%d:%d:%s' % (start, length, binascii.hexlify(reading.encode('utf-16-be')).decode('ascii')))
                end = start + length
            token = '|'.join(fields)
            return (' ruby=' + token) if len(token) <= 8192 else ''

        def viewport(self):
            # where the virtual screen sits in the window (letterbox), drawable pixels = client pixels on Windows
            draw = getattr(sys.modules.get('renpy.display'), 'draw', None)
            for name in ('drawable_viewport', 'physical_box'):
                b = getattr(draw, name, None)
                try:
                    if b is not None and len(b) == 4 and b[2] > 0 and b[3] > 0:
                        return tuple(self.num(n) for n in b)
                except Exception:
                    pass
            return ('0', '0', '0', '0')

        def line_text(self, kind, c, box):
            s = 'ToMe_RENPY %s line=%d same=%d nvl=%d x0=%d y0=%d x1=%d y1=%d size=%d sw=%d sh=%d n=%d' % (
                kind, c['line'], c['same'], c['nvl'], box[0], box[1], box[2], box[3], box[4], box[5], box[6], box[7])
            if kind == 'end':
                s += ' text=' + box[8]
            return s

        # ---- install --------------------------------------------------------------------------------------------------
        def refresh(self):
            m = sys.modules
            rr, tt, ch = m.get('renpy.display.render'), m.get('renpy.text.text'), m.get('renpy.character')
            if rr is None or tt is None or ch is None or not hasattr(rr, 'render_screen') or not hasattr(ch, 'display_say'):
                self.set_status('wait renpy')
                return
            self.Text, self.Render, self.identity = tt.Text, rr.Render, getattr(rr, 'IDENTITY', None)
            self.ch = ch
            if not getattr(rr.render_screen, '_megulit', False):
                rr.render_screen = self.same_as(self.wrap_screen(rr.render_screen), rr.render_screen)
            if hasattr(tt.Text, 'render') and not getattr(tt.Text.render, '_megulit', False):
                tt.Text.render = self.wrap_text_render(tt.Text.render)
            # One wrapper per original function, shared by every module that holds it, so a save that refers to the function
            # (pickled by module and name) finds this very object. The game's store is never written: a store variable
            # changed after start is saved, and Ren'Py could not save at all with a wrapper in it (live 2026-12-08, 7.3.5:
            # PicklingError on store.menu). Script menus that call store.menu are found from the choice screen instead.
            ex, r = m.get('renpy.exports'), m.get('renpy')
            for name, wrap in (('display_say', self.wrap_say), ('display_menu', self.wrap_menu)):
                made = {}
                for owner in (ch, ex, r):
                    orig = getattr(owner, name, None) if owner is not None else None
                    if orig is None or getattr(orig, '_megulit', False):
                        continue
                    if id(orig) not in made:
                        made[id(orig)] = (orig, self.same_as(wrap(orig), orig))
                    setattr(owner, name, made[id(orig)][1])
            self.set_status('ok')

        def same_as(self, wrapper, orig):
            # pickle finds a function by its module and name: the wrapper takes the original's
            for attr in ('__module__', '__name__', '__qualname__'):
                try:
                    if hasattr(orig, attr):
                        setattr(wrapper, attr, getattr(orig, attr))
                except Exception:
                    pass
            return wrapper

        def menu_frame(self):
            # a menu shown by the script (store.menu, bound before MeguLit came) is found from its choice screen
            m = self.menu
            screens = sys.modules.get('renpy.display.screen')
            get_screen = getattr(screens, 'get_screen', None)
            screen = get_screen(m['screen'] if m else 'choice') if get_screen else None
            items = getattr(screen, 'scope', {}).get('items') if screen is not None else None
            if not items:
                if m is not None and m.get('auto'):
                    if m.get('sent'):
                        self.ui_empty('choice', 'C:')
                    self.menu = None
                return
            if m is not None:
                return
            caps = []
            for it in items:
                label = it[0] if isinstance(it, (list, tuple)) and it else getattr(it, 'caption', None)
                action = it[1] if isinstance(it, (list, tuple)) and len(it) > 1 else getattr(it, 'action', None)
                if isinstance(label, text_types) and label and action is not None:
                    caps.append(label)
            if caps:
                self.menu = {'caps': caps, 'keys': set(self.key_str(cap) for cap in caps), 'screen': 'choice', 'frames': 0, 'sent': None, 'auto': True}

        def wrap_menu(self, orig):
            core = self

            def display_menu(items, *a, **k):
                try:
                    caps = []
                    for it in items or ():
                        label = it[0] if isinstance(it, (list, tuple)) and it else getattr(it, 'caption', None)
                        value = it[1] if isinstance(it, (list, tuple)) and len(it) > 1 else True
                        if isinstance(label, text_types) and label and value is not None:
                            caps.append(label)
                    core.menu = {'caps': caps, 'keys': set(core.key_str(cap) for cap in caps), 'screen': k.get('screen', 'choice'), 'frames': 0, 'sent': None} if caps else None
                except Exception:
                    core.menu = None
                try:
                    return orig(items, *a, **k)
                finally:
                    try:
                        if core.menu is not None and core.menu.get('sent'):
                            core.ui_empty('choice', 'C:')
                    except Exception:
                        pass
                    core.menu = None
            display_menu._megulit = True
            return display_menu

        def wrap_text_render(self, orig):
            core = self

            def render(d, *a, **k):
                hide = False
                try:
                    core.remember(d)
                    hide = core.want and core.hides(d)
                except Exception as e:
                    core.set_status('error hide %s' % (e,))
                rv = orig(d, *a, **k)
                try:
                    if hide:
                        core.invisible(rv)
                        core.hidden.append((d, rv))
                        del core.hidden[:-512]
                except Exception:
                    pass
                return rv
            render._megulit = True
            return render

        def wrap_screen(self, orig):
            core = self

            def render_screen(*a, **k):
                try:
                    core.ctl()
                except Exception:
                    pass
                core.want = core.hide_wanted()
                try:
                    # before the frame is laid out: a menu's captions are known before their first frame
                    core.menu_frame()
                    core.full_frame()
                except Exception as e:
                    core.set_status('error embed %s' % (e,))
                if not core.want and core.hidden:
                    core.unhide()
                rv = orig(*a, **k)
                c = core.cur
                if c is not None and not c['done']:
                    try:
                        if c.get('settle_frames', 0):
                            c['settle_frames'] -= 1
                        else:
                            core.locate(rv, c)
                    except Exception as e:
                        c['done'] = True
                        core.set_status('error locate %s' % (e,))
                if c is not None and c['rects'] is not None:
                    # hidden = this sentence's Text is drawn from a Render at alpha 0 (a cached one counts: Ren'Py
                    # draws the same object again); a Text rendered before hiding was asked for is re-rendered.
                    hid = core.want and any(d is c['d'] and core.is_invisible(r) for d, r in core.hidden)
                    if core.want and not hid:
                        core.redraw(c['d'])
                    if hid != c['hid']:
                        c['hid'] = hid
                        core.send(core.chars_text(c))
                try:
                    core.menu_frame()
                    core.draw_choices(rv)
                    core.draw_roles(rv)
                    core.draw_log(rv)
                    core.draw_embed(c)
                except Exception as e:
                    core.set_status('error draw %s' % (e,))
                if core.restart_pending:
                    core.restart_pending = False
                    ex = sys.modules.get('renpy.exports')
                    if ex is not None and hasattr(ex, 'restart_interaction'):
                        ex.restart_interaction()
                return rv
            render_screen._megulit = True
            return render_screen

        def wrap_say(self, orig):
            core = self

            def display_say(*a, **k):
                try:
                    who = a[0] if len(a) > 0 else k.get('who')
                    what = a[1] if len(a) > 1 else k.get('what')
                    show = a[2] if len(a) > 2 else k.get('show_function')
                    core.say(what, show)
                    if core.cur is not None:
                        core.cur['who'] = who if isinstance(who, text_types) and who else None
                        if core.cfg.get('embedAll'):
                            core.said.update(core.key_str(w) for w in core.cur['wanted'])
                            if core.cur['who']:
                                core.names.add(core.key_str(who))
                            if len(core.said) > 8192 or len(core.names) > 1024:
                                core.said, core.names = set(core.key_str(w) for w in core.cur['wanted']), set()
                except Exception as e:
                    core.set_status('error say %s' % (e,))
                return orig(*a, **k)
            display_say._megulit = True
            return display_say

        # ---- a new sentence -------------------------------------------------------------------------------------------
        def say(self, what, show):
            if not isinstance(what, text_types):
                return
            self.line += 1
            name = getattr(show, '__name__', '') or ''
            nvl = 1 if 'nvl' in name.lower() else 0
            same = 0
            if nvl:
                store = sys.modules.get('store')
                lst = getattr(store, 'nvl_list', None)
                same = 1 if lst and len(lst) > 1 else 0
            wanted = set([what])
            try:
                wanted.add(self.ch.DialogueTextTags(what).text)
            except Exception:
                pass
            c = {'line': self.line, 'same': same, 'nvl': nvl, 'wanted': wanted, 'flat': None, 'frames': 0, 'done': False,
                 'd': None, 'rects': None, 'hid': False, 'text': '', 'view': None, 'sw': 0, 'sh': 0, 'who': None, 'who_sent': False,
                 'emb': 0, 'jp_n': 0, 'emb_tried': False}
            self.cur = c
            # what is hidden: the sentences of the page on screen (an NVL page keeps its earlier ones), else this one
            self.page = (self.page + [c])[-32:] if nvl and same else [c]
            if not nvl:
                # ADV: the page protocol keeps its single begin; the sentence is still located for its character boxes
                self.send(self.line_text('begin', c, (0, 0, 0, 0, 0, 0, 0, 0)))

        def flat_wanted(self, c):
            if c['flat'] is None:
                c['flat'] = set()
                try:
                    ex = sys.modules.get('renpy.text.extras')
                    for w in c['wanted']:
                        v = ruby_tags.sub('', w)
                        if ex is not None:
                            v = ex.filter_text_tags(v, allow=[])
                        c['flat'].add(blank.sub('', v))
                except Exception:
                    pass
            return c['flat']

        def matches(self, d, c):
            for v in (getattr(d, 'text_parameter', None), getattr(d, 'text', None)):
                if isinstance(v, (list, tuple)) and len(v) == 1:
                    v = v[0]
                if isinstance(v, text_types) and v in c['wanted']:
                    return True
            return False

        # ---- the frame ------------------------------------------------------------------------------------------------
        def locate(self, rv, c):
            c['frames'] += 1
            if c['frames'] > 240:
                c['done'] = True
                self.set_status('ok miss line=%d' % c['line'])
                return
            loose = []
            stack, seen = [(rv, 0.0, 0.0, None)], 0
            while stack:
                node, x, y, rev = stack.pop()
                seen += 1
                if seen > 20000:
                    break
                r = getattr(node, 'reverse', None)
                if r is not None and r is not self.identity:
                    rev = r if rev is None else rev * r
                for d in (getattr(node, 'render_of', None) or ()):
                    if isinstance(d, self.Text):
                        if self.matches(d, c):
                            if self.report(d, c, x, y, rev):
                                return
                        else:
                            loose.append((d, x, y, rev))
                kids = getattr(node, 'children', None) or ()
                for e in reversed(kids):
                    child = e[0]
                    if not isinstance(child, self.Render):
                        continue
                    xo, yo = e[1], e[2]
                    if rev is not None:
                        xo, yo = rev.transform(xo, yo)
                    stack.append((child, x + xo, y + yo, rev))
            # No Text holds the string as given (a screen that rebuilt it): compare what is drawn, ruby left out.
            flat = self.flat_wanted(c)
            for d, x, y, rev in loose[:64]:
                rows = self.rows(d, with_ruby=True)
                if rows and rows[0] and blank.sub('', ''.join(''.join(r[1]) for r in rows[0])) in flat:
                    if self.report(d, c, x, y, rev, rows):
                        return

        def native_ruby(self, d, layout, positions, shown):
            # 8.4.0.25071206: Text.Layout keeps the same glyph objects before and after line breaking.
            # Read the original sequence, then map identities to emitted rectangles. Never search for base text.
            r = sys.modules.get('renpy')
            config = sys.modules.get('renpy.config')
            if tuple(getattr(r, 'version_tuple', ()))[:4] != (8, 4, 0, 25071206):
                return []
            if getattr(getattr(d, 'style', None), 'vertical', False) or getattr(config, 'rtl', False):
                return []
            paragraphs = getattr(layout, 'paragraph_glyphs', None)
            if not paragraphs:
                return []
            glyphs = []
            for paragraph in paragraphs:
                if len(glyphs) + len(paragraph) > 20000:
                    return []
                glyphs.extend(paragraph)
            if any(getattr(g, 'rtl', False) for g in glyphs):
                return []
            spans, base, last, i = [], [], -1, 0
            while i < len(glyphs):
                g = glyphs[i]
                kind = getattr(g, 'ruby', 0)
                # ruby_t in textsupport.pxd: NONE=0, BOTTOM=1, TOP=2, ALT=3.
                if kind in (0, 1):
                    if kind == 1 and last == 1:
                        base.append(g)
                    else:
                        base = [g]
                    last, i = kind, i + 1
                    continue
                if kind not in (2, 3):
                    return []
                reading, visible = [], True
                while i < len(glyphs) and getattr(glyphs[i], 'ruby', 0) == kind:
                    g = glyphs[i]
                    code = getattr(g, 'character', 0)
                    if code < 32 or code > 0x10ffff or 0x7f <= code <= 0x9f or 0xd800 <= code <= 0xdfff or code in skip:
                        return []
                    reading.append(unichr_(code))
                    if len(reading) > 160:
                        return []
                    visible = visible and id(g) in shown
                    i += 1
                indices = [positions.get(id(g), -1) for g in base]
                if visible and indices and indices[0] >= 0 and indices == list(range(indices[0], indices[0] + len(indices))):
                    spans.append((indices[0], len(indices), u''.join(reading)))
                    if len(spans) > 64:
                        return []
                last = kind
            return spans

        def rows(self, d, with_ruby=False):
            get = getattr(d, 'get_layout', None)
            layout = get() if get is not None else None
            lines = getattr(layout, 'lines', None) if layout is not None else None
            if not lines:
                return None
            ox, oy = getattr(layout, 'xoffset', 0) or 0, getattr(layout, 'yoffset', 0) or 0
            unscale = getattr(layout, 'unscale_pair', None) or (lambda a, b: (a, b))
            out, positions, shown, count = [], {}, set(), 0
            for ln in lines:
                chars, xs, ws = [], [], []
                for g in ln.glyphs:
                    code = getattr(g, 'character', 0)
                    shown.add(id(g))
                    if code < 32 or code in skip or getattr(g, 'ruby', 0) in (2, 3):
                        continue
                    if code > 0x10ffff or 0xd800 <= code <= 0xdfff or id(g) in positions or count >= 4000:
                        return None
                    positions[id(g)] = count
                    count += 1
                    gx, gy = unscale(g.x + ox, ln.y + oy)
                    chars.append(unichr_(code))
                    xs.append(gx)
                    ws.append(unscale(getattr(g, 'advance', 0) or getattr(g, 'width', 0) or 0, 0)[0])
                if chars:
                    # a glyph without its own width (some builds) spans to the next one on its row
                    for i in range(len(ws)):
                        if ws[i] <= 0:
                            ws[i] = (xs[i + 1] - xs[i]) if i + 1 < len(xs) and xs[i + 1] > xs[i] else (ws[i - 1] if i else unscale(0, ln.height)[1])
                    top_y = unscale(0, ln.y + oy)[1]
                    out.append((top_y, chars, xs, unscale(0, ln.height)[1], ws))
            return (out, self.native_ruby(d, layout, positions, shown)) if with_ruby else out

        def cut(self, rows, left, pattern=None):
            # the rows of a replacement up to its Japanese: the first `left` characters that are not blank
            out = []
            for row in rows:
                if left <= 0:
                    break
                keep = [i for i, ch in enumerate(row[1]) if not (pattern or blank).match(ch)][:left]
                n = (keep[-1] + 1) if keep else 0
                out.append((row[0], row[1][:n], row[2][:n], row[3], row[4][:n]))
                left -= len(keep)
            return [r for r in out if r[1]]

        def report(self, d, c, x, y, rev, rows=None):
            drawn = rows if rows is not None else self.rows(d, with_ruby=True)
            if not drawn or not drawn[0]:
                return False
            rows, ruby = drawn
            if c.get('jp_n'):
                rows = self.cut(rows, c['jp_n'])
                if not rows:
                    return False
            pts, rects = [], []
            for top_y, chars, xs, h, ws in rows:
                for gx, gw in zip(xs, ws):
                    px, py = (rev.transform(gx, top_y) if rev is not None else (gx, top_y))
                    qx, qy = (rev.transform(gx + gw, top_y + h) if rev is not None else (gx + gw, top_y + h))
                    pts.append((x + px, y + py))
                    rects.append((x + min(px, qx), y + min(py, qy), abs(qx - px), abs(qy - py)))
            size = getattr(getattr(d, 'style', None), 'size', None)
            if not isinstance(size, (int, float)) or size <= 0:
                size = rows[0][3]
            if rev is not None:
                a, b = rev.transform(0, 0), rev.transform(0, size)
                size = abs(b[1] - a[1]) or size
            config = sys.modules.get('renpy.config')
            sw, sh = getattr(config, 'screen_width', 0) or 0, getattr(config, 'screen_height', 0) or 0
            text = '\n'.join(''.join(r[1]) for r in rows)
            n = sum(len(r[1]) for r in rows)
            if c.get('emb'):
                ruby = c.get('embedded_native_ruby', [])
            else:
                c['native_ruby'], c['native_text'] = ruby, text
            c['ruby'] = self.ruby_wire(ruby, n)
            xs0 = [p[0] for p in pts]
            first_y, last_y = pts[0][1], pts[-1][1]
            box = (int(round(min(xs0))), int(round(first_y)), int(round(max(xs0))), int(round(max(last_y, first_y))),
                   int(round(size)), int(sw), int(sh), n, text)
            c['done'] = True
            if c['nvl']:
                self.send(self.line_text('begin', c, box))
                self.send(self.line_text('end', c, box))
            c['d'], c['rects'], c['text'], c['sw'], c['sh'], c['view'] = d, rects, text.replace('\n', '\x1f'), int(sw), int(sh), self.viewport()
            c['hid'] = self.want and any(h is d and self.is_invisible(r) for h, r in self.hidden)
            self.send(self.chars_text(c))
            return True

        # ---- engine-draw: roles ----------------------------------------------------------------------------------------
        def walk(self, rv, actions=False, clips=False):
            # clips: also the screen area a Text is cut to (a viewport's clipping Render, the history screen scrolled)
            stack, seen = [(rv, 0.0, 0.0, None, None, None)], 0
            while stack:
                node, x, y, rev, action, clip = stack.pop()
                seen += 1
                if seen > 20000:
                    return
                r = getattr(node, 'reverse', None)
                if r is not None and r is not self.identity:
                    rev = r if rev is None else rev * r
                if clips and getattr(node, 'clipping', False) and rev is None:
                    w, h = getattr(node, 'width', 0) or 0, getattr(node, 'height', 0) or 0
                    box = (x, y, x + w, y + h)
                    clip = box if clip is None else (max(clip[0], box[0]), max(clip[1], box[1]), min(clip[2], box[2]), min(clip[3], box[3]))
                for d in (getattr(node, 'render_of', None) or ()):
                    button = getattr(sys.modules.get('renpy.display.behavior'), 'Button', None)
                    if actions and button is not None and isinstance(d, button):
                        action = getattr(d, 'action', None)
                    if isinstance(d, self.Text):
                        yield (d, x, y, rev, action) if actions else (d, x, y, rev, clip) if clips else (d, x, y, rev)
                for e in reversed(getattr(node, 'children', None) or ()):
                    child = e[0]
                    if not isinstance(child, self.Render):
                        continue
                    xo, yo = e[1], e[2]
                    if rev is not None:
                        xo, yo = rev.transform(xo, yo)
                    stack.append((child, x + xo, y + yo, rev, action, clip))

        def text_of(self, d):
            for v in (getattr(d, 'text_parameter', None), getattr(d, 'text', None)):
                if isinstance(v, (list, tuple)) and len(v) == 1:
                    v = v[0]
                if isinstance(v, text_types):
                    return v
            return None

        def box(self, d, x, y, rev):
            rows = self.rows(d)
            if not rows:
                return None
            pts = []
            for top_y, chars, xs, h, ws in rows:
                for gx, gw in zip(xs, ws):
                    for qx, qy in ((gx, top_y), (gx + gw, top_y + h)):
                        px, py = rev.transform(qx, qy) if rev is not None else (qx, qy)
                        pts.append((x + px, y + py))
            x0, y0 = min(p[0] for p in pts), min(p[1] for p in pts)
            return (x0, y0, max(p[0] for p in pts) - x0, max(p[1] for p in pts) - y0), blank.sub('', ''.join(''.join(r[1]) for r in rows))

        def ui_send(self, role, uid, box, text, line):
            config = sys.modules.get('renpy.config')
            sw, sh, v = getattr(config, 'screen_width', 0) or 0, getattr(config, 'screen_height', 0) or 0, self.viewport()
            self.send('ToMe_CHARS engine=renpy line=%d hidden=0 sw=%d sh=%d vx=%s vy=%s vw=%s vh=%s n=0 rects= role=%s id=%s box=%s text=%s' % (
                line, int(sw), int(sh), v[0], v[1], v[2], v[3], role, uid, ','.join(self.num(n) for n in box), text))

        def char_rows(self, d, x, y, rev, clip=None):
            # embedAll: the rows of a Text drawn at alpha 0, one box per character (ruby left out), the rows outside clip left out
            out = []
            for top_y, chars, xs, h, ws in self.rows(d) or ():
                rects = []
                for gx, gw in zip(xs, ws):
                    px, py = (rev.transform(gx, top_y) if rev is not None else (gx, top_y))
                    qx, qy = (rev.transform(gx + gw, top_y + h) if rev is not None else (gx + gw, top_y + h))
                    rects.append((x + min(px, qx), y + min(py, qy), abs(qx - px), abs(qy - py)))
                mid = rects[0][1] + rects[0][3] / 2.0
                if clip is not None and not (clip[1] <= mid < clip[3]):
                    continue
                out.append((u''.join(chars), rects))
            return out

        def ui_send_rows(self, role, uid, rows, line):
            # a name, caption or history row the game draws at alpha 0: the reader draws it at the game's own place (hidden=1)
            rects = [r for _, rs in rows for r in rs]
            x0, y0 = min(r[0] for r in rects), min(r[1] for r in rects)
            box = (x0, y0, max(r[0] + r[2] for r in rects) - x0, max(r[1] + r[3] for r in rects) - y0)
            config = sys.modules.get('renpy.config')
            sw, sh, v = getattr(config, 'screen_width', 0) or 0, getattr(config, 'screen_height', 0) or 0, self.viewport()
            self.send('ToMe_CHARS engine=renpy line=%d hidden=1 sw=%d sh=%d vx=%s vy=%s vw=%s vh=%s n=%d rects=%s role=%s id=%s box=%s text=%s' % (
                line, int(sw), int(sh), v[0], v[1], v[2], v[3], len(rects), ';'.join(','.join(self.num(n) for n in r) for r in rects),
                role, uid, ','.join(self.num(n) for n in box), u'\n'.join(t for t, _ in rows)))

        def ui_empty(self, role, uid):
            self.ui += 1
            self.ui_send(role, uid, (0, 0, 0, 0), '', self.ui)

        def draw_roles(self, rv):
            if not self.cfg.get('roles') and not self.full:
                return
            c = self.cur
            if c is not None and not c.get('who') and not c['who_sent']:
                c['who_sent'] = True
                if self.name_visible:
                    self.ui_empty('name', 'N:')
                    self.name_visible = False
            if c is not None and c.get('who') and not c['who_sent']:
                screens = sys.modules.get('renpy.display.screen')
                get_widget = getattr(screens, 'get_widget', None)
                who = get_widget('say', 'who') if get_widget else None
                for d, x, y, rev in self.walk(rv):
                    if d is who and d is not c['d']:
                        if self.full:
                            # embedAll: the name is drawn at alpha 0, the reader draws it in its place
                            rows = self.char_rows(d, x, y, rev)
                            if rows:
                                c['who_sent'] = True
                                self.name_visible = True
                                self.ui += 1
                                self.ui_send_rows('name', 'N:0', rows, self.ui)
                            break
                        b = self.box(d, x, y, rev)
                        if b:
                            c['who_sent'] = True
                            self.name_visible = True
                            self.ui += 1
                            self.ui_send('name', 'N:0', b[0], b[1], self.ui)
                        break
        def draw_choices(self, rv):
            m = self.menu
            if m is not None and not m.get('sent'):
                m['frames'] += 1
                screens = sys.modules.get('renpy.display.screen')
                get_screen = getattr(screens, 'get_screen', None)
                screen = get_screen(m['screen']) if get_screen else None
                entries = getattr(screen, 'scope', {}).get('items', ()) if screen is not None else ()
                entries = [entry for entry in entries if getattr(entry, 'action', None) is not None]
                if len(entries) != len(m['caps']):
                    return
                found = {}
                for d, x, y, rev, action in self.walk(rv, actions=True):
                    t = self.text_of(d)
                    for i, entry in enumerate(entries):
                        if action is not getattr(entry, 'action', None):
                            continue
                        ok = t == getattr(entry, 'caption', None) and t == m['caps'][i]
                        if ok and self.rows(d):
                            found[i] = (d, x, y, rev) if i not in found else None
                if len(found) == len(m['caps']) or (found and m['frames'] > 30):
                    m['sent'] = True
                    self.ui += 1
                    for i, cap in enumerate(m['caps']):
                        if not found.get(i):
                            continue
                        if self.full:
                            # embedAll: the caption is drawn at alpha 0, the reader draws it in its place
                            rows = self.char_rows(*found[i])
                            if rows:
                                self.ui_send_rows('choice', 'C:%d' % i, rows, self.ui)
                            continue
                        b = self.box(*found[i])
                        if b:
                            self.ui_send('choice', 'C:%d' % i, b[0], b[1], self.ui)

        # ---- embedAll: every dialogue, name, caption and history Text is drawn at alpha 0 ---------------------------------
        def uni(self, v):
            if isinstance(v, bytes) and not isinstance(v, type(u'')):
                return v.decode('utf-8', 'replace')
            return v

        def key_str(self, src):
            # what the player reads, ruby readings, tags and blanks left out: a Text and a said line / name / caption compare by it
            src = self.uni(src)
            if not isinstance(src, text_types):
                return u''
            got = self.key_memo.get(src)
            if got is not None:
                return got
            v = ruby_tags.sub(u'', src)
            try:
                v = sys.modules['renpy.text.extras'].filter_text_tags(v, allow=[])
            except Exception:
                v = re.sub(u'\\{[^{}]*\\}', u'', v)
            v = key_blank.sub(u'', v.replace(u'{{', u'{'))
            if len(self.key_memo) > 4096:
                self.key_memo = {}
            self.key_memo[src] = v
            return v

        def key_of(self, d):
            # the text after substitution ([name] filled in), as Text.update lays it out
            parts = getattr(d, 'text', None)
            if not isinstance(parts, (list, tuple)):
                parts = [parts]
            src = [self.uni(p) for p in parts if isinstance(p, text_types + (bytes,))]
            return self.key_str(u''.join(src)) if src else u''

        def remember(self, d):
            self.recent[id(d)] = d
            if len(self.recent) > 512:
                self.recent = {id(d): d}

        def kind_of(self, d, t, key):
            for c in self.page:
                if c['d'] is d or (t is not None and t in c['wanted']):
                    return 'line'
            if self.who_widget is not None and d is self.who_widget:
                return 'name'
            m = self.menu
            if m is not None and key in m.get('keys', ()):
                return 'choice'
            if key in self.said:
                return 'line'
            if key in self.names:
                return 'name'
            if key in self.log_keys:
                return 'log'
            return None

        def hides(self, d):
            # Called before Ren'Py lays the Text out while MeguLit hides the game's text: True = draw it at alpha 0.
            # The sentence on screen always; with embedAll also its name, the menu captions and the history rows.
            for c in self.page:
                if c['d'] is d or (c['d'] is None and self.matches(d, c)):
                    return True
            if not self.full:
                return False
            key = self.key_of(d)
            return bool(key) and self.kind_of(d, self.text_of(d), key) is not None

        def scan_log(self):
            # the history screen shows store._history_list: the keys of its lines and names
            lst = getattr(sys.modules.get('store'), '_history_list', None)
            if not lst:
                return
            try:
                sig = (len(lst), id(lst[-1]))
            except Exception:
                return
            if sig == self.log_sig:
                return
            self.log_sig = sig
            keys = set()
            for h in list(lst)[-512:]:
                what, who = getattr(h, 'what', None), getattr(h, 'who', None)
                if isinstance(what, text_types) and what:
                    keys.add(self.key_str(what))
                if isinstance(who, text_types) and who:
                    self.names.add(self.key_str(who))
            keys.discard(u'')
            self.names.discard(u'')
            self.log_keys = keys

        def full_frame(self):
            full = bool(self.cfg.get('embedAll') and self.want)
            if full != self.full:
                self.full = full
                # the name, the captions and the history rows go out again, drawn by the game or by the reader
                if self.name_visible:
                    self.ui_empty('name', 'N:')
                    self.name_visible = False
                if self.cur is not None:
                    self.cur['who_sent'] = False
                if self.menu is not None and self.menu.get('sent'):
                    self.ui_empty('choice', 'C:')
                    self.menu['sent'], self.menu['frames'] = None, 0
                if full:
                    # Texts laid out before (the control file came after the first line) are laid out again, now at alpha 0
                    self.refresh_full = True
                else:
                    self.draw_log(None)
                    self.unhide()
            if not full:
                return
            screens = sys.modules.get('renpy.display.screen')
            try:
                self.who_widget = screens.get_widget('say', 'who')
            except Exception:
                self.who_widget = None
            self.scan_log()
            if self.refresh_full:
                self.refresh_full = False
                for d in list(self.recent.values()):
                    self.redraw(d)

        def draw_log(self, rv):
            # embedAll: while the history screen is up its rows are drawn at alpha 0 and reported as one snapshot (the reader
            # draws each row in its place); ToMe_ENGINE_LOG moves the reader's own line out of the way
            screens = sys.modules.get('renpy.display.screen')
            get_screen = getattr(screens, 'get_screen', None)
            up = bool(self.full and rv is not None and get_screen is not None and get_screen('history') is not None)
            if up != self.log_up:
                self.log_up = up
                self.send('ToMe_ENGINE_LOG engine=renpy ev=%s' % ('open' if up else 'close'))
                if not up and self.log_rows:
                    self.ui_empty('system', 'H:')
                self.log_rows = None
            if not up:
                return
            cur = self.cur['d'] if self.cur is not None else None
            rows = []
            for d, x, y, rev, clip in self.walk(rv, clips=True):
                if d is cur or d is self.who_widget:
                    continue
                key = self.key_of(d)
                if key and self.kind_of(d, self.text_of(d), key) is not None:
                    got = self.char_rows(d, x, y, rev, clip)
                    if got:
                        rows.append(got)
                if len(rows) >= 64:
                    break
            if rows == self.log_rows:
                return
            self.log_rows = rows
            if not rows:
                self.ui_empty('system', 'H:')
                return
            self.ui += 1
            for i, got in enumerate(rows):
                self.ui_send_rows('system', 'H:%d' % i, got, self.ui)

        # ---- engine-draw: embed ----------------------------------------------------------------------------------------
        def esc(self, t):
            return t.replace(u'{', u'{{').replace(u'[', u'[[')

        def draw_embed(self, c):
            if not self.cfg.get('embed') or self.cfg.get('embedAll') or c is None or c['d'] is None or c['emb_tried'] or not c['text']:
                return
            key = blank.sub('', c['text'].replace('\x1f', ''))
            e = self.emb.get(key)
            if e is None:
                return
            c['emb_tried'] = True
            d, chars = c['d'], list(key)
            if not hasattr(d, 'set_text'):
                return
            starts = dict((s[0], s) for s in e[0] if 0 <= s[0] and s[1] > 0 and s[0] + s[1] <= len(chars))
            out, i = [], 0
            while i < len(chars):
                s = starts.get(i)
                if s is not None:
                    out.append(u'{rb}%s{/rb}{rt}%s{/rt}' % (self.esc(u''.join(chars[i:i + s[1]])), self.esc(s[2])))
                    i += s[1]
                else:
                    out.append(self.esc(chars[i]))
                    i += 1
            text, lvl = u''.join(out), 1
            if self.cfg.get('zh', 1) and e[1]:
                size = getattr(getattr(d, 'style', None), 'size', None)
                size = size if isinstance(size, (int, float)) and size > 0 else 24
                text += u'\n{size=-%d}%s{/size}' % (max(2, int(size * 0.2)), self.esc(e[1]))
                lvl = 2
            original = self.text_of(d)
            if original is None:
                return
            if len(self.embedded) >= 64 and not self.restore_embed():
                return
            # Ren'Py slices raw input using the old say segment's start/end before parsing tags.
            # Those old indices would cut new ruby tags and the added translation mid-tag.
            bounds = dict((attr, getattr(d, attr)) for attr in ('start', 'end') if hasattr(d, attr))
            try:
                for attr in bounds:
                    setattr(d, attr, None)
                d.set_text(text)
                if self.text_of(d) != text:
                    for attr, value in bounds.items():
                        setattr(d, attr, value)
                    return
            except Exception:
                for attr, value in bounds.items():
                    setattr(d, attr, value)
                raise
            self.embedded.append((d, original, text, c, bounds))
            # Replacing removes whitespace. Keep only the game's original readings, mapped to the new base indices.
            prefix = [0]
            for ch in c.get('native_text', '').replace('\n', ''):
                prefix.append(prefix[-1] + (0 if blank.match(ch) else 1))
            c['embedded_native_ruby'] = [(prefix[s], prefix[s + n] - prefix[s], reading)
                                         for s, n, reading in c.get('native_ruby', []) if s + n < len(prefix) and prefix[s + n] > prefix[s]]
            c['wanted'].add(text)
            c['flat'], c['emb'], c['jp_n'], c['done'] = None, lvl, len(chars), False
            ex = sys.modules.get('renpy.exports')
            try:
                if ex is not None and hasattr(ex, 'restart_interaction'):
                    ex.restart_interaction()
            except Exception:
                pass

    core = Core()
    sys._megulit_renpy = core
    try:
        core.refresh()
    except Exception as e:
        core.set_status('error install %s' % (e,))


try:
    _megulit_renpy_main()
except Exception:
    pass
try:
    del _megulit_renpy_main
except Exception:
    pass
