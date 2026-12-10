# SPDX-License-Identifier: GPL-3.0-or-later
# Executes the production script with an inert render host, never a game or COM.
import sys, os, json, runpy
host = runpy.run_path(os.path.join(os.path.dirname(__file__), 'host.py'), run_name='control_host')
fakes = host['install_fakes']()
renpy, store, Render, Text, Matrix, nvl_show, say_show, state = fakes
out = []
sys._megulit_renpy_sink = out.append
sys._megulit_renpy_hide = lambda: False
sys._megulit_renpy_ctl = sys.argv[2]
runpy.run_path(sys.argv[1], run_name='control_script')
core = sys._megulit_renpy
results = []
def check(name, fn):
    try:
        fn()
        results.append({'name': name, 'pass': True})
    except Exception as error:
        results.append({'name': name, 'pass': False, 'error': type(error).__name__ + ': ' + str(error)})
def control(data):
    if data is None:
        if os.path.isfile(sys.argv[2]): os.unlink(sys.argv[2])
    else:
        with open(sys.argv[2], 'wb') as stream: stream.write(data)
    core.ctl_at = 0
    core.ctl()
def permission(data, roles, full):
    control(data)
    assert core.cfg['roles'] == roles, repr(core.cfg)
    assert core.cfg['embedAll'] == full, repr(core.cfg)
for codec in ['utf-8', 'utf-8-sig', 'utf-16', 'utf-16le']:
    check('complete real transport '+codec, lambda codec=codec: permission('#cfg roles=1 embed=0 zh=1 embedAll=1\r\n'.encode(codec),1,1))
bad = [
    ('roles numeric prefix', b'#cfg roles=10 embed=0 zh=1\n'),
    ('embedAll numeric prefix', b'#cfg roles=0 embed=0 zh=1 embedAll=10\n'),
    ('duplicate roles', b'#cfg roles=0 roles=1 embed=0\n'),
    ('duplicate embedAll', b'#cfg roles=0 embedAll=0 embedAll=1\n'),
    ('duplicate identical flag', b'#cfg roles=1 roles=1 embedAll=1\n'),
    ('cfg inside body', b'body\n#cfg roles=1 embedAll=1\n'),
    ('cfg prefix', b'#cfgx roles=1 embedAll=1\n'),
    ('incomplete header', b'#cfg roles=1 embedAll=1'),
    ('nonascii header', '#cfg roles=1 embedAll=1 Ā\n'.encode('utf-16')),
    ('NUL header', b'#cfg roles=1\x00 embedAll=1\n'),
    ('invalid utf8', b'#cfg roles=1 embedAll=1\xff\n'),
    ('second cfg cannot grant', b'#cfg roles=0 embedAll=0\n#cfg roles=1 embedAll=1\n'),
    ('missing/read failure', None),
]
for name,data in bad:
    check(name,lambda data=data: permission(data,0,0))
def old_embed_file():
    # a control file as kernels before 2026-12-10 wrote it for draw.embed, with a replacement: the game never draws it
    text=Text('neutral literal',24,['neutral literal'])
    state['tree'] = Render(text)
    control(('#cfg roles=0 embed=1 zh=1\nneutralliteral\t0:2:abc\tneutral target\n').encode('utf-16'))
    renpy.character.display_say(None,'neutral literal',say_show)
    renpy.display.render.render_screen(state['tree'],1280,720)
    assert text.text_parameter == 'neutral literal' and not getattr(text, 'set_calls', None)
    assert 'embed' not in core.cfg and ' emb=' not in ''.join(out)
check('an old embed=1 control file with a replacement never changes a Text',old_embed_file)
def name_identity():
    name=Text('PeerName',20,['PeerName'])
    decoy=Text('PeerName',20,['PeerName'])
    what=Text('literal',24,['literal'])
    root=Render()
    root.blit(Render(decoy),(900,20))
    root.blit(Render(name),(50,450))
    root.blit(Render(what),(50,500))
    state['who']=name
    state['tree']=root
    control(b'#cfg roles=1 embed=0 zh=0\n')
    before=len(out)
    renpy.character.display_say('PeerName','literal',say_show)
    names=[x for x in out[before:] if ' role=name ' in x]
    assert len(names)==1 and 'box=50,450,' in names[0], names
    before=len(out)
    control(b'#cfg roles=0 embed=0 zh=0\n')
    assert any(' role=name ' in x and x.endswith('text=') for x in out[before:])
    assert not any(' role=choice ' in x for x in out[before:])
    before=len(out)
    renpy.display.render.render_screen(root,1280,720)
    assert not any(' role=' in x and not x.endswith('text=') for x in out[before:])
    control(b'#cfg roles=1 embed=0 zh=0\n')
    renpy.display.render.render_screen(root,1280,720)
    assert any(' role=name ' in x and x.endswith('text=PeerName') for x in out[before:])
check('name widget identity, decoy, revoke and fresh grant',name_identity)
def menu_alias():
    root=Render()
    window=root.blit(Render(),(0,0))
    a,b=Text('same',24,['same']),Text('same',24,['same'])
    window.blit(Render(a),(100,200))
    window.blit(Render(b),(100,280))
    state['tree']=root
    control(b'#cfg roles=0 embed=0 zh=0\n')
    before=len(out)
    assert store.menu([('same',1),('same',2),('heading',None)]) == 1
    choices=[x for x in out[before:] if ' role=choice ' in x and not x.endswith('text=')]
    assert len(choices)==2, choices
    assert 'id=C:0 box=100,200,' in choices[0] and 'id=C:1 box=100,280,' in choices[1]
check('preinjection store alias and duplicate captions retain action identity',menu_alias)

def narrator_clears_name():
    name_identity()
    text=Text('narration',24,['narration'])
    state['tree']=Render(text)
    state['who']=None
    before=len(out)
    renpy.character.display_say(None,'narration',say_show)
    empty=[x for x in out[before:] if ' role=name ' in x and x.endswith('text=')]
    assert len(empty)==1 and 'id=N: ' in empty[0], empty
    renpy.display.render.render_screen(state['tree'],1280,720)
    assert len([x for x in out[before:] if ' role=name ' in x])==1
check('speaker to narrator clears previous name once',narrator_clears_name)

def empty_caption():
    root=Render()
    window=root.blit(Render(),(0,0))
    window.blit(Render(Text('visible',24,['visible'])),(100,200))
    state['tree']=root
    control(b'#cfg roles=1 embed=0 zh=0\n')
    before=len(out)
    store.menu([('visible',1),('',2),('heading',None)])
    choices=[x for x in out[before:] if ' role=choice ' in x and not x.endswith('text=')]
    assert len(choices)==1 and choices[0].endswith('text=visible'), choices
check('empty labels are nonaction headings in the standard menu',empty_caption)
sys.stdout.write(json.dumps({'scope':'actual script with inert host, not game','checks':len(results),'results':results}))
sys.exit(1 if any(not item['pass'] for item in results) else 0)
