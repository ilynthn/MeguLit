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
#   ToMe_RENPY who text=<name>            who says the sentence reported next (#clearline)
#   ToMe_RENPY lost what=line|run         this sentence cannot be placed / this game's screens cannot be followed (#clearline)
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
# first line `#cfg roles= embed= zh= [embedAll=]`, only roles and embedAll are read; no file = as before). The game never
# draws MeguLit's text (owner 2026-12-10): no Text ever gets other text. Lines go to \\.\pipe\MeguLitRenpy-<pid> from a
# writer thread; nothing in the game's store or saves is touched, and every wrapper falls back to the game's own function.
#   roles: the speaker's name Text (role=name) is reported with its box when enabled. Standard menu captions
#   (role=choice) are read by the existing menu wrapper, without asking for optional draw roles.
#   embedAll (owner 2026-12-10: the game never draws MeguLit's text; docs/engine-renpy-embed.md): while MeguLit hides the
#   game's text, every Text that shows a dialogue line (the say window, NVL, the history screen), the speaker's name or a menu
#   caption is drawn at alpha 0 from its first frame (Text.render), and the reader draws it at that place: the line as its
#   usual record (hidden=1), the name and the captions as UI items with a box per character (hidden=1), the history rows as
#   one snapshot (role=system id=H:<n>, hidden=1) while ToMe_ENGINE_LOG engine=renpy says the history screen is up. No Text
#   gets other text, the game's own strings (store, history entries, saves) are never changed, and when MeguLit stops hiding
#   every Text is drawn again.
#   #clearline (page.reportClear; 2026-12-23, a Ren'Py game nobody calibrated): the sentences are followed for as long as they
#   are on screen (Core.follow) instead of being looked up once: a sentence that moves, grows ({w}) or is laid out again is
#   reported again, one that comes back after the game menu too, and once the last one of a page is gone its line is sent
#   empty and not hidden, so the reader lets go of it. A Text drawn at alpha 0 that no reported sentence stands on is drawn
#   by the game after all.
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

    READY = 'ToMe_DRAWRUN engine=renpy ready'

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
            self.ready = False
            self.hide_event = None
            self.hide_tried = 0.0
            self.page, self.want, self.hidden = [], False, []
            self.name_visible = False
            self.cfg, self.ctl_raw, self.ctl_at, self.ui, self.menu = {'roles': 0, 'embedAll': 0}, None, 0.0, 0, None
            # embedAll state: the keys of lines / names said or kept in the history, the Texts rendered lately (redrawn when
            # the mode comes on), whether the history screen is up and the history rows last reported
            self.full, self.said, self.names, self.log_keys, self.log_sig = False, set(), set(), set(), None
            self.recent, self.who_widget, self.refresh_full, self.key_memo = {}, None, False, {}
            self.log_up, self.log_rows = False, None
            self.hide_name, self.hide_choice, self.on_history, self.log_hide = False, False, False, False
            # follow (#clearline): the sentences reported and still on screen, the Renders of say Texts drawn at alpha 0, when the
            # next look is due, how long the last one took; lost = following failed, the game draws everything itself
            self.shown, self.veiled, self.follow_at, self.follow_cost, self.lost = [], [], 0.0, 0.0, False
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
                # while the sentences are followed a blank line every half second says whether MeguLit is still there: gone without
                # taking its hide event along (a crash), the next frame shows the game's text again
                beat = pipe is not None and self.cfg.get('clear') and not self.lost
                self.wake.wait(0.5 if beat else 5)
                self.wake.clear()
                with self.lock:
                    items, self.queue = self.queue, []
                if not items and not beat:
                    continue
                if pipe is None:
                    try:
                        pipe = open(self.pipe_name, 'wb', 0)
                        items.insert(0, 'ToMe_RENPY status ' + self.status)
                        if self.ready and not self.lost:
                            items.insert(1, READY)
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

        def say_ready(self):
            # the sentences of this game are followed (#clearline) and its functions are the known ones: MeguLit need not look first
            if not self.ready and self.cfg.get('clear') and self.status == 'ok' and not self.lost:
                self.ready = True
                self.send(READY)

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
                return
            self.ctl_raw = data
            cfg = {'roles': 0, 'embedAll': 0, 'renpyNameHide': 0, 'renpyChoiceHide': 0, 'renpyBacklog': 0, 'clear': 0}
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
                cfg['clear'] = 1 if u'#clearline' in text[first + 1:].splitlines() else 0
                for line in text[first + 1:].splitlines():
                    if line.startswith(u'#table renpy '):
                        for field in line.split()[2:]:
                            match = re.match(u'^historyScreen=([A-Za-z_][A-Za-z_0-9]{0,63})$', field)
                            if match:
                                cfg['historyScreen'] = match.group(1)
                        break
            except Exception:
                cfg = {'roles': 0, 'embedAll': 0}
            if self.cfg.get('roles') and not cfg.get('roles'):
                self.ui_empty('name', 'N:')
                self.name_visible = False
            if self.cur is not None:
                self.cur['who_sent'] = False
            self.cfg = cfg
            self.say_ready()

        def hide_wanted(self):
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

        def cached_alpha(self, r, alpha):
            # Only for renders we hid. A cached GL2 render already has the alpha shader.
            r.alpha = alpha
            u = getattr(r, 'uniforms', None)
            if u and 'u_renpy_alpha' in u:
                u['u_renpy_alpha'] = alpha
                u['u_renpy_over'] = alpha

        def unhide(self):
            # MeguLit stopped asking (or went away): every Render drawn invisible is visible again, at once. The
            # reader had shown the sentence to its end, so the game does not type the rest of it (as after a click).
            whole = self.cfg.get('clear') and not self.want and not self.lost
            items, self.hidden = self.hidden, []
            for d, r in items:
                try:
                    self.cached_alpha(r, 1.0)
                except Exception:
                    pass
                if whole and getattr(d, 'slow', None):
                    d.slow = False
                self.redraw(d)
            self.veiled = []

        def num(self, n):
            n = round(float(n), 2)
            return ('%d' % n) if n == int(n) else ('%s' % n)

        def chars_text(self, c):
            v = c['view']
            return 'ToMe_CHARS engine=renpy line=%d hidden=%d sw=%d sh=%d vx=%s vy=%s vw=%s vh=%s n=%d rects=%s%s%s%s text=%s' % (
                c['line'], 1 if c['hid'] else 0, c['sw'], c['sh'], v[0], v[1], v[2], v[3], len(c['rects']),
                ';'.join(','.join(self.num(n) for n in r) for r in c['rects']), c.get('color', ''),
                c.get('ruby', ''), c.get('em', ''), c['text'])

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
            self.say_ready()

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
                elif m is not None and self.cfg.get('clear') and get_screen and m.get('sent'):
                    # the script still waits for the answer, but another page (the game menu) stands where its captions were
                    self.ui_empty('choice', 'C:')
                    m['sent'], m['frames'] = None, 0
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
                        if hide == 'line':
                            core.veiled.append((d, rv))
                            core.follow_at = 0.0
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
                if core.cfg.get('clear') and not core.lost:
                    try:
                        core.follow(rv)
                    except Exception as e:
                        core.give_up('error follow %s' % (e,))
                    c = None
                if c is not None and not c['done']:
                    try:
                        core.locate(rv, c)
                    except Exception as e:
                        c['done'] = True
                        core.set_status('error locate %s' % (e,))
                if c is not None and c['rects'] is not None:
                    # hidden = this sentence's Text is drawn from a Render at alpha 0 (a cached one counts: Ren'Py
                    # draws the same object again); a Text rendered before hiding was asked for is re-rendered.
                    hid = core.want and any(d is c['d'] and core.is_invisible(r) for d, r in core.hidden)
                    if core.want and not hid and not core.lost:
                        core.redraw(c['d'])
                    if hid != c['hid']:
                        c['hid'] = hid
                        core.send(core.chars_text(c))
                try:
                    core.menu_frame()
                    core.draw_choices(rv)
                    core.draw_roles(rv)
                    core.draw_log(rv)
                except Exception as e:
                    core.set_status('error draw %s' % (e,))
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
                 }
            self.cur = c
            if self.cfg.get('clear'):
                c['keys'] = set(self.key_str(w) for w in wanted)
                c['keys'].discard(u'')
                self.follow_at = 0.0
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
            for d, x, y, rev in self.walk(rv):
                if self.matches(d, c):
                    if self.report(d, c, x, y, rev):
                        return
                else:
                    loose.append((d, x, y, rev))
            # No Text holds the string as given (a screen that rebuilt it): compare what is drawn, ruby left out.
            flat = self.flat_wanted(c)
            for d, x, y, rev in loose[:64]:
                rows = self.rows(d, with_ruby=True)
                if rows and rows[0] and blank.sub('', ''.join(''.join(r[1]) for r in rows[0])) in flat:
                    if self.report(d, c, x, y, rev, rows):
                        return

        # ---- following the sentences on screen (#clearline) --------------------------------------------------------------
        def stands_for(self, d, c):
            return d is c['d'] or self.matches(d, c) or self.key_of(d) in c.get('keys', ())

        def widget(self, name):
            try:
                return sys.modules['renpy.display.screen'].get_widget('say', name)
            except Exception:
                return None

        def give_up(self, why):
            # this game's screens cannot be followed: nothing stays invisible, what was reported is taken back
            self.lost = True
            self.unhide()
            if self.shown:
                self.send(self.gone_text(self.shown[-1]))
                self.shown = []
            if self.cur is not None:
                self.cur['hid'] = False
            self.send('ToMe_RENPY lost what=run')
            self.set_status(why)

        def who_text(self, who):
            try:
                who = sys.modules['renpy.text.extras'].filter_text_tags(who, allow=[])
            except Exception:
                pass
            return blank.sub('', who)[:40]

        def gone_text(self, c):
            return 'ToMe_CHARS engine=renpy line=%d hidden=0 sw=%d sh=%d vx=0 vy=0 vw=0 vh=0 n=0 rects= text=' % (c['line'], c['sw'], c['sh'])

        def follow(self, rv):
            # Every frame that may have changed a sentence. A look that takes long (thousands of particles) is taken less often,
            # and asks Ren'Py for a frame when it is due, so the last change is never missed.
            start = time.time()
            if start < self.follow_at:
                return self.frame_again()
            page = [c for c in self.shown if c not in self.page] + self.page
            places = list(self.walk(rv)) if page else []
            who = self.widget('who')
            if self.name_visible and not (who is not None and any(at[0] is who for at in places)):
                # The name leaves with its Text, like the sentence (the game menu, a hidden window), and is told again when it is back.
                self.ui_empty('name', 'N:')
                self.name_visible = False
                if self.cur is not None:
                    self.cur['who_sent'] = False
            claimed, found, unmeasured = set(), {}, False
            for exact in (True, False):
                for c in page:
                    if c['line'] in found or (not exact and self.on_history):
                        continue
                    for at in places:
                        if id(at[0]) in claimed or at[0] is who or not (at[0] is c['d'] if exact else self.stands_for(at[0], c)):
                            continue
                        got = self.place(at, c)
                        if got:
                            claimed.add(id(at[0]))
                            found[c['line']] = got
                            break
                        unmeasured = unmeasured or c is self.cur
            left = [c for c in self.shown if c['line'] in found]
            if len(left) < len(self.shown):
                # The page was cleared, or rows left it: the reader drops it and gets the rows that are still there again.
                self.send(self.gone_text(self.shown[-1]))
                for c in self.shown:
                    c['sent'] = None
            self.shown = [c for c in page if c['line'] in found]
            drawn = set(id(at[0]) for at in places) - claimed
            for d, r in self.veiled:
                if id(d) in drawn and self.is_invisible(r):
                    self.cached_alpha(r, 1.0)
            self.veiled = [(d, r) for d, r in self.veiled[-64:] if id(d) not in drawn]
            again = False
            for c in self.shown:
                sig, got = found[c['line']]
                c['hid'] = self.want and any(d is got['d'] and self.is_invisible(r) for d, r in self.hidden)
                if self.want and not c['hid']:
                    self.redraw(got['d'])
                state = (sig, c['hid'])
                if state == c.get('sent'):
                    continue
                # A window that slides in moves its text every frame: at most one report in 50 ms, and one for where it stops.
                if c.get('sent') and c['sent'][1] == c['hid'] and start - c['sent_at'] < 0.05:
                    again = True
                    continue
                c.update(got)
                c['sent'], c['sent_at'], c['done'] = state, start, True
                if c['who'] and not c.get('who_told'):
                    c['who_told'] = True
                    self.send('ToMe_RENPY who text=' + self.who_text(c['who']))
                self.send(self.chars_text(c))
            if self.cur is not None and self.cur['line'] not in found and not self.cur['done']:
                self.cur['frames'] += 1
                # not on screen, or drawn in a way that gives no places: MeguLit reads this sentence elsewhere
                if (unmeasured and self.cur['frames'] >= 3 or self.cur['frames'] >= 240) and not self.cur.get('missed'):
                    self.cur['missed'] = True
                    self.send('ToMe_RENPY lost what=line')
                    self.set_status('ok miss line=%d' % self.cur['line'])
            self.follow_cost = time.time() - start
            self.follow_at = start + self.follow_cost * 20 if self.follow_cost > 0.002 else 0.0
            if again:
                self.frame_again()

        def frame_again(self):
            interface = getattr(sys.modules.get('renpy.display'), 'interface', None)
            if interface is not None:
                interface.force_redraw = True

        def place(self, at, c):
            # where this Text draws the sentence: (what tells one place from another, the fields of its record), None = cannot say
            d, x, y, rev = at
            layout = getattr(d, 'get_layout', lambda: None)()
            corners = [rev.transform(*p) if rev is not None else p for p in ((0, 0), (100, 100))]
            sig = (id(layout),) + tuple(round(v, 1) for v in (x + corners[0][0], y + corners[0][1], x + corners[1][0], y + corners[1][1])) + self.viewport()
            last = c.get('place')
            if last and last[0] == sig and c.get('layout') is layout and c['d'] is d:
                return last
            got = self.measure(d, x, y, rev)
            if got is None:
                return None
            c['layout'], c['place'], c['d'] = layout, (sig, got), d
            return c['place']

        def measure(self, d, x, y, rev):
            drawn = self.rows(d, with_ruby=True)
            if not drawn or not drawn[0]:
                return None
            rows, ruby = drawn
            rects = []
            for top_y, chars, xs, h, ws in rows:
                for gx, gw in zip(xs, ws):
                    px, py = (rev.transform(gx, top_y) if rev is not None else (gx, top_y))
                    qx, qy = (rev.transform(gx + gw, top_y + h) if rev is not None else (gx + gw, top_y + h))
                    rects.append((x + min(px, qx), y + min(py, qy), abs(qx - px), abs(qy - py)))
            config, style = sys.modules.get('renpy.config'), getattr(d, 'style', None)
            size, color = getattr(style, 'size', None), getattr(style, 'color', None)
            em = ''
            if isinstance(size, (int, float)) and size > 0:
                if rev is not None:
                    a, b = rev.transform(0, 0), rev.transform(0, size)
                    size = abs(b[1] - a[1])
                em = ' em=' + self.num(size) if size > 0 else ''
            try:
                color = ' color=%02x%02x%02x' % tuple(int(v) for v in tuple(color)[:3])
            except Exception:
                color = ''
            return {'d': d, 'rects': rects, 'text': u'\x1f'.join(u''.join(r[1]) for r in rows), 'ruby': self.ruby_wire(ruby, len(rects)), 'em': em,
                    'color': color if len(color) == 13 else '', 'sw': int(getattr(config, 'screen_width', 0) or 0),
                    'sh': int(getattr(config, 'screen_height', 0) or 0), 'view': self.viewport()}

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

        def letters(self, glyphs, key):
            # A font may draw two characters as one glyph (a dash \u2014\u2014, \u2026\u2026, fi); the glyph only names the first.
            # What each glyph stands for, from the text it was laid out from; None = as the glyphs say.
            chars = [unichr_(getattr(g, 'character', 0)) for g in glyphs]
            solid = [i for i, ch in enumerate(chars) if not key_blank.match(ch)]
            if len(solid) >= len(key):
                return None
            i, at, last = 0, 0, None
            while i < len(solid):
                ch = chars[solid[i]]
                if key[at:at + 1] != ch:
                    to = key.find(ch, at, at + 4)
                    if last is None or to < 0:
                        return None
                    chars[last] += key[at:to]
                    at = to
                run = i
                while run < len(solid) and chars[solid[run]] == ch:
                    run += 1
                same = at
                while key[same:same + 1] == ch:
                    same += 1
                n, have = run - i, same - at
                if have < n:
                    return None
                wide = [max(getattr(glyphs[solid[q]], 'advance', 0) or getattr(glyphs[solid[q]], 'width', 0) or 0, 0.01) for q in range(i, run)]
                done, total = 0, 0.0
                for q in range(n):
                    total += wide[q]
                    upto = max(done + 1, min(have - (n - q - 1), int(round(have * total / sum(wide)))))
                    chars[solid[i + q]], done = ch * (upto - done), upto
                last, i, at = solid[run - 1], run, same
            return chars

        def rows(self, d, with_ruby=False):
            get = getattr(d, 'get_layout', None)
            layout = get() if get is not None else None
            lines = getattr(layout, 'lines', None) if layout is not None else None
            if not lines:
                return None
            ox, oy = getattr(layout, 'xoffset', 0) or 0, getattr(layout, 'yoffset', 0) or 0
            unscale = getattr(layout, 'unscale_pair', None) or (lambda a, b: (a, b))
            out, positions, shown, count = [], {}, set(), 0
            kept = [g for ln in lines for g in ln.glyphs if 32 <= getattr(g, 'character', 0) <= 0x10ffff and
                    getattr(g, 'character', 0) not in skip and getattr(g, 'ruby', 0) not in (2, 3)]
            stands = self.letters(kept, self.key_of(d)) if len(kept) < 4000 else None
            stands = dict((id(g), s) for g, s in zip(kept, stands)) if stands else {}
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
                    chars.append(stands.get(id(g), unichr_(code)))
                    count += len(chars[-1]) if id(g) in stands else 1
                    gx, gy = unscale(g.x + ox, ln.y + oy)
                    xs.append(gx)
                    ws.append(unscale(getattr(g, 'advance', 0) or getattr(g, 'width', 0) or 0, 0)[0])
                if chars:
                    # a glyph without its own width (some builds) spans to the next one on its row
                    for i in range(len(ws)):
                        if ws[i] <= 0:
                            ws[i] = (xs[i + 1] - xs[i]) if i + 1 < len(xs) and xs[i + 1] > xs[i] else (ws[i - 1] if i else unscale(0, ln.height)[1])
                    if stands:
                        xs = [x + w * k / len(s) for x, w, s in zip(xs, ws, chars) for k in range(len(s))]
                        ws = [w / float(len(s)) for w, s in zip(ws, chars) for k in range(len(s))]
                        chars = [ch for s in chars for ch in s]
                    top_y = unscale(0, ln.y + oy)[1]
                    out.append((top_y, chars, xs, unscale(0, ln.height)[1], ws))
            return (out, self.native_ruby(d, layout, positions, shown)) if with_ruby else out

        def report(self, d, c, x, y, rev, rows=None):
            drawn = rows if rows is not None else self.rows(d, with_ruby=True)
            if not drawn or not drawn[0]:
                return False
            rows, ruby = drawn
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
            placed = set()
            stack, seen = [(rv, 0.0, 0.0, None, None, None)], 0
            while stack:
                node, x, y, rev, action, clip = stack.pop()
                seen += 1
                if seen > 20000:
                    return
                parent = rev
                r = getattr(node, 'reverse', None)
                if r is not None and r is not self.identity:
                    rev = r if rev is None else rev * r
                if clips and getattr(node, 'clipping', False):
                    w, h = getattr(node, 'width', 0) or 0, getattr(node, 'height', 0) or 0
                    if rev is None:
                        box = (x, y, x + w, y + h)
                    else:
                        corners = [rev.transform(dx, dy) for dx in (0, w) for dy in (0, h)]
                        xs, ys = zip(*corners)
                        box = (x + min(xs), y + min(ys), x + max(xs), y + max(ys))
                    clip = box if clip is None else (max(clip[0], box[0]), max(clip[1], box[1]), min(clip[2], box[2]), min(clip[3], box[3]))
                for d in (getattr(node, 'render_of', None) or ()):
                    button = getattr(sys.modules.get('renpy.display.behavior'), 'Button', None)
                    if actions and button is not None and isinstance(d, button):
                        action = getattr(d, 'action', None)
                    if isinstance(d, self.Text):
                        # The outer render is in virtual coordinates (rows already uses unscale_pair).
                        # At high DPI the drawable child can report this same Text at the same origin again.
                        at = (id(d), x, y)
                        if at in placed:
                            continue
                        placed.add(at)
                        # Text.render may attach Layout.reverse to its own render. Do not apply it
                        # twice, but preserve the parent transform (e.g. a zoomed viewport).
                        transform = rev
                        if r is not None and r is not self.identity:
                            layout = getattr(d, 'get_layout', lambda: None)()
                            if getattr(layout, 'reverse', None) is r and getattr(layout, 'unscale_pair', None):
                                transform = parent
                        yield (d, x, y, transform, action) if actions else (d, x, y, transform, clip) if clips else (d, x, y, transform)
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
            layout = self.rows(d)
            if not layout:
                return None
            out = []
            for top_y, chars, xs, h, ws in layout:
                rects = []
                for gx, gw in zip(xs, ws):
                    px, py = (rev.transform(gx, top_y) if rev is not None else (gx, top_y))
                    qx, qy = (rev.transform(gx + gw, top_y + h) if rev is not None else (gx + gw, top_y + h))
                    rects.append((x + min(px, qx), y + min(py, qy), abs(qx - px), abs(qy - py)))
                if not rects or len(rects) != len(chars):
                    return None
                if clip is not None:
                    if all(px + gw <= clip[0] or py + gh <= clip[1] or px >= clip[2] or py >= clip[3]
                           for px, py, gw, gh in rects):
                        continue
                    if any(px < clip[0] or py < clip[1] or px + gw > clip[2] or py + gh > clip[3]
                           for px, py, gw, gh in rects):
                        # Alpha belongs to the whole Text. Let Ren'Py clip it, including any other lines.
                        return None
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
            if not self.cfg.get('roles') and not self.hide_name:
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
                        if self.hide_name:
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
                        if self.hide_choice:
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
            if self.on_history:
                return self.key_of(d) in self.log_keys
            if self.cfg.get('clear'):
                # a screen shown again makes a new Text of the same sentence: follow() draws the ones the reader does not take
                if self.lost:
                    return False
                if any(self.stands_for(d, c) for c in self.page) or any(self.stands_for(d, c) for c in self.shown):
                    return 'line'
            else:
                for c in self.page:
                    if c['d'] is d or (c['d'] is None and self.matches(d, c)):
                        return True
            if not self.full:
                return False
            key = self.key_of(d)
            kind = self.kind_of(d, self.text_of(d), key) if key else None
            if self.cfg.get('embedAll'):
                return kind is not None
            if kind == 'name':
                return self.hide_name and d is self.who_widget
            if kind == 'choice':
                return self.hide_choice
            return False

        def scan_log(self):
            # the history screen shows store._history_list: the keys of its lines and names
            lst = getattr(sys.modules.get('store'), '_history_list', None)
            if not lst:
                self.log_keys, self.log_sig = set(), None
                return
            try:
                sig = (id(lst), len(lst), id(lst[-1]))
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
                    keys.add(self.key_str(who))
            keys.discard(u'')
            self.log_keys = keys

        def full_frame(self):
            legacy = self.cfg.get('embedAll')
            log = bool(self.want and (legacy or self.cfg.get('renpyBacklog')))
            history = False
            screens = sys.modules.get('renpy.display.screen')
            get_screen = getattr(screens, 'get_screen', None)
            if (log or self.cfg.get('clear')) and get_screen:
                history = get_screen(self.cfg.get('historyScreen', 'history')) is not None
            if history and not log:
                # the game draws its own history screen: the row of the sentence on screen is not that sentence, and what a
                # screen behind it shows is the game's as well. draw_log() moves the reader's line out of the way
                self.want = False
            self.log_hide = log
            name = bool(self.want and (legacy or self.cfg.get('renpyNameHide')))
            choice = bool(self.want and (legacy or self.cfg.get('renpyChoiceHide')))
            full = name or choice or history and log
            if (name, choice, history) != (self.hide_name, self.hide_choice, self.on_history):
                self.hide_name, self.hide_choice, self.on_history = name, choice, history
                self.full = full
                self.unhide()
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
            if not full:
                return
            try:
                self.who_widget = screens.get_widget('say', 'who')
            except Exception:
                self.who_widget = None
            if history and log or legacy:
                self.scan_log()
            if self.refresh_full:
                self.refresh_full = False
                for d in list(self.recent.values()):
                    self.redraw(d)

        def draw_log(self, rv):
            # embedAll: while the history screen is up its rows are drawn at alpha 0 and reported as one snapshot (the reader
            # draws each row in its place); ToMe_ENGINE_LOG moves the reader's own line out of the way
            up = self.on_history and rv is not None
            if up != self.log_up:
                self.log_up = up
                self.send('ToMe_ENGINE_LOG engine=renpy ev=%s' % ('open' if up else 'close'))
                if not up and self.log_rows:
                    self.ui_empty('system', 'H:')
                self.log_rows = None
            if not up or not self.log_hide:
                return
            cur = self.cur['d'] if self.cur is not None else None
            candidates, native = [], set()
            for d, x, y, rev, clip in self.walk(rv, clips=True):
                if d is cur or d is self.who_widget:
                    continue
                key = self.key_of(d)
                if key and key in self.log_keys:
                    got = self.char_rows(d, x, y, rev, clip)
                    if got is None or (got and len(candidates) >= 64):
                        native.add(id(d))
                    elif got:
                        candidates.append((id(d), got))
            # The same Text can be placed more than once. One partial placement keeps all of it
            # native. Update cached renders before returning the frame, even on an unchanged snapshot.
            replace = set(k for k, _ in candidates) - native
            hidden = set()
            for d, r in self.hidden:
                k = id(d)
                if k in native:
                    self.cached_alpha(r, 1.0)
                elif k in replace:
                    if not self.is_invisible(r):
                        self.cached_alpha(r, 0.0)
                    if self.is_invisible(r):
                        hidden.add(k)
            rows = [got for k, got in candidates if k in hidden]
            if rows == self.log_rows:
                return
            self.log_rows = rows
            if not rows:
                self.ui_empty('system', 'H:')
                return
            self.ui += 1
            for i, got in enumerate(rows):
                self.ui_send_rows('system', 'H:%d' % i, got, self.ui)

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
