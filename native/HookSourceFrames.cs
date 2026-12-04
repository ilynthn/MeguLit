// SPDX-License-Identifier: GPL-3.0-or-later
using System;using System.Collections.Generic;
// The draw adapters frame complete script strings before LunaHost buffers them. Content is never deduplicated.
public sealed class HookSourceFrames{
 readonly Dictionary<string,string> Pending=new Dictionary<string,string>();
 public void Clear(){Pending.Clear();}
 public List<string> Feed(string key,string input){
  string tail;Pending.TryGetValue(key,out tail);string data=(tail??"")+(input??"");var frames=new List<string>();int at=0;
  while(true){int start=data.IndexOf('\x1e',at);if(start<0){Pending.Remove(key);break;}int end=data.IndexOf('\x1f',start+1);if(end<0){if(data.Length-start<=16000){if(Pending.Count>100)Pending.Clear();Pending[key]=data.Substring(start);}else Pending.Remove(key);break;}/* a frame mark inside a frame: the frame before it lost its end on the way, and the text starts at the last mark */int inner=data.LastIndexOf('\x1e',end-1,end-start-1);if(inner>start)start=inner;frames.Add(data.Substring(start+1,end-start-1));at=end+1;}
  return frames;
 }
 public static bool SelfTest(){var p=new HookSourceFrames();if(p.Feed("a","\x1e前").Count!=0)return false;var a=p.Feed("a","半\x1f\x1e同じ。\x1f\x1e同じ。\x1f");if(a.Count!=3||a[0]!="前半"||a[1]!="同じ。"||a[2]!="同じ。")return false;var c=p.Feed("c","\x1e切れた\x1e次。\x1f\x1e後。\x1f");if(c.Count!=2||c[0]!="次。"||c[1]!="後。")return false;return p.Feed("b","\x1e繰り返す。繰り返す。\x1f")[0]=="繰り返す。繰り返す。";}
}

// Artemis IET's print commands for one page can arrive as several layout calls.
public sealed class ArtemisIetPages{
 public sealed class Index{public string[] lines{get;set;} public string roles{get;set;} public string[] who{get;set;}}
 readonly string[] pages;
 readonly HashSet<string> labels=new HashSet<string>(StringComparer.Ordinal);
 string prefix="";
 public ArtemisIetPages(Index index,string[] original){
  var body=new List<string>();
  for(int i=0;i<index.lines.Length;i++){
   string text=index.lines[i].Replace("\n","").Replace("\r","");
   if(index.roles[i]=='b'&&!String.IsNullOrWhiteSpace(original[i]))body.Add(text);
   if(index.roles[i]=='c')labels.Add(text);
   if(index.who!=null&&index.who[i]!="")labels.Add(index.who[i]);
  }
  body.Sort(StringComparer.Ordinal);pages=body.ToArray();
 }
 public static bool SelfTest(){
  var index=new Index{lines=new[]{"話がある。\n駅（Station）で待つ。","次の頁だ。","駅へ行く","……"},roles="bbcc",who=new[]{"語り手","","",""}};
  var pages=new ArtemisIetPages(index,index.lines);
  return !pages.BodyPiece("語り手")&&pages.BodyPiece("話がある。")&&pages.BodyPiece("駅（")&&pages.BodyPiece("Station")&&
   pages.BodyPiece("）")&&pages.BodyPiece("で待つ。")&&pages.BodyPiece("次の頁だ。")&&!pages.BodyPiece("駅へ行く")&&!pages.BodyPiece("……");
 }
 bool Page(string value){return Array.BinarySearch(pages,value,StringComparer.Ordinal)>=0;}
 bool Starts(string value){
  int i=Array.BinarySearch(pages,value,StringComparer.Ordinal);
  return i>=0||~i<pages.Length&&pages[~i].StartsWith(value,StringComparison.Ordinal);
 }
 public bool BodyPiece(string text){
  if(text.Length==0||labels.Contains(text)){prefix="";return false;}
  string next=prefix+text;
  if(prefix.Length==0||!Starts(next))next=text;
  if(!Starts(next)){prefix="";return false;}
  prefix=Page(next)?"":next;return true;
 }
}

// LunaHost may flush multiple successive embed callbacks as one unmarked string.
// Only collapse a batch that exactly reconstructs from individual callbacks.
public sealed class EmbedSourceBatch{
 readonly List<string> Lines=new List<string>();readonly List<DateTime> Times=new List<DateTime>();
 DateTime LastAt;
 public void Clear(){Lines.Clear();Times.Clear();PageLines.Clear();PageTimes.Clear();}
 /* E542 (user, CLANNAD HD prologue in ADV: one sentence per click): the engine hands the hook every sentence up to the next
    stop at once (eight callbacks in 60 ms) and LunaHost flushes them seconds later as one string, while the game shows them
    one click at a time. When an output is exactly a run of two or more separate callbacks (newest last), those callbacks
    are its parts, oldest first, and ageMs is how long ago the first of them came (clicks since then were advances). */
 readonly List<string> PageLines=new List<string>();readonly List<DateTime> PageTimes=new List<DateTime>();
 public List<string> Parts(string output,DateTime now,out double ageMs){ageMs=0;string value=(output??"").Trim();if(value.Length==0||PageLines.Count<2)return null;
  for(int end=PageLines.Count-1;end>=1;end--){int at=value.Length;var parts=new List<string>();
   for(int i=end;i>=0&&at>0;i--){string line=PageLines[i];if(line.Length==0||line.Length>at||String.CompareOrdinal(value,at-line.Length,line,0,line.Length)!=0)break;parts.Insert(0,line);at-=line.Length;
    if(at==0&&parts.Count>=2&&parts.Count<=40&&(now-PageTimes[i]).TotalSeconds<=15){for(int k=parts.Count-1;k>0;k--)if(Continues(parts[k])){parts[k-1]+=parts[k];parts.RemoveAt(k);}if(parts.Count<2)return null;ageMs=(now-PageTimes[i]).TotalMilliseconds;return parts;}}}
  return null;}
 /* the lines that came in one burst with the newest (each within 300 ms of the next), oldest first */
 public List<string> Recent(DateTime now){var r=new List<string>();if((now-LastAt).TotalMilliseconds>1500)return r;for(int i=Lines.Count-1;i>=0;i--){if(i<Lines.Count-1&&(Times[i+1]-Times[i]).TotalMilliseconds>300)break;r.Insert(0,Lines[i]);}return r;}
 public void Add(string text,DateTime now){
  if(String.IsNullOrWhiteSpace(text)||text.Length>4000)return;
  if((now-LastAt).TotalMilliseconds>1500){Lines.Clear();Times.Clear();}
  LastAt=now;Lines.Add(text.Trim());Times.Add(now);
  if(PageLines.Count>0&&(now-PageTimes[PageTimes.Count-1]).TotalSeconds>15){PageLines.Clear();PageTimes.Clear();}
  PageLines.Add(text.Trim());PageTimes.Add(now);if(PageLines.Count>64){PageLines.RemoveAt(0);PageTimes.RemoveAt(0);}
  if(Lines.Count>128){Lines.RemoveAt(0);Times.RemoveAt(0);}
 }
 public string LastLine(string output,DateTime now){
  if(Lines.Count<2||(now-LastAt).TotalMilliseconds>1500)return output;
  string value=output.Trim();
  if(Lines.Contains(value))return output;
  // E261 (user: a line already read came back glued to the next one, 「うーい」「うーい」「あ、ナツく……」x4): some engines
  // keep redrawn lines in their text buffer. Split the tail into known lines; any repeat means redraw residue, so show
  // only the newest line.
  {var known=new List<string>(new HashSet<string>(Lines));known.Sort((x,y)=>y.Length-x.Length);
   var parts=new List<string>();int at=value.Length;
   while(at>0){while(at>0&&Char.IsWhiteSpace(value[at-1]))at--;if(at==0)break;string hit=null;
    foreach(var line in known)if(line.Length>0&&line.Length<=at&&String.CompareOrdinal(value,at-line.Length,line,0,line.Length)==0){hit=line;break;}
    if(hit==null)break;parts.Add(hit);at-=hit.Length;}
   if(parts.Count>=2){var newestFirst=new List<string>(parts);newestFirst.Reverse();if(new HashSet<string>(parts).Count<parts.Count||!Kana(parts[0])&&parts.Exists(Kana))return Japanese(newestFirst,parts[0]);}}
  for(int end=Lines.Count-1;end>0;end--){
   int offset=value.Length;
   for(int i=end;i>=0;i--){
    string line=Lines[i];
    offset-=line.Length;
    if(offset<0||String.CompareOrdinal(value,offset,line,0,line.Length)!=0)break;
    // E251 (user: Ctrl-skip still dumped several lines): two or more recent lines at the end are enough; the start may
    // be a line recorded before the 1.5 s window.
    if(i<end&&(offset==0||end-i>=1)){int first=end;while(first>i&&Continues(Lines[first]))first--;if(first<end)return String.Concat(Lines.GetRange(first,end-first+1));return Japanese(Lines.GetRange(i,end-i+1),Lines[end]);}
    if(offset>0&&value[offset-1]=='\n'){
     offset--;
     if(offset>0&&value[offset-1]=='\r')offset--;
    }
   }
  }
  return output;
 }
 /* Artemis64x encodes each rt2 span separately. Only a complete quoted message reconstructed exactly from this flush
    can replace the ordinary newest-line rule; unquoted pages and ambiguous buffers keep that rule. */
 public string ArtemisQuoteLine(string output,DateTime now){
  string fallback=LastLine(output,now),value=(output??"").Trim();
  if(Lines.Count<2||(now-LastAt).TotalMilliseconds>1500)return fallback;
  for(int end=Lines.Count-1;end>0;end--){int at=value.Length;var parts=new List<string>();
   for(int i=end;i>=0&&at>0;i--){string part=Lines[i];if(part.Length>at||String.CompareOrdinal(value,at-part.Length,part,0,part.Length)!=0)break;
    at-=part.Length;parts.Insert(0,part);if(at!=0)continue;
    int start=-1;var quotes=new Stack<char>();
    for(int p=0;p<parts.Count;p++){string s=parts[p];
     if(quotes.Count==0){start=s.Length>0&&(s[0]=='「'||s[0]=='『')?p:-1;}
     if(start<0)continue;
     foreach(char ch in s){if(ch=='「'||ch=='『')quotes.Push(ch);else if(ch=='」'||ch=='』'){
       if(quotes.Count==0||quotes.Pop()!=(ch=='」'?'「':'『'))return fallback;}}
    }
    if(start>=0&&start<parts.Count-1&&quotes.Count==0)return String.Concat(parts.GetRange(start,parts.Count-start));
    return fallback;
   }
  }
  return fallback;
 }
 public static bool ArtemisQuoteSelfTest(){
  var now=DateTime.UtcNow;var batch=new EmbedSourceBatch();
  string first="「鴻さん、男子の分の宿題は集め終わった。",tail="全員分あるはずだけど、気になるならもう一度確認して」";
  batch.Add("義大",now);batch.Add(first,now);batch.Add(tail,now);
  if(batch.ArtemisQuoteLine("義大"+first+tail,now)!=first+tail||batch.LastLine("義大"+first+tail,now)!=tail)return false;
  var next=new EmbedSourceBatch();next.Add(first,now);next.Add(tail,now);next.Add("「次のページ。」",now);
  if(next.ArtemisQuoteLine(first+tail+"「次のページ。」",now)!="「次のページ。」")return false;
  if(batch.ArtemisQuoteLine("未記録"+first+tail,now)!=batch.LastLine("未記録"+first+tail,now))return false;
  string[][] messages={
   new[]{"鴻さん","「あっ、いつもありがとー♪","毎回手伝ってもらってるね」"},
   new[]{"鴻さん","「そんなこと言って、忙しくてもやってくれてるでしょ？","今度ちゃんとお礼しないとね」"},
   new[]{"鴻さん","「『本当』なの？","うん、本当だよ」"}
  };
  foreach(var parts in messages){var b=new EmbedSourceBatch();foreach(string s in parts)b.Add(s,now);
   if(b.ArtemisQuoteLine(String.Concat(parts),now)!=parts[1]+parts[2])return false;}
  string[][] unchanged={new[]{"一行目。","二行目。"},new[]{"設定","戻る"},new[]{"「はい。」","「はい。」"},new[]{first,tail,"メニュー"},new[]{"「閉じていない、","次の段。"}};
  foreach(var parts in unchanged){var b=new EmbedSourceBatch();foreach(string s in parts)b.Add(s,now);string text=String.Concat(parts);
   if(b.ArtemisQuoteLine(text,now)!=b.LastLine(text,now))return false;}
  return batch.ArtemisQuoteLine("義大"+first+tail,now.AddSeconds(2))==batch.LastLine("義大"+first+tail,now.AddSeconds(2));
 }
 // E262 (user: EmbedKrkrZ showed 「あんたこそ誰よ」 four times): engines that draw one line several times (shadow, edge,
 // backlog layers) reach the host as one string holding N copies. A bracketed line repeated twice or more, or any line
 // repeated three or more times, is one line. Real repeats inside a line (はい。はい。) stay.
 // E267 (user: ATRI came up in Traditional Chinese): multilingual scripts hand the draw hook every language of a line
 // in one burst (JP, zh-TW, zh-CN). The newest line of such a burst is the last language, not the shown one: prefer the
 // newest line that has kana, and keep the old choice when none has.
 // E282 (user: 爱上火车 read Traditional Chinese as Japanese): KiriKiri ruby markup %l<word>;<reading>%l; keeps the Japanese
 // word in every language (「立即與前方最近的%lレイルロオド;鐵路人偶%l;…」), so kana inside markup says nothing.
 static readonly System.Text.RegularExpressions.Regex RubyMarkup=new System.Text.RegularExpressions.Regex("%l([^;%]*);([^%]*)%l;");
 static readonly System.Text.RegularExpressions.Regex ColorMarkup=new System.Text.RegularExpressions.Regex("#(?:[0-9a-fA-F]{6,8})?;");
 /* 2026-11-19 (live 素晴らしき日々, BGI: 「そこに覆い被さる……重く真っ青な空は、」 then 「\x05いつでも当たり前の姿を…」 in one
    message): a part that opens with a control mark (not a space or line break) goes on the page of the part before it, so
    the batch keeps both; only the newest of separate lines is the line shown. */
 static bool Continues(string s){return !String.IsNullOrEmpty(s)&&s[0]<' '&&!Char.IsWhiteSpace(s[0]);}
 static bool Kana(string s){s=RubyMarkup.Replace(s??"","");foreach(char ch in s)if(ch>='ぁ'&&ch<='ヿ'&&ch!='・'&&ch!='ー')return true;return false;}
 // One copy of a line however it was drawn: ruby markup to its word, colour codes and line breaks dropped.
 static string Plain(string s){s=RubyMarkup.Replace(s??"","$1");s=ColorMarkup.Replace(s,"");var b=new System.Text.StringBuilder(s.Length);foreach(char ch in s)if(!Char.IsWhiteSpace(ch))b.Append(ch);return b.ToString();}
 static string Japanese(List<string> oldestFirst,string fallback){for(int i=oldestFirst.Count-1;i>=0;i--)if(Kana(oldestFirst[i]))return oldestFirst[i];return fallback;}
 public static string Unrepeat(string text){
  if(text==null)return text;string v=text.Trim();int n=v.Length;
  for(int u=1;u<=n/2;u++){if(n%u!=0)continue;int k=n/u;string unit=v.Substring(0,u);bool all=true;
   for(int i=1;i<k&&all;i++)all=String.CompareOrdinal(v,i*u,unit,0,u)==0;
   if(!all)continue;string t=unit.Trim();
   bool quoted=t.Length>=2&&"「『（“‘【《〈(".IndexOf(t[0])>=0&&"」』）”’】》〉)".IndexOf(t[t.Length-1])>=0;
   if(quoted||k>=3)return unit;return text;}
  return UnrepeatDrawn(text);
 }
 // E282 (user: 爱上火车 showed one line five times): the copies of a redrawn line differ in markup (one with ruby and a line
 // break, one plain), so they are compared without it. The first copy is kept as it was drawn (its ruby is the game's).
 static string UnrepeatDrawn(string text){
  string v=text.Trim();if(v.Length<4||v.Length>4000||v.IndexOf('%')<0&&v.IndexOf('\n')<0&&v.IndexOf('#')<0)return text;
  string plain=Plain(v);int n=plain.Length;if(n<2)return text;
  for(int u=1;u<=n/2;u++){if(n%u!=0)continue;int k=n/u;bool all=true;
   for(int i=1;i<k&&all;i++)all=String.CompareOrdinal(plain,i*u,plain,0,u)==0;
   if(!all)continue;string unit=plain.Substring(0,u);
   bool quoted="「『（“‘【《〈(".IndexOf(unit[0])>=0&&"」』）”’】》〉)".IndexOf(unit[unit.Length-1])>=0;
   if(!quoted&&k<3)return text;
   for(int e=u;e<=v.Length;e++)if(Plain(v.Substring(0,e))==unit){while(e<v.Length&&Char.IsWhiteSpace(v[e]))e++;return v.Substring(0,e).Trim();}
   return unit;}
  return text;
 }
 static bool DrawnTest(){
  string a="「%l砂撒き;砂撒き%l;を確認。……%l粘着力;粘着力%l;の増加は確認できず。\n脱線の危険があります」",b="「砂撒きを確認。……粘着力の増加は確認できず。脱線の危険があります」";
  if(Unrepeat(a+a+b+b+b+a)!=a)return false;
  var batch=new EmbedSourceBatch();var now=DateTime.UtcNow;
  string ja="「すぐに先方の%lレイルロオド;レイルロオド%l;へ連絡――っ！？」",sc="「立即与前方最近的%lレイルロオド;铁路人偶%l;连结！？」",tc="「立即與前方最近的%lレイルロオド;鐵路人偶%l;連結！？」";
  batch.Add(ja,now);batch.Add(sc,now);batch.Add(tc,now);
  if(batch.LastLine(ja+sc+tc,now)!=ja)return false;
  return Unrepeat("「はい。」「いいえ。」")=="「はい。」「いいえ。」";
 }
 static bool LangTest(){
  var batch=new EmbedSourceBatch();var now=DateTime.UtcNow;
  batch.Add("でも、ないよりはましだ。",now);batch.Add("不過總比沒有好。",now);batch.Add("不过总比没有好。",now);
  return batch.LastLine("でも、ないよりはましだ。不過總比沒有好。不过总比没有好。",now)=="でも、ないよりはましだ。";
 }
 static bool ContinueTest(){
  var batch=new EmbedSourceBatch();var now=DateTime.UtcNow;string a="　そこに覆い被さる……重く真っ青な空は、",b="\x05いつでも当たり前の姿を私達に見せてくれる。";
  batch.Add("　美しさとはほど遠い。",now);batch.Add(a,now);batch.Add(b,now);
  var two=new EmbedSourceBatch();two.Add("One.",now);two.Add("Two.",now);double age;var three=new EmbedSourceBatch();three.Add("一つ目。",now);three.Add(a,now);three.Add(b,now);var pp=three.Parts("一つ目。"+a.Trim()+b,now,out age);return batch.LastLine(a+b,now)==a.Trim()+b&&two.LastLine("One.Two.",now)=="Two."&&batch.Parts(a.Trim()+b,now,out age)==null&&pp!=null&&pp.Count==2&&pp[1]==a.Trim()+b;
 }
 static bool RepeatTest(){
  var batch=new EmbedSourceBatch();var now=DateTime.UtcNow;
  batch.Add("「うーい」",now);batch.Add("「うーい」",now);batch.Add("「あ、ナツく……」",now);
  return batch.LastLine("「うーい」「うーい」「あ、ナツく……」「あ、ナツく……」「あ、ナツく……」",now)=="「あ、ナツく……」";
 }
 public static bool SelfTest(){
  var batch=new EmbedSourceBatch();var now=DateTime.UtcNow;
  batch.Add("One.",now);batch.Add("Two.",now);batch.Add("Three.",now);
  return batch.LastLine("One.Two.",now)=="Two."
   &&batch.LastLine("One.\r\nTwo.\r\n",now)=="Two."
   &&batch.LastLine("One.Two.Three.",now)=="Three."
   &&batch.LastLine("A real line. Two.",now)=="A real line. Two."
   &&batch.LastLine("One.Two.",now.AddSeconds(2))=="One.Two."
   &&batch.LastLine("Old line.One.Two.Three.",now)=="Three."
   &&ContinueTest()&&RepeatTest()&&LangTest()&&DrawnTest()&&Unrepeat("「あんたこそ誰よ」「あんたこそ誰よ」「あんたこそ誰よ」「あんたこそ誰よ」")=="「あんたこそ誰よ」"&&Unrepeat("はい。はい。")=="はい。はい。";
 }
}
