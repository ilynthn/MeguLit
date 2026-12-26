# SPDX-License-Identifier: GPL-3.0-or-later
# What native/megulithook/RgssPage.rb.h needs of RPG Maker's built-in classes, on a current Ruby: a bitmap is the list of what can be
# seen in it, the pipe and the event of the bridge are plain variables. No game and no vendor code.
require 'json'
Encoding.default_external='UTF-8'
$env={}; $bridge=nil; $gate=false; $wire=''.b
# RGSS301.dll: "unknown encoding name - BINARY"
class String
 alias standin_force_encoding force_encoding
 def force_encoding(e);raise ArgumentError,'unknown encoding name - BINARY' if e.to_s=='BINARY';standin_force_encoding(e);end
end
class Win32API
 def initialize(dll,name,args,result);@name=name;end
 def call(*a)
  case @name
  when 'GetCurrentProcessId';42
  when 'CreateFileA';$bridge && a[0]=="\\\\.\\pipe\\MeguLitRgss-42" ? 7 : -1
  when 'OpenEventA';a[2]=="Local\\MeguLitRgssHide-42" && $bridge ? 8 : 0
  when 'WaitForSingleObject';$gate ? 0 : 258
  when 'WriteFile'
   return 0 unless $bridge
   n=[a[2],$bridge].min;$wire << a[1].byteslice(0,n);a[3].replace([n].pack('L'));1
  when 'SetEnvironmentVariableA';$env[a[0]]=a[1];1
  else 1
  end
 end
end
class Color
 attr_accessor :red,:green,:blue,:alpha
 def initialize(r,g,b,a=255);@red,@green,@blue,@alpha=r,g,b,a;end
end
class Rect
 attr_accessor :x,:y,:width,:height
 def initialize(x,y,w,h);@x,@y,@width,@height=x,y,w,h;end
end
# A Font belongs to the bitmap it was last given to: with that bitmap disposed, setting its size raises (RGSS301.dll)
class Font
 attr_accessor :color,:owner
 attr_reader :size
 def initialize;@size=20;@color=Color.new(255,255,255);end
 def size=(n);raise 'disposed bitmap' if @owner && @owner.disposed?;@size=n;end
end
class Bitmap
 attr_accessor :ink
 attr_reader :font,:width,:height
 def initialize(w,h);@width,@height,@font,@ink=w,h,Font.new,[];$bitmaps=($bitmaps||0)+1;end
 def font=(f);f.owner=self;@font=f;end
 def rect;Rect.new(0,0,@width,@height);end
 def disposed?;@gone;end
 def dispose;$bitmaps-=1 unless @gone;@gone=true;end
 def text_size(t);Rect.new(0,0,t.each_char.sum{|c| c.ord<256 ? @font.size/2 : @font.size},@font.size);end
 def draw_text(*a)
  raise 'host draw failure' if a.include?('RAISE')
  x,y,w,h,t=a[0].is_a?(Rect) ? [a[0].x,a[0].y,a[0].width,a[0].height,a[1]] : a
  @ink+=[[x,y,w,h,t.to_s]];:drawn
 end
 def clear;@ink=[];:cleared;end
 def blt(x,y,src,r,opacity=255);@ink+=src.ink.select{|i| i[1]+i[3]>r.y && i[1]<r.y+r.height}.map{|i| [i[0]+x-r.x,i[1]+y-r.y,*i[2..-1]]};:blitted;end
 def fill_rect(*a)
  x,y,w,h=a[0].is_a?(Rect) ? [a[0].x,a[0].y,a[0].width,a[0].height] : a
  @ink=@ink.reject{|i| i[0]<x+w && i[0]+i[2]>x && i[1]<y+h && i[1]+i[3]>y};:filled
 end
end
class Window
 attr_accessor :x,:y,:width,:height,:ox,:oy,:contents_opacity,:visible,:viewport,:pause,:active,:contents
 def initialize(x,y,w,h);@x,@y,@width,@height=x,y,w,h;@ox=@oy=0;@visible=true;@contents_opacity=255;@pause=@active=false;end
 def disposed?;@gone;end
 def dispose;@gone=true;end
end
class Window_Base < Window
 def initialize(x,y,w,h);super;self.contents=Bitmap.new(w-32,h-32);end
end
class Window_Selectable < Window_Base
 attr_accessor :index
 def initialize(*a);super;@index=-1;end
end
class Window_Message < Window_Selectable;end
module Graphics
 $shown=[]
 def self.update;$shown << ObjectSpace.each_object(Window).reject(&:disposed?).select(&:visible).sort_by(&:object_id).flat_map{|w| w.contents ? w.contents.ink.map{|i| i[4]} : []}.join;:updated;end
end
# a step of the test: what the reader was told and what the game's own picture shows at its end
def step(name,frames=1)
 $wire=''.b;$shown=[]
 frames.times{Graphics.update}
 ($steps||=[]) << [name,$wire.dup.force_encoding('UTF-8').split("\n").reject(&:empty?),$shown]
end
def finish;puts JSON.generate({:steps=>$steps,:env=>$env,:bitmaps=>$bitmaps});end
