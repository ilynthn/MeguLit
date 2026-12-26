# SPDX-License-Identifier: GPL-3.0-or-later
# Stand-in Ren'Py for native\MeguLitRenpy.py and MeguLitRenpy64.dll (E301); no game is involved.
# It builds the few renpy modules the script touches (render tree with render_of / children / reverse, Text with a
# drawable-resolution Layout of Lines and Glyphs, display_say, nvl_list, config) and plays one scenario:
#   1 NVL page start, two rows, dialogue tags ({w}) in what
#   2 same page, inside a zoomed (reverse 0.5) branch, ruby, the Text rebuilt from another string (drawn-text match)
#   3 ADV line (nvl=0)
#   4 NVL new page (nvl_clear: nvl_list holds only it)
# Modes:  host.py --sink <MeguLitRenpy.py>  run the script directly, print the reported lines as JSON (node test)
#         host.py --dll <MeguLitRenpy64.dll> load the DLL into this Python, read \\.\pipe\MeguLitRenpy-<pid>, PASS/FAIL
import sys, os, re, types, json, time, threading

EXPECTED = [
    'ToMe_RENPY begin line=1 same=0 nvl=1 x0=120 y0=80 x1=316 y1=118 size=28 sw=1280 sh=720 n=14',
    'ToMe_RENPY end line=1 same=0 nvl=1 x0=120 y0=80 x1=316 y1=118 size=28 sw=1280 sh=720 n=14 text=\u6625\u306e\u98a8\u304c\u5439\u3044\u305f\u3002\x1f\u4e8c\u884c\u76ee\u3067\u3059\u3002',
    'ToMe_RENPY begin line=2 same=1 nvl=1 x0=220 y0=250 x1=290 y1=250 size=14 sw=1280 sh=720 n=6',
    'ToMe_RENPY end line=2 same=1 nvl=1 x0=220 y0=250 x1=290 y1=250 size=14 sw=1280 sh=720 n=6 text=\u6f22\u5b57\u3092\u8aad\u3080\u3002',
    'ToMe_RENPY begin line=3 same=0 nvl=0 x0=0 y0=0 x1=0 y1=0 size=0 sw=0 sh=0 n=0',
    'ToMe_RENPY begin line=4 same=0 nvl=1 x0=120 y0=80 x1=232 y1=80 size=28 sw=1280 sh=720 n=5',
    'ToMe_RENPY end line=4 same=0 nvl=1 x0=120 y0=80 x1=232 y1=80 size=28 sw=1280 sh=720 n=5 text=\u65b0\u3057\u3044\u9801\u3002',
]


def install_fakes():
    def mod(name):
        m = types.ModuleType(name)
        sys.modules[name] = m
        return m
    renpy = mod('renpy')
    renpy.version_tuple = (8, 4, 0, 25071206)
    for n in ('display', 'text'):
        setattr(renpy, n, mod('renpy.' + n))
    render, textmod, extras = mod('renpy.display.render'), mod('renpy.text.text'), mod('renpy.text.extras')
    character, exports, config, store = mod('renpy.character'), mod('renpy.exports'), mod('renpy.config'), mod('store')
    renpy.display.render, renpy.text.text, renpy.text.extras = render, textmod, extras
    renpy.character, renpy.exports, renpy.config = character, exports, config
    config.screen_width, config.screen_height = 1280, 720
    store.nvl_list = []

    class Matrix(object):
        def __init__(self, k):
            self.k = k

        def transform(self, x, y):
            return x * self.k, y * self.k

        def __mul__(self, other):
            return Matrix(self.k * other.k)
    render.IDENTITY = Matrix(1.0)

    class Render(object):
        def __init__(self, *of):
            self.children, self.render_of, self.reverse, self.forward = [], list(of), render.IDENTITY, None

        def blit(self, child, pos):
            self.children.append((child, pos[0], pos[1], True, True))
            return child

        # gl2 (Ren'Py 7.4+ / 8): alpha goes through the renpy.alpha shader and its uniforms
        def add_shader(self, name):
            self.shaders = getattr(self, 'shaders', ()) + (name,)

        def add_uniform(self, name, value):
            if getattr(self, 'uniforms', None) is None:
                self.uniforms = {}
            self.uniforms[name] = value
    render.Render = Render
    render.models = True

    def render_screen(root, w, h):
        # Ren'Py renders each displayable into its own Render: the Text's (possibly wrapped) render() sets its alpha
        stack = [root]
        while stack:
            node = stack.pop()
            for d in node.render_of:
                r = d.render(w, h, 0, 0)
                node.alpha = r.alpha if (getattr(r, 'uniforms', None) or {}).get('u_renpy_alpha', 1.0) == 0.0 or r.alpha == 1.0 else 1.0
            stack.extend(e[0] for e in node.children)
        return root
    render.render_screen = render_screen

    class Glyph(object):
        def __init__(self, ch, x, ascent, ruby=0):
            self.character, self.x, self.y, self.ascent, self.ruby, self.width = ord(ch), x, 0, ascent, ruby, 0

    class Line(object):
        def __init__(self, y, height, glyphs):
            self.y, self.height, self.glyphs = y, height, glyphs

    class Layout(object):
        # Drawable resolution twice the virtual one, as on a 2x window: the script must unscale.
        oversample, xoffset, yoffset = 2.0, 0, 0

        def __init__(self, lines):
            self.lines = lines
            self.paragraph_glyphs = [list(line.glyphs) for line in lines]

        def unscale_pair(self, x, y):
            return x / self.oversample, y / self.oversample

    class Style(object):
        def __init__(self, size):
            self.size = size

    class Text(object):
        def __init__(self, what, size, rows, ruby=None, ruby_count=None):
            self.text_parameter, self.text, self.style = what, [what], Style(size)
            self.start, self.end = 0, len(what)
            lines = []
            for r, row in enumerate(rows):
                glyphs = []
                base_count = ruby_count if ruby_count is not None else len(row)
                for i, ch in enumerate(row):
                    glyphs.append(Glyph(ch, i * size * 2, size * 2, 1 if ruby and r == 0 and i < base_count else 0))
                    if ruby and r == 0 and i == base_count - 1:
                        for j, reading in enumerate(ruby):
                            glyphs.append(Glyph(reading, j * size, size // 2, 2))
                glyphs.append(Glyph('\ufffc', len(row) * size * 2, size * 2))  # the click-to-continue mark
                lines.append(Line(r * (size + 10) * 2, (size + 10) * 2, glyphs))
            self._layout = Layout(lines)

        def get_layout(self):
            return self._layout

        def set_text(self, text, scope=None, substitute=False, update=True):
            # engine-draw: Ren'Py lays the new text out again; here a row per paragraph, ruby readings and tags left out
            if isinstance(text, list):
                text = text[0]
            self.text_parameter, self.text = text, [text]
            visible = text if self.start is None else text[self.start:self.end]
            plain = re.sub(r'\{rt\}.*?\{/rt\}', '', visible)
            plain = re.sub(r'\{[^{}]*\}', '', plain.replace('{{', '\x00').replace('[[', '[')).replace('\x00', '{')
            size = self.style.size
            self._layout = Layout([Line(r * (size + 10) * 2, (size + 10) * 2, [Glyph(ch, i * size * 2, size * 2) for i, ch in enumerate(row)])
                                   for r, row in enumerate(plain.split('\n'))])
            self.set_calls = getattr(self, 'set_calls', []) + [text]

        def render(self, width, height, st, at):
            rv = Render()
            rv.alpha = 1.0
            return rv
    textmod.Text = Text

    def filter_text_tags(s, allow=None):
        return re.sub(r'\{[^}]*\}', '', s)
    extras.filter_text_tags = filter_text_tags

    class DialogueTextTags(object):
        def __init__(self, what):
            self.text = re.sub(r'\{(w|p|nw|fast)[^}]*\}', '', what)
    character.DialogueTextTags = DialogueTextTags

    def nvl_show_core(who, what):
        return None

    def say_show(who, what):
        return None
    state = {'tree': None}
    screenmod = mod('renpy.display.screen')
    screenmod.get_widget = lambda screen, ident: state.get('who') if (screen, ident) == ('say', 'who') else None
    screenmod.get_screen = lambda screen: state.get('choice_screen') if screen == 'choice' else state.get('history_screen') if screen == 'history' else None
    behaviormod = mod('renpy.display.behavior')
    class Button(object):
        def __init__(self, action):
            self.action = action
        def render(self, *args):
            result = Render()
            result.alpha = 1.0
            return result
    behaviormod.Button = Button

    def display_say(who, what, show_function, interact=True, *rest, **kw):
        show_function(who, what)
        # What Ren'Py's interaction does each frame: the interface lays out the screen, then draws it.
        for _ in range(2):
            renpy.display.render.render_screen(state['tree'], 1280, 720)
    character.display_say = display_say
    exports.display_say = display_say
    state['restarts'] = 0

    def restart_interaction():
        state['restarts'] += 1
    exports.restart_interaction = restart_interaction

    def display_menu(items, interact=True):
        entries = [types.SimpleNamespace(caption=caption, action=object()) for caption, value in items if caption and value is not None]
        state['choice_screen'] = types.SimpleNamespace(scope={'items': entries})
        leaves = state['tree'].children[0][0].children
        for entry, leaf in zip(entries, leaves):
            leaf[0].render_of.insert(0, Button(entry.action))
        for _ in range(2):
            renpy.display.render.render_screen(state['tree'], 1280, 720)
        during = state.pop('during_menu', None)
        if during:
            during()
        state['choice_screen'] = None
        return items[0][1]
    exports.display_menu = display_menu
    renpy.display_menu = display_menu
    store.menu = display_menu
    renpy.display_say = display_say
    return renpy, store, Render, Text, Matrix, nvl_show_core, say_show, state


def scenario(fakes):
    renpy, store, Render, Text, Matrix, nvl_show_core, say_show, state = fakes

    def screen(*texts):
        root = Render()
        window = root.blit(Render(), (100, 50))
        for t, pos, zoom in texts:
            node = window
            if zoom:
                node = window.blit(Render(), (100, 200))
                node.reverse = Matrix(zoom)
            node.blit(Render(t), pos)
        return root
    t1 = Text('\u6625\u306e\u98a8\u304c\u5439\u3044\u305f\u3002\u4e8c\u884c\u76ee\u3067\u3059\u3002', 28,
              ['\u6625\u306e\u98a8\u304c\u5439\u3044\u305f\u3002', '\u4e8c\u884c\u76ee\u3067\u3059\u3002'])
    store.nvl_list = [('a', 'x', {})]
    state['tree'] = screen((t1, (20, 30), None))
    renpy.character.display_say(None, '\u6625\u306e\u98a8\u304c\u5439\u3044\u305f\u3002{w}\u4e8c\u884c\u76ee\u3067\u3059\u3002', nvl_show_core)
    what2 = '{rb}\u6f22\u5b57{/rb}{rt}\u304b\u3093\u3058{/rt}\u3092\u8aad\u3080\u3002'
    t2 = Text('rebuilt by the screen', 28, ['\u6f22\u5b57\u3092\u8aad\u3080\u3002'], ruby='\u304b\u3093\u3058', ruby_count=2)
    store.nvl_list.append(('b', 'y', {}))
    state['tree'] = screen((t1, (20, 30), None), (t2, (40, 0), 0.5))
    renpy.exports.display_say(None, what2, nvl_show_core)
    # ADV line, MeguLit asks for the game's own text to be drawn invisible (text architecture 3)
    t3 = Text('\u666e\u901a\u306e\u53f0\u8a5e\u3002', 24, ['\u666e\u901a\u306e\u53f0\u8a5e\u3002'])
    state['tree'] = screen((t3, (60, 500), None))
    sys._megulit_renpy_hide = lambda: True
    renpy.character.display_say('Eileen', '\u666e\u901a\u306e\u53f0\u8a5e\u3002', say_show)
    nodes, stack = [], [state['tree']]
    while stack:
        nodes.append(stack.pop())
        stack.extend(e[0] for e in nodes[-1].children)
    state['alpha3'] = [n.alpha for n in nodes if t3 in n.render_of]
    sys._megulit_renpy_hide = lambda: False
    renpy.display.render.render_screen(state['tree'], 1280, 720)  # MeguLit stops asking: drawn again at once
    state['alpha3'] += [n.alpha for n in nodes if t3 in n.render_of]
    t4 = Text('\u65b0\u3057\u3044\u9801\u3002', 28, ['\u65b0\u3057\u3044\u9801\u3002'])
    store.nvl_list = [('c', 'z', {})]
    state['tree'] = screen((t4, (20, 30), None))
    renpy.display_say(None, '\u65b0\u3057\u3044\u9801\u3002', nvl_show_core)


def scenario_draw(fakes, ctl):
    # a control file as kernels before 2026-12-10 wrote it for draw.roles + draw.embed, with the line's replacement: the
    # script must leave every Text as it is and keep the line hidden (validation/engine-draw-renpy.test.cjs)
    renpy, store, Render, Text, Matrix, nvl_show_core, say_show, state = fakes
    with open(ctl, 'wb') as f:
        f.write(u'#cfg roles=1 embed=1 zh=1\r\n\u4eca\u65e5\u306f\u6674\u308c\t0:2:\u304d\u3087\u3046\t\u4eca\u5929\u6674\u6717\r\n'.encode('utf-16'))
    sys._megulit_renpy_ctl = ctl

    def screen(*texts):
        root = Render()
        window = root.blit(Render(), (100, 50))
        for t, pos in texts:
            window.blit(Render(t), pos)
        return root
    name = Text('Eileen', 20, ['Eileen'])
    state['who'] = name
    what = Text('\u4eca\u65e5\u306f\u6674\u308c', 24, ['\u4eca\u65e5\u306f\u6674\u308c'])
    state['tree'] = screen((name, (60, 440)), (what, (60, 500)))
    sys._megulit_renpy_hide = lambda: True
    renpy.character.display_say('Eileen', '\u4eca\u65e5\u306f\u6674\u308c', say_show)
    for _ in range(3):
        renpy.display.render.render_screen(state['tree'], 1280, 720)
    state['set_calls'] = getattr(what, 'set_calls', [])
    a, b = Text('\u306f\u3044', 24, ['\u306f\u3044']), Text('\u3044\u3044\u3048', 24, ['\u3044\u3044\u3048'])
    state['tree'] = screen((a, (400, 200)), (b, (400, 280)))
    renpy.exports.display_menu([('\u306f\u3044', 1), ('\u3044\u3044\u3048', 2), ('\u898b\u51fa\u3057', None)])


def scenario_full(fakes, ctl, out, custom=False):
    # embedAll (draw.embedAll): while MeguLit hides the game's text, the game draws none of the line, the name, the captions
    # or the history rows (alpha 0) and never gets other text; the reader draws them from the records.
    renpy, store, Render, Text, Matrix, nvl_show_core, say_show, state = fakes
    core = sys._megulit_renpy
    with open(ctl, 'wb') as f:
        # what a kernel wrote for a profile with draw.embed and draw.embedAll on (core/engine-draw.cjs before 2026-12-10): the
        # header and the replacements it had answered; a script must still leave every Text with the game's own string
        f.write((u'#cfg roles=1 embed=1 zh=1 embedAll=1\r\n'
                 u'今日は晴れ\t0:2:きょう\t今天晴朗\r\n春香\t0:2:はるか\t\r\nはい\t\t是\r\nいいえ\t\t否\r\n昔の台詞\t\t以前的台词\r\n').encode('utf-16'))
    if custom:
        with open(ctl, 'wb') as f:
            f.write(custom.encode('utf-16'))
        screens = sys.modules['renpy.display.screen']
        original = screens.get_screen
        screens.get_screen = lambda key: state.get('history_screen') if key == 'story_log' else None if key == 'history' else original(key)
    sys._megulit_renpy_ctl = ctl
    sys._megulit_renpy_hide = lambda: True
    shown = []  # every Text drawn: (its text, visible)
    wrapped = Text.render

    def watch(d, *a, **k):
        rv = wrapped(d, *a, **k)
        invisible = getattr(rv, 'alpha', 1.0) == 0.0 or (getattr(rv, 'uniforms', None) or {}).get('u_renpy_alpha', 1.0) == 0.0
        shown.append((d.text_parameter, not invisible))
        return rv
    Text.render = watch

    def screen(*texts):
        root = Render()
        window = root.blit(Render(), (100, 50))
        for t, pos in texts:
            node = window.blit(Render(t), pos)
            if custom:
                node.reverse = t.get_layout().reverse = Matrix(0.5)
        return root

    def frames(n=2):
        for _ in range(n):
            core.ctl_at = 0
            renpy.display.render.render_screen(state['tree'], 1280, 720)
    button = Text(u'\u30bb\u30fc\u30d6', 20, [u'\u30bb\u30fc\u30d6'])  # a quick menu button: not a line, a name or a caption
    # 1 a spoken line with its speaker
    name = Text(u'\u6625\u9999', 20, [u'\u6625\u9999'])
    what = Text(u'\u4eca\u65e5\u306f\u6674\u308c', 24, [u'\u4eca\u65e5\u306f\u6674\u308c'])
    state['who'] = name
    state['tree'] = screen((name, (60, 440)), (what, (60, 500)), (button, (1100, 680)))
    renpy.character.display_say(u'\u6625\u9999', u'\u4eca\u65e5\u306f\u6674\u308c', say_show)
    frames()
    # 2 a menu
    a, b = Text(u'\u306f\u3044', 24, [u'\u306f\u3044']), Text(u'\u3044\u3044\u3048', 24, [u'\u3044\u3044\u3048'])
    state['tree'] = screen((a, (400, 200)), (b, (400, 280)))
    renpy.exports.display_menu([(u'\u306f\u3044', 1), (u'\u3044\u3044\u3048', 2), (u'\u898b\u51fa\u3057', None)])
    # 3 the history screen: a line said before this run (a loaded save), the line said now and its speaker; one row is
    # scrolled out of the history viewport (a clipping Render)
    store._history_list = [types.SimpleNamespace(who=None, what=u'\u6614\u306e\u53f0\u8a5e'), types.SimpleNamespace(who=u'\u6625\u9999', what=u'\u4eca\u65e5\u306f\u6674\u308c'),
                           types.SimpleNamespace(who=None, what=u'\u96a0\u308c\u305f\u884c')]
    old, again = Text(u'\u6614\u306e\u53f0\u8a5e', 22, [u'\u6614\u306e\u53f0\u8a5e']), Text(u'\u4eca\u65e5\u306f\u6674\u308c', 22, [u'\u4eca\u65e5\u306f\u6674\u308c'])
    log_name, out_of_view = Text(u'\u6625\u9999', 18, [u'\u6625\u9999']), Text(u'\u96a0\u308c\u305f\u884c', 22, [u'\u96a0\u308c\u305f\u884c'])
    state['who'] = None
    root = Render()
    view = root.blit(Render(), (100, 50))
    view.clipping, view.width, view.height = True, 800, 300
    if custom:
        view.reverse = Matrix(0.5)
    for t, pos in ((old, (100, 100)), (log_name, (100, 160)), (again, (100, 200)), (out_of_view, (100, 400))):
        outer = view.blit(Render(t), pos)
        if custom:
            # Ren'Py 8.4 at 150%: the drawable child and the virtual render both list the same Text.
            outer.blit(Render(t), (0, 0)).reverse = Matrix(2.0 / 3)
    state['tree'] = root
    state['history_screen'] = object()
    frames()
    state['log_texts'] = [old.text_parameter, again.text_parameter, log_name.text_parameter]
    state['history_screen'] = None
    frames()
    # 4 MeguLit stops hiding (Alt+H, or it went away): every Text is drawn again, as it always was
    state['restore_at'] = len(shown)
    sys._megulit_renpy_hide = lambda: False
    frames()
    state['tail'] = shown[-4:]
    Text.render = wrapped
    state['shown'] = shown
    state['set_calls'] = sum(len(getattr(t, 'set_calls', [])) for t in (name, what, a, b, old, again, log_name, out_of_view, button))


def scroll_history(fakes, ctl, control, out):
    renpy, store, Render, Text, Matrix, _, _, state = fakes
    with open(ctl, 'wb') as f:
        f.write(control.encode('utf-16'))
    sys._megulit_renpy_ctl = ctl
    sys._megulit_renpy_hide = lambda: True
    custom = 'historyScreen=story_log' in control
    screen = 'story_log' if custom else 'history'
    sys.modules['renpy.display.screen'].get_screen = lambda key: state.get('history_screen') if key == screen else None
    state['history_screen'] = object()
    text = u'昔の台詞'
    store._history_list = [types.SimpleNamespace(who=None, what=text)]
    single, multi, missing = Text(text, 22, [text]), Text(text, 22, [text[:2], text[2:]]), Text(text, 22, [])
    root = Render()
    view = root.blit(Render(), (100, 50))
    view.clipping, view.width, view.height = True, 800, 300
    if custom:
        view.reverse = Matrix(0.5)

    # Scrolling moves a cached Text render. Inspect both GL and GL2 after the screen has been laid out.
    original, cache = Text.render, {}

    def cached(d, *a):
        if d not in cache:
            cache[d] = original(d, *a)
        return cache[d]
    Text.render = cached
    frames = []
    for d, positions in (
            (single, [(100, 280)]), (single, [(100, 268)]),  # bottom edge and just inside
            (single, [(100, -8)]), (single, [(100, 0)]),     # top edge and just inside
            (single, [(-8, 100)]), (single, [(760, 100)]), (single, [(100, 400)]),
            (multi, [(100, 250)]), (multi, [(100, 200)]), (multi, [(100, 250)]), (multi, [(100, 200)]),
            (missing, [(100, 100)]), (single, [(100, 120), (100, 280)])):
        view.children = []
        for pos in positions:
            view.blit(Render(d), pos)
        start = len(out)
        renpy.display.render.render_screen(root, 1280, 720)
        r = cache[d]
        frames.append([r.alpha, r.uniforms['u_renpy_alpha'], out[start:]])
    state['history_screen'] = None
    renpy.display.render.render_screen(root, 1280, 720)
    return {'frames': frames, 'restored': all(r.alpha == r.uniforms['u_renpy_alpha'] == 1.0 for r in cache.values())}


def follow(fakes, ctl, control, out):
    # #clearline (a game nobody calibrated): each step is one change of the screen and the frame after it. Returned per step:
    # what the script reported, and which Texts the game drew visibly.
    renpy, store, Render, Text, Matrix, nvl_show_core, say_show, state = fakes
    with open(ctl, 'wb') as f:
        f.write(control.encode('utf-16'))
    sys._megulit_renpy_ctl = ctl
    hide = [True]
    sys._megulit_renpy_hide = lambda: hide[0]
    original, cache, steps = Text.render, {}, []

    def cached(d, *a, **k):
        if d not in cache:
            cache[d] = original(d, *a, **k)
        return cache[d]
    Text.render = cached
    renpy.display.render.redraw = lambda d, when: cache.pop(d, None)
    clock = [1000.0]
    time_time, time.time = time.time, lambda: clock[0]

    def text(what, *rows, **k):
        return Text(what, k.get('size', 24), list(rows) or [what])

    def screen(*texts):
        root = Render()
        window = root.blit(Render(), (100, 50))
        for t, pos in texts:
            window.blit(Render(t), pos)
        state['tree'] = root

    def frame(name, count=1):
        for _ in range(count):
            clock[0] += 0.1
            renpy.display.render.render_screen(state['tree'], 1280, 720)
        node, drawn = [state['tree']], []
        while node:
            n = node.pop()
            drawn += [d for d in n.render_of if isinstance(d, Text)]
            node.extend(e[0] for e in reversed(n.children))
        steps.append([name, out[:], [d.text_parameter[:1] if getattr(d, 'slow', False) else d.text_parameter for d in drawn if d not in cache or cache[d].alpha != 0.0]])
        del out[:]

    def say(name, who, what, texts, show=say_show):
        screen(*texts)
        renpy.character.display_say(who, what, show)
        frame(name)
    save = text(u'\u30bb\u30fc\u30d6')
    first = u'\u4eca\u65e5\u306f\u6674\u308c'
    a = text(first)
    a.style.color = (255, 204, 0, 255)
    say('line', u'\u6625\u9999', first, [(a, (60, 500)), (save, (900, 600))])
    screen((text(first), (60, 500)), (save, (900, 600)))
    frame('shown again')
    b = state['tree'].children[0][0].children[0][0].render_of[0]
    screen((b, (60, 460)), (save, (900, 600)))
    frame('moved')
    screen((save, (900, 600)))
    frame('game menu')
    screen((b, (60, 460)), (save, (900, 600)))
    frame('back')
    # the game's own history screen, once over the say window and once alone (a menu); its last row is the sentence on screen
    old = u'\u6614\u306e\u53f0\u8a5e'
    store._history_list = [types.SimpleNamespace(who=None, what=old), types.SimpleNamespace(who=u'\u6625\u9999', what=first)]
    state['history_screen'] = object()
    past = [(text(old), (300, 100)), (text(first), (300, 140))]
    screen((b, (60, 460)), *past)
    frame('history over the line', 3)
    screen(*past)
    frame('history', 3)
    state['history_screen'] = None
    screen((b, (60, 460)), (save, (900, 600)))
    frame('history closed', 2)
    # {w}: Ren'Py lays the whole sentence out at once, the glyphs after the click wait with time -1 (text.py update, {_end})
    c = text(u'\u306f\u3044\u3002{w}\u3044\u3044\u3048\u3002', u'\u306f\u3044\u3002\u3044\u3044\u3048\u3002')
    for g in c._layout.lines[0].glyphs[3:]:
        g.time = -1
    say('up to {w}', None, c.text_parameter, [(c, (60, 600)), (save, (900, 600))])
    c._layout = text(u'x', u'\u306f\u3044\u3002\u3044\u3044\u3048\u3002')._layout
    frame('after {w}')
    # a say screen whose Text gives no glyphs
    d = text(u'\u8aad\u3081\u306a\u3044\u884c', u'')
    d._layout = None
    say('no glyphs', None, d.text_parameter, [(d, (60, 500)), (save, (900, 600))])
    frame('still no glyphs', 3)
    # a font with one glyph for \u2026\u2026 and for \u2014\u2014 (Ren'Py 8 shapes with HarfBuzz; the glyph names its first character), beside ruby tags
    e = text(u'\u2026\u2026\u3042\u2014\u2014{rb}\u6d6e{/rb}{rt}\u3046{/rt}\u304f\u2014\u2014\u3002', u'\u2026\u3042\u2014\u6d6e\u304f\u2014\u3002')
    at = 0
    for g in e._layout.lines[0].glyphs[:7]:
        g.x, g.advance = at, 96 if g.character in (0x2026, 0x2014) else 48
        at += g.advance
    say('ligatures', None, e.text_parameter, [(e, (60, 600)), (save, (900, 600))])
    screen((save, (900, 600)))
    frame('left on its own', 260)
    rows = [text(ch * 3) for ch in u'\u4e00\u4e8c\u4e09\u56db']
    for i in range(3):
        store.nvl_list = [('n', t.text_parameter, {}) for t in rows[:i + 1]]
        say('nvl %d' % (i + 1), None, rows[i].text_parameter, [(t, (60, 100 + 40 * k)) for k, t in enumerate(rows[:i + 1])], nvl_show_core)
    store.nvl_list = [('n', t.text_parameter, {}) for t in rows]
    say('nvl scrolled', None, rows[3].text_parameter, [(t, (60, 100 + 40 * k)) for k, t in enumerate(rows[1:])], nvl_show_core)
    rows[3].slow = True  # the game is still typing its newest sentence
    hide[0] = False
    frame('hide off')
    hide[0] = True
    frame('hide on', 3)
    screen((save, (900, 600)))
    frame('page gone')
    # the speaker's name and a choice's captions, and the game menu opened over them
    who, said = text(u'\u6625\u9999'), text(u'\u5bcc\u58eb\u5c71')
    state['who'] = who
    say('named', who.text_parameter, said.text_parameter, [(who, (60, 460)), (said, (60, 500)), (save, (900, 600))])
    screen((save, (900, 600)))
    state['who'] = None
    frame('named, game menu')
    who = state['who'] = text(who.text_parameter)
    screen((who, (60, 460)), (said, (60, 500)), (save, (900, 600)))
    frame('named, back', 2)
    screen((save, (900, 600)))
    state['who'] = None
    frame('named, gone')
    yes, no = text(u'\u306f\u3044'), text(u'\u3044\u3044\u3048')
    screen((yes, (400, 200)), (no, (400, 260)))

    def game_menu():
        asked, tree = state['choice_screen'], state['tree']
        frame('choice')
        state['choice_screen'] = None
        screen((save, (900, 600)))
        frame('choice, game menu')
        state['choice_screen'], state['tree'] = asked, tree
        frame('choice, back', 2)
    state['during_menu'] = game_menu
    renpy.exports.display_menu([(yes.text_parameter, 1), (no.text_parameter, 2)])
    screen((save, (900, 600)))
    frame('choice, answered')
    # a game whose screens the script cannot walk: a look fails once
    core, walk = sys._megulit_renpy, sys._megulit_renpy.walk
    say('before the fault', None, first, [(text(first), (60, 500)), (save, (900, 600))])
    core.walk = lambda *a, **k: 1 // 0
    core.follow_at = 0.0
    frame('fault')
    core.walk = walk
    last = u'\u6b21\u306e\u53f0\u8a5e\u3067\u3059\u3002'
    say('after the fault', None, last, [(text(last), (60, 500)), (save, (900, 600))])
    Text.render, time.time = original, time_time
    return steps


def run_sink_full(script, ctl, custom=False, scroll=False, following=False):
    fakes = install_fakes()
    out = []
    sys._megulit_renpy_sink = out.append
    src = open(script, 'rb').read().decode('utf-8')
    exec(compile(src, script, 'exec'), {'__name__': '__main__'})
    if following:
        sys.stdout.buffer.write(json.dumps(follow(fakes, ctl, custom, out)).encode('utf-8'))
        return 0
    if scroll:
        sys.stdout.buffer.write(json.dumps(scroll_history(fakes, ctl, custom, out)).encode('utf-8'))
        return 0
    scenario_full(fakes, ctl, out, custom)
    st = fakes[7]
    keep = ('restore_at', 'log_texts', 'tail', 'shown', 'set_calls')
    sys.stdout.buffer.write(json.dumps({'out': out, 'host': dict((k, st.get(k)) for k in keep)}).encode('utf-8'))
    return 0


def run_sink_draw(script, ctl):
    fakes = install_fakes()
    out = []
    sys._megulit_renpy_sink = out.append
    src = open(script, 'rb').read().decode('utf-8')
    exec(compile(src, script, 'exec'), {'__name__': '__main__'})
    scenario_draw(fakes, ctl)
    out.append('HOST set_calls=%s restarts=%d' % (json.dumps(fakes[7].get('set_calls')), fakes[7].get('restarts')))
    sys.stdout.buffer.write(json.dumps(out).encode('utf-8'))
    return 0


def replay_menu(script, ctl, fixture):
    renpy, store, Render, Text, _, _, _, state = install_fakes()
    sys._megulit_renpy_ctl = ctl
    out = []
    sys._megulit_renpy_sink = out.append
    with open(script, 'rb') as f:
        exec(compile(f.read(), script, 'exec'), {'__name__': '__main__'})
    with open(fixture, encoding='utf-8') as f:
        menu = json.load(f)
    root = Render()
    window = root.blit(Render(), (0, 0))
    for item in menu:
        caption = item['caption']
        window.blit(Render(Text(caption, 26, item.get('rows', [caption]))), (item['x'], item['y']))
    state['tree'] = root
    assert store.menu([(item['caption'], i) for i, item in enumerate(menu)]) == 0
    renpy.display.render.render_screen(state['tree'], 1280, 720)  # the game goes on drawing after the choice
    sys.stdout.buffer.write(json.dumps(out).encode('utf-8'))
    return 0


def run_sink(script):
    fakes = install_fakes()
    out = []
    sys._megulit_renpy_sink = out.append
    src = open(script, 'rb').read().decode('utf-8')
    for _ in range(2):  # the DLL runs it again every two seconds: the second run must not wrap twice
        exec(compile(src, script, 'exec'), {'__name__': '__main__'})
    scenario(fakes)
    out.append('HOST alpha3=%s' % (fakes[7].get('alpha3'),))
    sys.stdout.buffer.write(json.dumps(out).encode('utf-8'))
    return 0


def run_pipe(script, ctl, control):
    # The script on its real pipe: MeguLit goes away while its hide event stays set (it crashed). -> what the pipe got first, and
    # whether the game drew its sentence before, while and after.
    import ctypes
    from ctypes import wintypes
    k32 = ctypes.WinDLL('kernel32', use_last_error=True)
    k32.CreateNamedPipeW.restype = wintypes.HANDLE
    k32.CreateNamedPipeW.argtypes = [wintypes.LPCWSTR] + [wintypes.DWORD] * 6 + [wintypes.LPVOID]
    k32.ConnectNamedPipe.argtypes = [wintypes.HANDLE, wintypes.LPVOID]
    k32.ReadFile.argtypes = [wintypes.HANDLE, wintypes.LPVOID, wintypes.DWORD, ctypes.POINTER(wintypes.DWORD), wintypes.LPVOID]
    k32.CloseHandle.argtypes = [wintypes.HANDLE]
    pipe = k32.CreateNamedPipeW('\\\\.\\pipe\\MeguLitRenpy-%d' % os.getpid(), 1, 0, 1, 65536, 65536, 0, None)
    got = []

    def bridge():
        k32.ConnectNamedPipe(pipe, None)
        buf, n, rest = ctypes.create_string_buffer(65536), wintypes.DWORD(), b''
        while b'ToMe_CHARS ' not in rest and k32.ReadFile(pipe, buf, 65536, ctypes.byref(n), None):
            rest += buf.raw[:n.value]
        got.extend(rest.decode('utf-8').splitlines())
    reader = threading.Thread(target=bridge, daemon=True)
    reader.start()
    with open(ctl, 'wb') as f:
        f.write(control.encode('utf-16'))
    sys._megulit_renpy_ctl = ctl
    sys._megulit_renpy_hide = lambda: True
    renpy, store, Render, Text, Matrix, nvl_show_core, say_show, state = install_fakes()
    original, cache = Text.render, {}

    def cached(d, *a, **k):
        if d not in cache:
            cache[d] = original(d, *a, **k)
        return cache[d]
    Text.render = cached
    renpy.display.render.redraw = lambda d, when: cache.pop(d, None)
    with open(script, 'rb') as f:
        exec(compile(f.read(), script, 'exec'), {'__name__': '__main__'})
    what = u'\u4eca\u65e5\u306f\u6674\u308c'
    line = Text(what, 24, [what])

    def drawn(until, seconds=6):
        end = time.time() + seconds
        while time.time() < end:
            root = Render()
            root.blit(Render(line), (60, 500))
            state['tree'] = root
            renpy.display.render.render_screen(root, 1280, 720)
            if (cache[line].alpha != 0.0) == until:
                break
            time.sleep(0.02)
        return cache[line].alpha != 0.0
    state['tree'] = Render()
    renpy.character.display_say(None, what, say_show)
    hidden = not drawn(False)
    reader.join(5)
    k32.CloseHandle(pipe)
    sys.stdout.buffer.write(json.dumps({'first': [l for l in got if l.startswith('ToMe_') and not l.startswith('ToMe_CHARS ')], 'hidden': hidden, 'back': drawn(True)}).encode('utf-8'))
    return 0


def run_dll(dll):
    import ctypes
    from ctypes import wintypes
    k32 = ctypes.WinDLL('kernel32', use_last_error=True)
    k32.CreateNamedPipeW.restype = wintypes.HANDLE
    k32.CreateNamedPipeW.argtypes = [wintypes.LPCWSTR, wintypes.DWORD, wintypes.DWORD, wintypes.DWORD, wintypes.DWORD, wintypes.DWORD, wintypes.DWORD, wintypes.LPVOID]
    k32.ConnectNamedPipe.argtypes = [wintypes.HANDLE, wintypes.LPVOID]
    k32.ReadFile.argtypes = [wintypes.HANDLE, wintypes.LPVOID, wintypes.DWORD, ctypes.POINTER(wintypes.DWORD), wintypes.LPVOID]
    pipe = k32.CreateNamedPipeW('\\\\.\\pipe\\MeguLitRenpy-%d' % os.getpid(), 1, 0, 1, 65536, 65536, 0, None)
    if pipe in (None, wintypes.HANDLE(-1).value):
        print('FAIL cannot create pipe')
        return 2
    got = []

    def reader():
        k32.ConnectNamedPipe(pipe, None)
        buf, n, rest = ctypes.create_string_buffer(65536), wintypes.DWORD(), b''
        while k32.ReadFile(pipe, buf, 65536, ctypes.byref(n), None) and n.value:
            rest += buf.raw[:n.value]
            while b'\n' in rest:
                line, rest = rest.split(b'\n', 1)
                got.append(line.decode('utf-8'))
    threading.Thread(target=reader, daemon=True).start()
    fakes = install_fakes()
    ctypes.WinDLL(os.path.abspath(dll))
    for _ in range(100):  # the DLL's worker finds this interpreter and runs the script on its own thread
        if getattr(sys, '_megulit_renpy', None) is not None:
            break
        time.sleep(0.1)
    else:
        print('FAIL the DLL never ran MeguLitRenpy.py')
        return 3
    scenario(fakes)
    time.sleep(3.5)  # a later run of the script (2 s period) must leave the wrappers as they are
    chars = [l for l in got if l.startswith('ToMe_CHARS ')]
    scenario_lines = [l for l in got if not l.startswith('ToMe_RENPY status ') and not l.startswith('ToMe_CHARS ')]
    if sorted(set(re.search(r' line=(\d+) ', l).group(1) for l in chars)) != ['1', '2', '3', '4']:
        print('FAIL char records %r' % chars)
        return 6
    status = [l for l in got if l.startswith('ToMe_RENPY status ')]
    if scenario_lines != EXPECTED:
        print('FAIL lines differ')
        for l in scenario_lines:
            print('  got ' + l.encode('unicode_escape').decode())
        return 4
    if not status or status[-1] != 'ToMe_RENPY status ok':
        print('FAIL status %r' % status)
        return 5
    print('PASS MeguLitRenpy DLL: found this Python, ran MeguLitRenpy.py under the GIL, wrapped display_say/render_screen once; '
          'NVL page lines with screen boxes, 2x drawable unscaled, zoom branch, ruby left out, ADV nvl=0, new page same=0; pipe protocol; no game attached')
    return 0


if __name__ == '__main__':
    if len(sys.argv) == 3 and sys.argv[1] == '--sink':
        sys.exit(run_sink(sys.argv[2]))
    if len(sys.argv) == 4 and sys.argv[1] == '--sink-draw':
        sys.exit(run_sink_draw(sys.argv[2], sys.argv[3]))
    if len(sys.argv) == 4 and sys.argv[1] == '--sink-full':
        sys.exit(run_sink_full(sys.argv[2], sys.argv[3]))
    if len(sys.argv) == 5 and sys.argv[1] == '--sink-roles':
        sys.exit(run_sink_full(sys.argv[2], sys.argv[3], sys.argv[4]))
    if len(sys.argv) == 5 and sys.argv[1] == '--sink-scroll':
        sys.exit(run_sink_full(sys.argv[2], sys.argv[3], sys.argv[4], scroll=True))
    if len(sys.argv) == 5 and sys.argv[1] == '--sink-follow':
        sys.exit(run_sink_full(sys.argv[2], sys.argv[3], sys.argv[4], following=True))
    if len(sys.argv) == 5 and sys.argv[1] == '--pipe':
        sys.exit(run_pipe(*sys.argv[2:]))
    if len(sys.argv) == 5 and sys.argv[1] == '--replay-menu':
        sys.exit(replay_menu(*sys.argv[2:]))
    if len(sys.argv) == 3 and sys.argv[1] == '--dll':
        sys.exit(run_dll(sys.argv[2]))
    print('usage: host.py --sink MeguLitRenpy.py | --dll MeguLitRenpy64.dll')
    sys.exit(1)
