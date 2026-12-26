// SPDX-License-Identifier: GPL-3.0-or-later
// The Ruby script RgssLines.h hands to the game's own interpreter (RGSSEval) in an RPG Maker XP, VX or VX Ace game nobody calibrated.
// RGSS1 and 2 carry Ruby 1.8.1, RGSS3 1.9.2: only syntax and methods both have, ASCII only. It wraps built-in methods (Bitmap, Window,
// Graphics.update), never a method of the game's scripts, so a reset (F12) that runs those scripts again keeps it in place.
//
// Followed: the bitmap of a Window_Message, character by character as Bitmap#draw_text puts them there. A page counts once it stands
// (the window waits for a key, a choice is open, all of it came in one frame, or nothing was added for QUIET frames); until then the
// game shows it. A page that stands is told to the reader and, while MeguLit hides the game's text, drawn without its characters in
// the same frame: everything else that went into the bitmap (faces, icons, the name row, the rows of a choice) stays. The bitmap with
// the text is kept beside it and comes back the frame the hide ends or the pipe to MeguLit breaks. Characters added to a hidden page
// are shown by the game until the page stands again.
// VX and Ace type a message character by character. Where the whole message is known ($game_message.texts, no control code that moves
// or stops the text), its first character says where all of it goes: the page is told and hidden in that frame, and every character the
// game draws is held against it. One that comes elsewhere ends that: the page is the game's again until it stands.
// Told through the pipe \\.\pipe\MeguLitRgss-<pid> (native/HookBridge.cs PagePipe); hidden while the event Local\MeguLitRgssHide-<pid> is set.
//   ToMe_CHARS engine=rgss line=<page> hidden=<0|1> ... text=<rows separated by \x1f>     (no characters: the page is gone)
//   ToMe_CHARS engine=rgss ... role=choice id=W<window>:<row> box=... sel=...              never hidden
//   ToMe_RGSS who text=<name row>    ToMe_RGSS lost what=line (a page whose characters could not be placed)
#pragma once
namespace RgssPage {
static const char Script[] =
R"RGSS(# encoding: UTF-8
if defined?(::Window_Message) && defined?(::Window) && defined?(::Bitmap) && defined?(::Graphics) && defined?(::Win32API) && !defined?(::MeguLitRgssLines)
module ::MeguLitRgssLines
 QUIET=75
 COPIED=%w(blt stretch_blt fill_rect gradient_fill_rect clear_rect set_pixel)
 # a window of the game's scripts that is no Window_Message (Show Scrolling Text, a message window a script puts in its place) is a
 # story window once MATCH characters in a row that it draws are the event's message now, or all of a shorter one
 MATCH=8
 BLANK=[9,10,13,32,0x3000]
 @pages={}; @owners={}; @line=0; @window=0; @frame=0; @queue=''
 class << self
  def watch
   yield
  rescue StandardError
   nil
  end
  # not force_encoding('BINARY'): the Ruby of RGSS3 does not know that name
  def binary(s); [s].pack('a*'); end
  def size(s); s.respond_to?(:bytesize) ? s.bytesize : s.size; end
  def api(name,args); Win32API.new('kernel32',name,args,'l'); end
  def start
   @pid=api('GetCurrentProcessId','').call
   @open=api('CreateFileA','pllllll'); @mode=api('SetNamedPipeHandleState','lpll'); @write=api('WriteFile','lplpl')
   @close=api('CloseHandle','l'); @event=api('OpenEventA','llp'); @wait=api('WaitForSingleObject','ll')
   install
   ObjectSpace.each_object(::Window){|w| watch{follow(w,w.contents,true) unless w.disposed?}}
  end
  def ready; api('SetEnvironmentVariableA','pp').call('MEGULIT_RGSS_LINES','1'); end

  # ---- the pipe
  def say(s)
   return false unless @pipe
   s=binary(s); return false if size(@queue)+size(s)>262144
   @queue << s << "\n"; true
  end
  def connect
   if @pipe
    listen if !@gate && @frame%30==0
    return
   end
   return unless @frame%30==1
   h=@open.call("\\\\.\\pipe\\MeguLitRgss-#{@pid}",0x40000000,0,0,3,0,0)
   return if h==-1 || h==0
   @mode.call(h,[1].pack('L'),0,0)
   @pipe=h; @queue=binary(''); listen
   say('ToMe_RGSS status following the message window'); say('ToMe_DRAWRUN engine=rgss ready')
  end
  def listen
   h=@event.call(0x100000,0,"Local\\MeguLitRgssHide-#{@pid}"); @gate=h==0 ? nil : h
  end
  def disconnect
   @close.call(@pipe) if @pipe; @close.call(@gate) if @gate
   @pipe=nil; @gate=nil; @queue=binary('')
   @pages.values.each{|p| p[:told]=nil; p[:rows_told]=nil; watch{show(p)}}
  end
  def hiding?; @pipe && @gate && @wait.call(@gate,0)==0 ? true : false; end
  def flush
   return unless @pipe
   @queue << "\n" if @queue.empty? && @frame%15==0
   return if @queue.empty?
   n=[0].pack('L')
   return disconnect if @write.call(@pipe,@queue,size(@queue),n,0)==0
   @queue=@queue[n.unpack('L')[0]..-1] || binary('')
  end

  # ---- the windows and their bitmaps
  def kind(w)
   return :line if w.is_a?(::Window_Message)
   return :choice if defined?(::Window_ChoiceList) && w.is_a?(::Window_ChoiceList)
   nil
  end
  def follow(w,bmp,begun)
   k=kind(w)
   old=@pages.values.find{|p| p[:w].equal?(w)}
   return if old && old[:bmp].equal?(bmp)
   forget(old) if old
   return unless bmp
   return note(w,bmp) unless k
   @pages[bmp.object_id]={:w=>w,:bmp=>bmp,:kind=>k,:n=>(@window+=1)}
   fresh(@pages[bmp.object_id]); @pages[bmp.object_id][:begun]=begun
  end
  def forget(p)
   gone(p); gone_rows(p); drop(p); @pages.delete_if{|k,v| v.equal?(p)}
  end
  def page(bmp); p=@pages[bmp.object_id]; p && p[:bmp].equal?(bmp) ? p : nil; end
  # any other window: what it draws is looked at only while the event shows a message
  def note(w,bmp)
   @owners.delete_if{|k,o| o[:w].equal?(w) || o[:w].disposed?}
   @owners[bmp.object_id]={:w=>w,:bmp=>bmp,:codes=>[],:glyphs=>[],:first=>nil}
  end
  # the characters of the message the event shows now (XP $game_temp.message_text, VX and Ace $game_message.texts), without its
  # control codes and blanks; [] when it shows none
  def message
   t=nil
   t=$game_message.texts if defined?($game_message) && $game_message.respond_to?(:texts)
   t=$game_temp.message_text if t.nil? && defined?($game_temp) && $game_temp.respond_to?(:message_text)
   t=t.join("\n") if t.is_a?(Array)
   t.to_s.gsub(/\\[A-Za-z]+\[[^\]]*\]|\\./,'').unpack('U*').reject{|c| BLANK.include?(c)}
  rescue StandardError
   []
  end
  def candidate(bmp,args)
   o=@owners[bmp.object_id]; return unless o && o[:bmp].equal?(bmp)
   w=o[:w]; return if w.disposed? || w.respond_to?(:index) && w.index.to_i>=0 # a cursor: a menu, an item list
   said=message; return if said.empty?
   box,text,align=args[0].is_a?(::Rect) ? [[args[0].x,args[0].y,args[0].width,args[0].height],args[1],args[2]] : [args[0,4],args[4],args[5]]
   list=measure(bmp,box,text.to_s,align || 0); return if list.empty?
   o[:first]||=@frame; o[:glyphs]+=list; o[:codes]+=list.map{|g| g[:code]}.reject{|c| BLANK.include?(c)}
   n=[MATCH,said.size].min
   return if o[:codes].size<n || !binary(said.pack('U*')).index(binary(o[:codes][-n,n].pack('U*')))
   @owners.delete(bmp.object_id)
   p=@pages[bmp.object_id]={:w=>w,:bmp=>bmp,:kind=>:story,:n=>(@window+=1)}
   fresh(p); add(p,o[:glyphs]); p[:first]=o[:first]
  end
  # all of the message is in the window
  def said_all?(p)
   said=message; codes=p[:glyphs].map{|g| g[:code]}.reject{|c| BLANK.include?(c)}; n=[MATCH,said.size].min
   n>0 && codes.size>=n && codes[-n,n]==said[-n,n]
  end
  def fresh(p)
   drop(p)
   p[:glyphs]=[]; p[:rows]=[]; p[:line]=(@line+=1); p[:stands]=0; p[:quiet]=0
   p[:begun]=false; p[:bad]=false; p[:named]=nil; p[:who]=nil; p[:first]=p[:last]=nil
   p[:plan]=nil; p[:marks]=0
  end
  def drop(p)
   [p[:clean],p[:full]].each{|b| b.dispose if b && !b.disposed?}
   p[:clean]=nil; p[:full]=nil
  end
  def copy(b)
   n=::Bitmap.new(b.width,b.height); n.__megulit_blt(0,0,b,b.rect); n
  end
  def put(b,from); b.__megulit_clear; b.__megulit_blt(0,0,from,from.rect); end
  def band(to,from,y,h)
   r=::Rect.new(0,y,from.width,h)
   to.__megulit_fill_rect(r,::Color.new(0,0,0,0)); to.__megulit_blt(0,y,from,r)
  end

  # The game's font as it is now, on a bitmap of ours. Never the Font itself: Bitmap#font= ties it to that bitmap, and once ours is
  # disposed the game's next "contents.font.size=" raises "disposed bitmap".
  def dress(b,font)
   f=b.font
   %w(name size bold italic shadow outline).each{|n| f.send(n+'=',font.send(n)) if font.respond_to?(n+'=')}
   %w(color out_color).each{|n| c=font.send(n) if font.respond_to?(n+'='); f.send(n+'=',::Color.new(c.red,c.green,c.blue,c.alpha)) if c}
  end

  # ---- what goes into them
  def cleared(bmp)
   o=@owners[bmp.object_id]
   if o && o[:bmp].equal?(bmp) then o[:codes]=[]; o[:glyphs]=[]; o[:first]=nil end
   p=page(bmp); return unless p
   if p[:kind]==:story then forget(p); note(p[:w],bmp); return end # a story window is one for the message it showed
   gone(p); gone_rows(p); fresh(p)
  end
  def copied(bmp,name,args)
   p=page(bmp); return unless p
   [p[:clean],p[:full]].compact.each{|b| b.send(name,*args)}
   return unless name==:__megulit_clear_rect || name==:__megulit_fill_rect && args[-1].is_a?(::Color) && args[-1].alpha==0
   x,y,w,h=args[0].is_a?(::Rect) ? [args[0].x,args[0].y,args[0].width,args[0].height] : args
   out=lambda{|g| g[:x]<x+w && g[:x]+g[:w]>x && g[:top]<y+h && g[:top]+g[:size]>y}
   p[:rows].delete_if{|g| out.call(g)}
   before=p[:glyphs].size; p[:glyphs].delete_if{|g| out.call(g)}
   return if p[:glyphs].size==before
   if p[:glyphs].empty? then cleared_text(p) else p[:stands]=[p[:stands],p[:glyphs].size].min end
  end
  def cleared_text(p)
   rows=p[:rows]; gone(p); fresh(p); p[:rows]=rows
  end
  def before(bmp,args)
   p=page(bmp); return unless p && p[:kind]==:line && !p[:begun] && !p[:clean]
   p[:clean]=copy(bmp)
  end
  def drawn(bmp,args)
   p=page(bmp); return candidate(bmp,args) unless p
   return if p[:begun]
   if args[0].is_a?(::Rect)
    r=args[0]; box=[r.x,r.y,r.width,r.height]; text=args[1]; align=args[2]
   else
    box=args[0,4]; text=args[4]; align=args[5]
   end
   choice=p[:kind]==:choice || p[:kind]==:line && choice_row?(box[1]+box[3]/2)
   [choice ? p[:clean] : nil,p[:full]].compact.each{|b| dress(b,bmp.font); b.__megulit_draw_text(*args)}
   list=measure(bmp,box,text.to_s,align || 0)
   if choice
    p[:rows]+=list; p[:rows_told]=nil
   else
    plan(p,list[0],box) if p[:glyphs].empty? && list.size==1 && (align || 0)==0
    add(p,list)
   end
  rescue StandardError
   p[:bad]=true if p
  end
)RGSS"
R"RGSS(
  # Font#size is the height of the font's row; a kanji of VL Gothic, the font of RGSS3, is a quarter smaller
  def letter(bmp); em=bmp.font.size; w=bmp.text_size([0x56fd].pack('U')).width; w>em/2 && w<em ? w : em; end
  def measure(bmp,box,text,align)
   x,y,w,h=box; em=letter(bmp); full=bmp.text_size(text).width
   return [] if w<=0 || full<=0
   scale=full>w ? [w.to_f/full,0.6].max : 1.0
   left=x; left+=(w-full*scale)/2.0 if align==1; left+=w-full*scale if align==2
   c=bmp.font.color; color=(c.red.to_i<<16)|(c.green.to_i<<8)|c.blue.to_i
   list=[]; prefix=''; at=0
   text.unpack('U*').each do |code|
    ch=[code].pack('U'); prefix << ch; to=bmp.text_size(prefix).width*scale
    if code>=32 && code!=127 && to>at
     list << {:ch=>ch,:code=>code,:x=>left+at,:w=>to-at,:top=>y+(h-em)/2.0,:size=>em,:y=>y,:h=>h,:color=>color}
    end
    at=to
   end
   list
  end
  # The message as its window will type it, one code for each character and 10 between rows; [] when that is not certain
  def typed
   return [] unless defined?($game_message) && $game_message.respond_to?(:texts)
   t=$game_message.texts
   t=t[0,$game_message.choice_start] if $game_message.respond_to?(:choice_start) && $game_message.choice_max.to_i>0
   t=t.join("\n").gsub(/\\[Vv]\[(\d+)\]/){$game_variables[$1.to_i].to_s}
   t=t.gsub(/\\[Nn]\[(\d+)\]/){$game_actors[$1.to_i].name}.gsub(/\\(?:[Cc]\[\d+\]|[.|<>^$])/,'')
   t.index("\\") ? [] : t.unpack('U*')
  end
  def plan(p,g,box)
   return unless hiding?
   codes=watch{typed} || []; return if codes[0]!=g[:code]
   x,y=box; list=[]
   codes.each do |c|
    if c==10 then x=box[0]; y+=box[3]; next end
    m=c<32 || y+box[3]>p[:bmp].height ? nil : measure(p[:bmp],[x,y,9999,box[3]],[c].pack('U'),0)[0]
    return unless m
    m[:plan]=true; list << m; x+=m[:w]
   end
   p[:glyphs]=list; p[:stands]=list.size; p[:plan]=true
  end
  def unplan(p)
   show(p); gone(p); p[:line]=(@line+=1) # what was told of this line was not so
   p[:glyphs].delete_if{|g| g[:plan]}; p[:stands]=0; p[:plan]=nil
  end
  # The same characters a pixel or two aside are the shadow or the outline a script draws under its text
  def add(p,list)
   list.each do |g|
    i=nil
    p[:glyphs].each_with_index{|o,k| i=k if o[:code]==g[:code] && (o[:x]-g[:x]).abs<=3 && (o[:top]-g[:top]).abs<=3 && g[:w]>6}
    unplan(p) if !i && p[:plan]
    if i && p[:plan] then p[:glyphs][i].delete(:plan); p[:glyphs][i][:color]=g[:color]
    elsif i then p[:glyphs][i]=g else p[:glyphs] << g end
   end
   return if list.empty?
   raise 'page too long' if p[:glyphs].size>900
   p[:quiet]=0; p[:marks]+=1; p[:last]=@frame; p[:first]||=@frame
  end
  # The rows of an open choice inside the message window: XP and VX say them as row numbers
  def choice_row?(middle)
   from=nil
   from=[$game_temp.choice_start*32,$game_temp.choice_max] if defined?($game_temp) && $game_temp.respond_to?(:choice_start) && $game_temp.respond_to?(:choice_max)
   from=[$game_message.choice_start*24,$game_message.choice_max] if defined?($game_message) && $game_message.respond_to?(:choice_start) && $game_message.respond_to?(:choice_max)
   from && from[1].to_i>0 && middle>=from[0]
  end

  # ---- every frame, before the game's picture is made
  def tick
   @frame+=1
   connect
   want=hiding?
   @pages.values.each{|p| watch{step(p,want)}}
   flush
   @owners.delete_if{|k,o| o[:w].disposed? || o[:bmp].disposed?} if @frame%300==0
  end
  def step(p,want)
   w=p[:w]
   return forget(p) if w.disposed? || p[:bmp].disposed?
   p[:quiet]+=1
   seen=visible?(w)
   if p[:kind]==:choice then seen && w.active ? tell_rows(p) : gone_rows(p); return end
   seen && w.active ? tell_rows(p) : gone_rows(p)
   show(p) if p[:full] && !want
   if p[:bad]
    if !p[:lost] || p[:lost]!=p[:line] then show(p); gone(p); p[:lost]=p[:line] if say('ToMe_RGSS lost what=line') end
    return
   end
   return gone(p) if p[:glyphs].empty? || !seen
   # a story window is told and stays the game's: its text may scroll, and nothing of it was kept from before its first character
   if p[:kind]==:story then p[:stands]=p[:glyphs].size if stands?(p) || said_all?(p); tell(p,false) if p[:stands]>0; return end
   # the window waits and part of the message never came
   unplan(p) if p[:plan] && (w.respond_to?(:pause) && w.pause || p[:quiet]>=QUIET*2) && p[:glyphs].find{|g| g[:plan]}
   p[:stands]=p[:glyphs].size if stands?(p)
   return if p[:stands]==0
   whole=p[:stands]==p[:glyphs].size
   return if whole && name_row(p)==:wait
   hide=want && (whole || p[:full] ? true : false)
   hide(p) if tell(p,hide) && hide && whole
  end
  def stands?(p)
   w=p[:w]
   return true if w.respond_to?(:pause) && w.pause || !p[:rows].empty? && w.active || p[:quiet]>=QUIET
   return true if @pages.values.find{|c| c[:kind]==:choice && !c[:w].disposed? && c[:w].active && visible?(c[:w])}
   return false if p[:first]!=p[:last] || p[:glyphs].size<2
   # all of it in one frame. VX and Ace also draw a fast first row that way and type the rest: only a finished sentence stands
   !defined?($game_message) && p[:glyphs].size>3 || [0x3002,0xff01,0xff1f,0x300d,0x300f,0xff09,0x2026].include?(p[:glyphs][-1][:code])
  end
  def visible?(w)
   return false unless w.visible && w.contents_opacity>0
   return false if w.respond_to?(:openness) && w.openness<255
   v=w.viewport; !v || !v.disposed? && v.visible
  end
  def hide(p)
   now=[p[:marks],p[:glyphs].size]; return if p[:full] && p[:hid]==now
   p[:full]||=copy(p[:bmp])
   put(p[:bmp],p[:clean]); p[:hid]=now
  end
  def show(p)
   return unless p[:full]
   put(p[:bmp],p[:full]) unless p[:bmp].disposed?
   p[:full].dispose; p[:full]=nil
  end

  # ---- the reader's side
  def rows(list)
   out=[]; list.each{|g| out[-1] && (out[-1][-1][:top]-g[:top]).abs<=g[:size]/2.0 ? out[-1] << g : out << [g]}; out
  end
  # A first row that only says who speaks stays the game's: the name in black brackets, or a short row before an opening quote
  def name_row(p)
   return if p[:named] || p[:full]
   r=rows(body(p)); return if r.size<2
   a=r[0].map{|g| g[:code]}; b=r[1][0][:code]
   bracket=a[0]==0x3010 && a[-1]==0x3011
   short=a.size<=12 && [0x300c,0x300e,0xff08].include?(b) && (a & [0x3001,0x3002,0xff01,0xff1f,0x2026,0x300c,0x300d,0x300e,0x300f]).empty?
   return unless bracket || short
   return :wait if r[0].find{|g| g[:plan]} # its picture is kept, so it has to be there
   p[:named]=r[0]; p[:who]=(bracket ? r[0][1..-2] : r[0]).map{|g| g[:ch]}.join
   top=r[0].map{|g| g[:y]}.min; band(p[:clean],p[:bmp],top,r[0].map{|g| g[:y]+g[:h]}.max-top)
  end
  # The small characters a script sets above a word are its reading
  def body(p)
   list=p[:glyphs][0,p[:stands]]; em=list.map{|g| g[:size]}.max; list.select{|g| g[:size]>em*0.7}
  end
  def readings(p,list)
   em=list.map{|g| g[:size]}.max; spans=[]
   rows(p[:glyphs][0,p[:stands]].select{|g| g[:size]<=em*0.7 && g[:code]<65536}).each do |r|
    run=[]; runs=[run]
    r.each{|g| if run[-1] && g[:x]-run[-1][:x]-run[-1][:w]>g[:w] then run=[]; runs << run end; run << g}
    runs.each do |s|
     x0=s[0][:x]; x1=s[-1][:x]+s[-1][:w]; under=nil
     list.each{|g| under=g[:top] if g[:top]>s[0][:top] && (!under || g[:top]<under)}
     own=[]; list.each_with_index{|g,i| own << i if under && (g[:top]-under).abs<=g[:size]/2.0 && [x1,g[:x]+g[:w]].min-[x0,g[:x]].max>g[:w]/4.0}
     spans << [own[0],own.size,s.map{|g| g[:code]}] if !own.empty? && own[-1]-own[0]==own.size-1
    end
   end
   spans=spans.sort_by{|s| s[0]}; last=0
   spans.select{|s| ok=s[0]>=last; last=s[0]+s[1] if ok; ok}
  end
  def origin(w)
   pad=w.respond_to?(:padding) ? w.padding : 16; v=w.viewport
   x=w.x+pad-w.ox; y=w.y+pad-w.oy
   v ? [x+v.rect.x-v.ox,y+v.rect.y-v.oy] : [x,y]
  end
  def head(line,hidden,n,rects)
   s=Graphics.respond_to?(:width) ? [Graphics.width,Graphics.height] : [640,480]
   "ToMe_CHARS engine=rgss line=#{line} hidden=#{hidden ? 1 : 0} sw=#{s[0]} sh=#{s[1]} vx=0 vy=0 vw=0 vh=0 n=#{n} rects=#{rects}"
  end
  def number(n); ('%.2f' % n).sub(/\.?0+\z/,''); end
  def tell(p,hidden)
   list=body(p); list-=p[:named] if p[:named]
   return false if list.empty?
   o=origin(p[:w])
   rects=list.map{|g| [o[0]+g[:x],o[1]+g[:top],g[:w],g[:size]].map{|n| number(n)}.join(',')}.join(';')
   ruby=readings(p,list).map{|s| "#{s[0]}:#{s[1]}:"+s[2].map{|c| '%04x' % c}.join}.join('|')
   text=rows(list).map{|r| r.map{|g| g[:ch]}.join}.join("\037")
   record=head(p[:line],hidden,list.size,rects)+(' color=%06x' % list[0][:color])+(ruby.empty? ? '' : ' ruby='+ruby)+" em=#{number(list[0][:size])} text="+text
   return true if p[:told]==record || p[:kind]==:story && p[:told_text]==text # scrolled, not changed
   if p[:who] then return false unless say('ToMe_RGSS who text='+p[:who]); p[:who]=nil end
   return false unless say(record)
   p[:told]=record; p[:told_text]=text; true
  end
  def gone(p)
   say(head(p[:line],false,0,'')+' text=') if p[:told]
   p[:told]=nil; p[:told_text]=nil
  end
  def tell_rows(p)
   return gone_rows(p) if p[:rows].empty?
   o=origin(p[:w]); index=p[:w].respond_to?(:index) ? p[:w].index : -1; i=-1
   lines=rows(p[:rows].sort_by{|g| [g[:top],g[:x]]}).map do |r|
    i+=1; x=r.map{|g| g[:x]}.min
    box=[o[0]+x,o[1]+r[0][:top],r.map{|g| g[:x]+g[:w]}.max-x,r[0][:size]].map{|n| number(n)}.join(',')
    head(@line,false,0,'')+" role=choice id=W#{p[:n]}:#{i} box=#{box} sel=#{i==index ? 1 : 0} text="+r.map{|g| g[:ch]}.join
   end
   key=lines.map{|s| s.sub(/ line=\d+/,'')}
   return if p[:rows_told]==key
   gone_rows(p) if p[:rows_told] && p[:rows_told].size>key.size
   p[:rows_told]=key if say(lines.join("\n"))
  end
  def gone_rows(p)
   say(head(@line,false,0,'')+" role=choice id=W#{p[:n]}: box=0,0,0,0 text=") if p[:rows_told]
   p[:rows_told]=nil
  end

  # ---- the wrappers: the built-in's own result and exceptions, whatever happens in here
  def install
   ::Bitmap.class_eval do
    alias_method :__megulit_draw_text,:draw_text
    def draw_text(*a)
     ::MeguLitRgssLines.watch{::MeguLitRgssLines.before(self,a)}
     r=__megulit_draw_text(*a); ::MeguLitRgssLines.drawn(self,a); r
    end
    alias_method :__megulit_clear,:clear
    def clear(*a); r=__megulit_clear(*a); ::MeguLitRgssLines.watch{::MeguLitRgssLines.cleared(self)}; r; end
   end
   COPIED.each do |m|
    next unless ::Bitmap.method_defined?(m)
    ::Bitmap.class_eval("alias_method :__megulit_#{m},:#{m}\ndef #{m}(*a); r=__megulit_#{m}(*a); ::MeguLitRgssLines.watch{::MeguLitRgssLines.copied(self,:__megulit_#{m},a)}; r; end")
   end
   ::Window.class_eval do
    alias_method :__megulit_contents,:contents=
    def contents=(b); r=__megulit_contents(b); ::MeguLitRgssLines.watch{::MeguLitRgssLines.follow(self,b,false)}; r; end
   end
   class << ::Graphics
    alias_method :__megulit_update,:update
    def update(*a); ::MeguLitRgssLines.watch{::MeguLitRgssLines.tick}; __megulit_update(*a); end
   end
  end
 end
end
::MeguLitRgssLines.start
end
::MeguLitRgssLines.ready if defined?(::MeguLitRgssLines)
)RGSS";
}
