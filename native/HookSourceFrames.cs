// SPDX-License-Identifier: GPL-3.0-or-later
using System;using System.Collections.Generic;
using System.Drawing;

// The caller serializes frames, window observations and heartbeat under Gate.
// Keep a possible cross-page repaint until a separate callback supplies the
// actual new page. Never infer the page by splitting dialogue at punctuation.
internal sealed class GdiRedrawFrames {
 const long MoveWindowMs = 10000, ConfirmationMs = 1500;
 Point? origin;
 string previous, pending;
 Action<string> sendPending;
 long moveUntil, confirmUntil;

 static int RunEnd(string text, string page, int at) {
  if (String.IsNullOrEmpty(page)) return at;
  while (at + page.Length <= text.Length && String.CompareOrdinal(text, at, page, 0, page.Length) == 0)
   at += page.Length;
  return at;
 }

 public bool RepeatsPreviousPage(string text) {
  return text.Length > 0 && RunEnd(text, previous, 0) == text.Length;
 }

 public void Flush() {
  if (pending != null) FinishPending(false);
 }

 public void FlushExpired(long now) {
  if (now >= confirmUntil) Flush();
 }

 void FinishPending(bool confirmed) {
  if (!confirmed) {
   previous = pending;
   sendPending(pending);
  }
  pending = null;
  sendPending = null;
 }

 // A whole number of copies of each independently observed frame must exhaust
 // the packet. Try each boundary in case the new page itself starts with the old.
 static bool Reconstructs(string packet, string before, string after) {
  if (after.Length == 0 || before == after) return false;
  for (int at = 0; at + before.Length < packet.Length &&
       String.CompareOrdinal(packet, at, before, 0, before.Length) == 0;) {
   at += before.Length;
   int rest = packet.Length - at;
   if (at < 2 * before.Length || rest < 2 * after.Length || rest % after.Length != 0) continue;
   if (RunEnd(packet, after, at) == packet.Length) return true;
  }
  return false;
 }

 public void Frame(Point? position, long now, string text, Action<string> send) {
  FlushExpired(now);
  if (pending != null)
   FinishPending(position.HasValue && position == origin && Reconstructs(pending, previous, text));
  if (!position.HasValue) moveUntil = 0;
  else if (origin.HasValue && origin != position) moveUntil = now + MoveWindowMs;
  origin = position;

  if (now < moveUntil && !String.IsNullOrEmpty(previous)) {
   int end = RunEnd(text, previous, 0);
   // A frame made entirely of the previous line may be an intentional new
   // page ("はい。" followed by "はい。はい。"). Always deliver it as written.
   if (end >= 2 * previous.Length && end < text.Length) {
    pending = text;
    sendPending = send;
    confirmUntil = now + ConfirmationMs;
    moveUntil = 0;
    return;
   }
  }
  if (text != previous) moveUntil = 0;
  previous = text;
  send(text);
 }
}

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

// Artemis IET's print commands for one page arrive as several draw calls: one per printed row, and inside a row a
// glossary word or a run of Latin letters is a piece of its own. A piece is part of a page only where that page can be
// cut: a one-character dialog button (「是」) that merely starts some page is the game's UI, not the page.
public sealed class ArtemisIetPages{
 public sealed class Index{public string[] lines{get;set;} public string roles{get;set;} public string[] who{get;set;} public Dictionary<string,string[]> glossary{get;set;}}
 readonly HashSet<string> pages=new HashSet<string>(StringComparer.Ordinal);
 // Page prefixes ending a row (whole pages included); prefixes ending inside a row, before or after a glossary word or Latin
 // run, with the pages the script shows just before them; the prefixes a longer page goes on from.
 readonly HashSet<string> rows=new HashSet<string>(StringComparer.Ordinal),continued=new HashSet<string>(StringComparer.Ordinal);
 readonly Dictionary<string,HashSet<string>> inRow=new Dictionary<string,HashSet<string>>(StringComparer.Ordinal);
 readonly HashSet<string> speakers=new HashSet<string>(StringComparer.Ordinal);
 // Option label -> the pages its choice follows, and the labels drawn with it. 「…………」 is an option and also thousands of pages:
 // it is a button right after its question, or next to another label of its choice (a panel, or a save slot's summary).
 readonly Dictionary<string,HashSet<string>> buttonsAfter=new Dictionary<string,HashSet<string>>(StringComparer.Ordinal),mates=new Dictionary<string,HashSet<string>>(StringComparer.Ordinal);
 string prefix="",lastPage="",lastPiece="";
 // 2026-12-26 (Ricordo, the question before a save is loaded): the game's save screens print the save's title, its date, then the
 // saved page itself, a page like any other to Starts(). Hidden, it left the box empty, and its line lay over 「是」 so the click
 // looked a word up. The date starts such a summary; what is drawn with it, up to a pause no reader is faster than, is the game's UI.
 const long SummaryGapMs=400;
 static readonly System.Text.RegularExpressions.Regex SaveDate=new System.Text.RegularExpressions.Regex(@"^\d{4}/\d{1,2}/\d{1,2}\s+\d{1,2}:\d{2}(:\d{2})?$");
 long summaryUntil=-1;
 bool Summary(string text,long now){
  bool summary=now<summaryUntil||SaveDate.IsMatch(text);
  if(summary)summaryUntil=now+SummaryGapMs;
  return summary;
 }
 public ArtemisIetPages(Index index,string[] original){
  string before="";
  for(int i=0;i<index.lines.Length;i++){
   string[] words;if(index.glossary==null||!index.glossary.TryGetValue(i.ToString(),out words))words=new string[0];
   if(index.roles[i]=='b'&&!String.IsNullOrWhiteSpace(original[i]))before=AddPage(index.lines[i],words,before);
   if(index.roles[i]=='c'){
    int q=i-1;while(q>=0&&index.roles[q]=='c')q--;
    Add(buttonsAfter,Flat(index.lines[i]),q>=0?Flat(index.lines[q]):"");
    for(int m=q+1;m<index.lines.Length&&index.roles[m]=='c';m++)Add(mates,Flat(index.lines[i]),Flat(index.lines[m]));
   }
   if(index.who!=null&&index.who[i]!="")speakers.Add(index.who[i]);
  }
 }
 static string Flat(string line){return line.Replace("\n","").Replace("\r","");}
 static bool Latin(char c){return c<='ɏ';}
 static void Add(Dictionary<string,HashSet<string>> table,string key,string value){HashSet<string> set;if(!table.TryGetValue(key,out set))table[key]=set=new HashSet<string>(StringComparer.Ordinal);set.Add(value);}
 string AddPage(string line,string[] words,string before){
  var text=new System.Text.StringBuilder();var ends=new SortedSet<int>();var inside=new SortedSet<int>();
  foreach(char c in line){if(c=='\r')continue;if(c=='\n'){ends.Add(text.Length);continue;}if(text.Length>0&&Latin(c)!=Latin(text[text.Length-1]))inside.Add(text.Length);text.Append(c);}
  string page=text.ToString();ends.Add(page.Length);
  foreach(string w in words)if(!String.IsNullOrEmpty(w))for(int at=page.IndexOf(w,StringComparison.Ordinal);at>=0;at=page.IndexOf(w,at+1,StringComparison.Ordinal)){inside.Add(at);inside.Add(at+w.Length);}
  pages.Add(page);
  foreach(int s in ends)if(s>0){string cut=page.Substring(0,s);rows.Add(cut);if(s<page.Length)continued.Add(cut);}
  foreach(int s in inside)if(s>0&&!ends.Contains(s)){string cut=page.Substring(0,s);Add(inRow,cut,before);continued.Add(cut);}
  return page;
 }
 bool Cut(string value){return rows.Contains(value)||inRow.ContainsKey(value);}
 // A page starts with a whole row anywhere; with a piece cut inside its first row only right after the page the script shows before it.
 bool Starts(string text){HashSet<string> before;return rows.Contains(text)||inRow.TryGetValue(text,out before)&&before.Contains(lastPage);}
 bool Button(string text){HashSet<string> after,with;return buttonsAfter.TryGetValue(text,out after)&&(!pages.Contains(text)||after.Contains(lastPage)||mates.TryGetValue(text,out with)&&with.Contains(lastPiece));}
 public static bool SelfTest(){
  var index=new Index{lines=new[]{"話がある。\n駅（Station）で待つ。","次の頁だ。","その【教国】の話だ。","是教国の話か。","駅へ行く？","駅へ行く","……","……"},
   roles="bbbbbccb",who=new[]{"語り手","","","","","","",""},glossary=new Dictionary<string,string[]>{{"2",new[]{"教国"}},{"3",new[]{"教国"}}}};
  var pages=new ArtemisIetPages(index,index.lines);
  return !pages.BodyPiece("語り手")&&pages.BodyPiece("話がある。")&&pages.BodyPiece("駅（")&&pages.BodyPiece("Station")&&
   pages.BodyPiece("）で待つ。")&&!pages.BodyPiece("是")&&!pages.BodyPiece("否")&&pages.BodyPiece("次の頁だ。")&&
   pages.BodyPiece("その【")&&pages.BodyPiece("教国")&&pages.BodyPiece("】の話だ。")&&pages.BodyPiece("是")&&pages.BodyPiece("教国")&&pages.BodyPiece("の話か。")&&
   pages.BodyPiece("駅へ行く？")&&!pages.BodyPiece("駅へ行く")&&!pages.BodyPiece("……")&&!pages.BodyPiece("……")&&
   !pages.BodyPiece("語り手")&&pages.BodyPiece("次の頁だ。")&&pages.BodyPiece("……")&&
   !pages.BodyPiece("『選択肢』")&&!pages.BodyPiece("駅へ行く")&&!pages.BodyPiece("……")&&
   !pages.BodyPiece("2026/12/26 14:58:02",5000)&&!pages.BodyPiece("次の頁だ。",5010)&&!pages.BodyPiece("次の頁だ。",5300)&&
   pages.BodyPiece("次の頁だ。",6000);
 }
 public bool BodyPiece(string text){return BodyPiece(text,0);}
 public bool BodyPiece(string text,long now){
  if(Summary(text,now)){prefix="";return false;}
  bool body=Piece(text);lastPiece=text;return body;
 }
 bool Piece(string text){
  if(text.Length==0){prefix="";return false;}
  string next=prefix+text;
  if(prefix.Length==0||!Cut(next)){
   if(speakers.Contains(text)||Button(text)||!Starts(text)){prefix="";return false;}
   next=text;
  }
  if(pages.Contains(next))lastPage=next;
  prefix=continued.Contains(next)?next:"";
  return true;
 }
}

// LunaHost may flush multiple successive embed callbacks as one unmarked string.
// Only collapse a batch that exactly reconstructs from individual callbacks.
public sealed class EmbedSourceBatch{
 readonly List<string> Lines=new List<string>();readonly List<DateTime> Times=new List<DateTime>();
 DateTime LastAt;
 public void Clear(){Lines.Clear();Times.Clear();PageLines.Clear();PageTimes.Clear();Calls.Clear();Pieces.Clear();Whole.Clear();}
 /* every callback, lines and glyph pieces alike, for PartsOf (the joined line's write-back verdict) */
 readonly List<string> Calls=new List<string>();readonly HashSet<string> Pieces=new HashSet<string>();DateTime CallsAt;
 /* 2026-12-31 (CLANNAD PSP, its L button goes back over several sentences at one press): LunaHost gave the sentences passed on the way as one line, and
    the hook answers a string it asked about before from its own cache, so the callbacks of that moment name only the new ones (or none). Every call of an
    emulated machine's text function is one whole string: an output made of nothing but strings it gave before is those calls, and the box shows the last. An
    output that was itself one string (a line that grew) is left as it is. */
 readonly HashSet<string> Whole=new HashSet<string>();
 public void Known(string text){string s=(text??"").Trim();if(s.Length==0||s.Length>4000)return;if(Whole.Count>=4096)Whole.Clear();Whole.Add(s);}
 public string LastWhole(string output){
  string value=(output??"").Trim();if(value.Length<2||Whole.Contains(value))return output;
  // which strings can end at each place, tried from the longest; a place nothing leads to is not tried twice
  var longest=0;foreach(string s in Whole)if(s.Length>longest)longest=s.Length;
  var dead=new HashSet<int>();string last=null;
  Func<int,int,bool> back=null;back=(at,depth)=>{
   while(at>0&&Char.IsWhiteSpace(value[at-1]))at--;if(at==0)return depth>=2;if(depth>=64||dead.Contains(at))return false;
   for(int n=Math.Min(at,longest);n>0;n--){string part=value.Substring(at-n,n);if(part.Length!=part.Trim().Length||!Whole.Contains(part))continue;if(back(at-n,depth+1)){if(depth==0)last=part;return true;}}
   dead.Add(at);return false;};
  return back(value.Length,0)?last:output;
 }
 void Call(string text,DateTime now){if((now-CallsAt).TotalMilliseconds>1500){Calls.Clear();Pieces.Clear();}CallsAt=now;Calls.Add(text.Trim());if(Calls.Count>256)Calls.RemoveAt(0);}
 /* 2026-12-15 (QQ, ハミダシクリエイティブ（常轨脱离Creative）with the original hidden: only 「い」 and its translation 「是的」
    were drawn). A glyph-piece stream (source.embedGlyphPieces) asks once per glyph and LunaHost then flushes the whole line
    made of those pieces. Recorded as lines, the pieces made LastLine cut the flush down to its newest glyph; a piece is only
    one callback of the line, so it counts for PartsOf and nothing else. A glyph repeated within the line is answered from the
    hook's own cache (texthook MeguLitEmbedArm, 500 ms) without asking again: 30 asks, 37 characters flushed. */
 public void AddPiece(string text,DateTime now){if(String.IsNullOrWhiteSpace(text)||text.Length>4000)return;Call(text,now);Pieces.Add(text.Trim());}
 string CachedPiece(string value,int at){string best=null;foreach(string p in Pieces)if(p.Length<=at&&(best==null||p.Length>best.Length)&&String.CompareOrdinal(value,at-p.Length,p,0,p.Length)==0)best=p;return best;}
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
  Call(text,now);
 }
 /* 2026-12-06 (#1929 review, a line written back in several callbacks): the recent callbacks whose texts, in order and with only
    whitespace between them, make up the line LastLine / ArtemisQuoteLine gave, newest last; null when the line is not made of them.
    A glyph piece the hook answered from its cache is the recent piece with the same text (AddPiece). */
 public List<string> PartsOf(string line,DateTime now){string value=(line??"").Trim();if(value.Length==0||Calls.Count==0||(now-CallsAt).TotalMilliseconds>1500)return null;
  for(int end=Calls.Count-1;end>=0;end--){int at=value.Length,i=end;var parts=new List<string>();
   while(at>0){string part=i>=0?Calls[i]:null;
    if(part!=null&&part.Length>0&&part.Length<=at&&String.CompareOrdinal(value,at-part.Length,part,0,part.Length)==0)i--;
    else if((part=CachedPiece(value,at))==null)break;
    parts.Insert(0,part);at-=part.Length;while(at>0&&Char.IsWhiteSpace(value[at-1]))at--;}
   if(at==0&&parts.Count>0)return parts;}
  return null;}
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
 // Only the end of an already open quote. Earlier clicks prove the opening mark,
 // but only new callbacks are passed on; SentencePieces owns earlier text.
 static readonly char[] QuoteMarks={'「','『','」','』'};
 public bool ClosesQuotedTail(string output,DateTime now,ref string final){
  if(String.IsNullOrEmpty(output))return false;
  char end=output[output.Length-1];
  if((end!='」'&&end!='』')||output.IndexOfAny(QuoteMarks)!=output.Length-1)return false;
  var tail=Recent(now);
  if(tail.Count<2||String.Concat(tail)!=output||new HashSet<string>(tail).Count!=tail.Count)return false;
  int first=PageLines.Count-tail.Count;
  for(int i=first-1;i>=0&&(now-PageTimes[i]).TotalSeconds<=15;i--){
   string piece=PageLines[i];int mark=piece.LastIndexOfAny(QuoteMarks);
   if(mark>=0){
    if(mark!=0||piece[0]!=(end=='」'?'「':'『'))return false;
    // A flush can begin by resending the last click(s). The callbacks in tail
    // are distinct, so only one prefix can equal the preceding exact suffix.
    int overlap=tail.IndexOf(PageLines[first-1])+1;
    if(overlap>0&&first-overlap>i){
     for(int k=0;k<overlap;k++)if(PageLines[first-overlap+k]!=tail[k]){overlap=0;break;}
     tail.RemoveRange(0,overlap);
    }
    final=String.Concat(tail);
    return true;
   }
   if(piece.EndsWith("。")||piece.EndsWith("！")||piece.EndsWith("？"))return false;
  }
  return false;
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
 /* 2026-12-25 (うたわれるもの: the line 「‥‥‥‥‥‥‥‥」 was read as eight copies of 「‥」 and shown as one mark): a run of pauses, dashes
    or exclamation marks is how the line is written; marks alone are never copies of a line. */
 internal static bool OnlyMarks(string s){bool any=false;foreach(char ch in s??""){if(Char.IsWhiteSpace(ch))continue;if("…‥・.．。、，―—─－-ーｰ～〜！？!?♪♡♥☆★".IndexOf(ch)<0)return false;any=true;}return any;}
 public static string Unrepeat(string text){
  if(text==null||OnlyMarks(text))return text;string v=text.Trim();int n=v.Length;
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
 static bool WholeTest(){
  var batch=new EmbedSourceBatch();string a="辺りに同校の生徒の姿はない。",b="計算しながら、歩く。",c="朋也（すると、一年でどれぐらい、\n　　　ことになるんだ…）";
  if(batch.LastWhole(a+b)!=a+b)return false;batch.Known(a);batch.Known(b);batch.Known(c);
  if(batch.LastWhole(a+b+c)!=c||batch.LastWhole(c+a)!=a||batch.LastWhole(a)!=a||batch.LastWhole(a+"知らない行。"+b)!=a+"知らない行。"+b)return false;
  batch.Known(b+a);return batch.LastWhole(b+a)==b+a;
 }
 public static bool SelfTest(){
  if(!WholeTest())return false;
  var batch=new EmbedSourceBatch();var now=DateTime.UtcNow;
  batch.Add("One.",now);batch.Add("Two.",now);batch.Add("Three.",now);
  return batch.LastLine("One.Two.",now)=="Two."
   &&batch.LastLine("One.\r\nTwo.\r\n",now)=="Two."
   &&batch.LastLine("One.Two.Three.",now)=="Three."
   &&batch.LastLine("A real line. Two.",now)=="A real line. Two."
   &&batch.LastLine("One.Two.",now.AddSeconds(2))=="One.Two."
   &&batch.LastLine("Old line.One.Two.Three.",now)=="Three."
   &&ContinueTest()&&RepeatTest()&&LangTest()&&DrawnTest()&&Unrepeat("「あんたこそ誰よ」「あんたこそ誰よ」「あんたこそ誰よ」「あんたこそ誰よ」")=="「あんたこそ誰よ」"&&Unrepeat("はい。はい。")=="はい。はい。"
   &&Unrepeat("　‥‥‥‥‥‥‥‥")=="　‥‥‥‥‥‥‥‥"&&Unrepeat("――――――")=="――――――"&&Unrepeat("！？！？！？")=="！？！？！？"&&Unrepeat("‥‥\n‥‥\n‥‥")=="‥‥\n‥‥\n‥‥"&&Unrepeat("「‥‥」「‥‥」")=="「‥‥」";
 }
}
