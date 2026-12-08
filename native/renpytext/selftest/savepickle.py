# SPDX-License-Identifier: GPL-3.0-or-later
# A save must still work after MeguLitRenpy.py is in the game (live 2026-12-08, Ren'Py 7.3.5: the script had replaced
# store.menu with a closure and every save failed with PicklingError). Runs the production script against the inert host.
import sys, os, json, runpy, pickle
host = runpy.run_path(os.path.join(os.path.dirname(__file__), 'host.py'), run_name='savepickle_host')
renpy, store, Render, Text, Matrix, nvl_show, say_show, state = host['install_fakes']()
out = []
sys._megulit_renpy_sink = out.append
sys._megulit_renpy_hide = lambda: False
# as in Ren'Py, these are module-level functions that pickle finds by module and name
for module, name in (('renpy.character', 'display_say'), ('renpy.exports', 'display_menu'), ('renpy.display.render', 'render_screen')):
    fn = getattr(sys.modules[module], name)
    fn.__module__, fn.__name__, fn.__qualname__ = module, name, name
menu_before = store.menu
store_before = dict(vars(store))
runpy.run_path(sys.argv[1], run_name='savepickle_script')
results = []


def check(name, fn):
    try:
        fn()
        results.append({'name': name, 'pass': True})
    except Exception as error:
        results.append({'name': name, 'pass': False, 'error': type(error).__name__ + ': ' + str(error)})


def store_untouched():
    assert store.menu is menu_before, 'store.menu was replaced'
    changed = [k for k, v in vars(store).items() if k not in store_before or store_before[k] is not v]
    assert not changed, changed


def wrappers_pickle():
    # what a save holds of a function is its module and name: each wrapper must be found there again
    for module, name in (('renpy.character', 'display_say'), ('renpy.exports', 'display_say'), ('renpy.exports', 'display_menu'),
                         ('renpy', 'display_menu'), ('renpy.display.render', 'render_screen')):
        fn = getattr(sys.modules[module], name)
        assert getattr(fn, '_megulit', False), (module, name, 'not wrapped')
        assert pickle.loads(pickle.dumps(fn)) is fn, (module, name)


def script_menu_found():
    # the script's menu statement calls store.menu (the game's own function): the captions are still reported
    root = Render()
    window = root.blit(Render(), (0, 0))
    window.blit(Render(Text('yes', 24, ['yes'])), (100, 200))
    window.blit(Render(Text('no', 24, ['no'])), (100, 280))
    state['tree'] = root
    with open(sys.argv[2], 'wb') as f:
        f.write(b'#cfg roles=1 embed=0 zh=0\n')
    sys._megulit_renpy.ctl_at = 0
    before = len(out)
    assert store.menu([('yes', 1), ('no', 2), ('heading', None)]) == 1
    renpy.display.render.render_screen(state['tree'], 1280, 720)  # the frame after the menu closed
    choices = [x for x in out[before:] if ' role=choice ' in x]
    assert [x.rsplit('text=', 1)[1] for x in choices] == ['yes', 'no', ''], choices


sys._megulit_renpy_ctl = sys.argv[2]
check('the game store is never written', store_untouched)
check('every wrapped function pickles by module and name', wrappers_pickle)
check('a script menu through the untouched store.menu is still found', script_menu_found)
sys.stdout.write(json.dumps({'scope': 'actual script with inert host, not game', 'checks': len(results), 'results': results}))
sys.exit(1 if any(not item['pass'] for item in results) else 0)
