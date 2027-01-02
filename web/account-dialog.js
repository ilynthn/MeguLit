// SPDX-License-Identifier: GPL-3.0-or-later
/* 登录 / 注册：全应用只有这一个弹窗（顶栏、个人主页、设置、社区、排行榜都打开它）。两步走完：先填好，再输邮箱里的验证码。
   注册、验证码登录、忘记密码共用「输验证码」这一步。服务端没有「这个邮箱注册过没有」的接口，界面也不去猜：
   验证码对了之后再按账号的真实情况接着走（老账号直接登录，新账号补上昵称和密码）。
   验证码只能用一次，对了账号就已经建好。之后设密码、起昵称哪一步没成，就停在哪一步（views.more 只列没做完的），不回头重来。
   密码只在 form 里，设好或关窗就清掉。 */
import {accountErrorText} from './account-ui.js';
import {showSharingNotice} from './sharing-notice.js';
import {leaderboardWords} from './leaderboard-view.js';
import {unfoldNextSteps,nextStepsKnown} from './account-next.js';
const T={
 zh:{login:'登录',signup:'注册',close:'关闭',email:'邮箱',emailPh:'you@example.com',id:'邮箱或登录 ID',password:'密码',passwordPh:'至少 8 位',newPassword:'新密码',nickname:'昵称',nicknamePh:'2–16 个字，以后随时能改',show:'显示',hide:'隐藏',
  forgot:'忘记密码？',byCode:'用验证码登录',byPassword:'用密码登录',send:'发送验证码',
  codeTitle:'去邮箱找 6 位数字',sentTo:'发到了',otherEmail:'换个邮箱',resend:'重新发送',resendIn:'{n} 秒后可以重发',spam:'没收到的话，翻翻垃圾邮件',
  pub:'昵称、头像、等级、读过的游戏和阅读量会公开，在个人主页随时能关。邮箱只有你自己看得到',
  wrong:'账号或密码不对。还没注册过？',goSignup:'去注册',moreTitle:'账号建好了',moreBoth:'再起个昵称，设个密码',moreNick:'再起个昵称',morePassword:'再设个密码',forgotTitle:'已经登录，再换个密码',taken:'「{name}」有人用了，换一个吧',proof:'隔得有点久，要再确认一次邮箱。新验证码发到了 {email}',code:'验证码',again:'接着做',online:'已经登录，就差最后一步。网络刚断了一下',finish:'完成',
  asSignup:['登录','注册'],reason:{post:'登录后接着发帖',mine:'登录后看你发过的帖子',reply:'登录后接着回复',board:'登录后参加排行榜'},
  done:'注册好了，{name}',back:'欢迎回来',existed:'这个邮箱注册过，已经帮你登录了，昵称和密码还是原来的',existedSet:'这个邮箱注册过，已经帮你登录了，密码设成了刚才填的',left:'账号已经建好。没填完的在个人主页接着填',needNick:'昵称要 2–16 个字'},
 ja:{login:'ログイン',signup:'新規登録',close:'閉じる',email:'メールアドレス',emailPh:'you@example.com',id:'メールアドレスまたはログイン ID',password:'パスワード',passwordPh:'8 文字以上',newPassword:'新しいパスワード',nickname:'ニックネーム',nicknamePh:'2〜16 文字。あとで変えられます',show:'表示',hide:'隠す',
  forgot:'パスワードを忘れた？',byCode:'確認コードでログイン',byPassword:'パスワードでログイン',send:'確認コードを送る',
  codeTitle:'メールに届いた 6 桁の数字',sentTo:'送信先',otherEmail:'アドレスを変える',resend:'もう一度送る',resendIn:'{n} 秒後に再送信できます',spam:'届かないときは迷惑メールも見てみてください',
  pub:'ニックネーム・アイコン・レベル・読んだゲームと読書量は公開されます。プロフィールでいつでもオフにできます。メールアドレスは自分にしか見えません',
  wrong:'アカウントかパスワードが違います。登録がまだなら',goSignup:'新規登録へ',moreTitle:'アカウントができました',moreBoth:'あとはニックネームとパスワードだけ',moreNick:'あとはニックネームだけ',morePassword:'あとはパスワードだけ',forgotTitle:'ログインしました。パスワードを決めましょう',taken:'「{name}」はもう使われています。別の名前にしてください',proof:'時間が空いたので、もう一度メールを確認します。新しいコードを {email} に送りました',code:'確認コード',again:'続ける',online:'ログインできました。あと一歩のところで通信が切れました',finish:'完了',
  asSignup:['ログイン','登録'],reason:{post:'ログインすると、このまま投稿できます',mine:'ログインすると、自分の投稿が見られます',reply:'ログインすると、このまま返信できます',board:'ログインすると、ランキングに参加できます'},
  done:'登録できました、{name}さん',back:'おかえりなさい',existed:'このアドレスは登録済みだったので、そのままログインしました。ニックネームとパスワードは前のままです',existedSet:'このアドレスは登録済みだったので、そのままログインしました。パスワードは今入力したものになりました',left:'アカウントはできています。残りはプロフィールで続けられます',needNick:'ニックネームは 2〜16 文字です'},
 en:{login:'Sign in',signup:'Sign up',close:'Close',email:'Email',emailPh:'you@example.com',id:'Email or sign-in ID',password:'Password',passwordPh:'At least 8 characters',newPassword:'New password',nickname:'Nickname',nicknamePh:'2–16 characters, change it any time',show:'Show',hide:'Hide',
  forgot:'Forgot it?',byCode:'Use an email code',byPassword:'Use my password',send:'Send the code',
  codeTitle:'Find the 6 digits in your inbox',sentTo:'Sent to',otherEmail:'Change email',resend:'Send again',resendIn:'Send again in {n}s',spam:'Nothing yet? Check your spam folder',
  pub:'Your nickname, picture, level, the games you read and how much you read are public. Turn any of it off in Profile. Only you can see your email',
  wrong:'Wrong account or password. New here?',goSignup:'Sign up',moreTitle:'Your account is ready',moreBoth:'Just a nickname and a password left',moreNick:'Just a nickname left',morePassword:'Just a password left',forgotTitle:'You’re in. Pick a new password',taken:'“{name}” is taken. Try another one',proof:'It’s been a while, so we need to check your email again. A new code went to {email}',code:'Code',again:'Carry on',online:'You’re signed in, one step to go. The connection dropped for a moment',finish:'Done',
  asSignup:['Sign in','Sign up'],reason:{post:'Sign in to go on with your post',mine:'Sign in to see your posts',reply:'Sign in to go on with your reply',board:'Sign in to join the leaderboard'},
  done:'You’re in, {name}',back:'Welcome back',existed:'This email already had an account, so we signed you in. Your nickname and password are unchanged',existedSet:'This email already had an account, so we signed you in with the password you just typed',left:'Your account is ready. Finish the rest in Profile',needNick:'Nicknames need 2–16 characters'}
};
const X='<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M3.5 3.5l9 9M12.5 3.5l-9 9"/></svg>';
const remembered=()=>{try{return localStorage.getItem('megulit.loginId')||'';}catch{return '';}};
const remember=id=>{try{localStorage.setItem('megulit.loginId',id);}catch{}};
const CODE_GAP=60,NEW_ACCOUNT_MS=10*60000,NEWCOMER_MS=7*86400000;

/* tab: 'login' | 'signup'；省略时，这台电脑登录过就先给「登录」，没有就给「注册」。reason：从哪件事进来的（T.reason 的键）。
   kinds：设置页里选的同步内容，登录时一起存。onDone({created,left}) 在弹窗关掉之后运行；left：已经登录，但没填完就关了窗，
   这时只该刷新页面，不该接着办原来那件事。 */
export function openAccountDialog({api,locale,esc,toast,tab='',reason='',kinds=()=>null,onDone=()=>{}}){
 const t=T[locale]||T.zh,form={email:remembered().includes('@')?remembered():'',id:remembered(),password:'',nickname:''};
 /* signed：验证码已经用掉、人已经登录；need：账号建好后还没做完的；proof：设密码要再输一次邮箱验证码 */
 let timer=0,view='',flow='login',busy=false,signed=false,created=false,finished=false,need={password:false,nickname:false},proof=false;
 const d=document.createElement('dialog');d.className='mg-account-dialog';d.setAttribute('aria-label',t.login+' / '+t.signup);
 document.body.append(d);
 d.addEventListener('close',()=>{clearInterval(timer);form.password='';d.remove();if(signed&&!finished){unfoldNextSteps();toast(t.left);changed();onDone({created,left:true});}},{once:true});
 const changed=()=>dispatchEvent(new Event('megulit-profile-changed'));
 const $=q=>d.querySelector(q),fill=(s,v)=>s.replace(/\{(\w+)\}/g,(_,k)=>String(v[k]??''));
 const field=(name,label,attrs,extra='')=>`<div class="ac-field"><label for="ac-${name}">${label}</label>${extra}<div class="ac-input"><input id="ac-${name}" data-ac="${name}" spellcheck="false" ${attrs}>${/type="password"/.test(attrs)?`<button type="button" class="ac-eye" data-ac-eye>${t.show}</button>`:''}</div></div>`;
 const close=`<button type="button" class="ac-close" data-ac-close aria-label="${t.close}">${X}</button>`;
 const head=()=>`<header class="ac-head"><div class="ac-tabs" role="tablist">${['login','signup'].map(k=>`<button type="button" role="tab" data-ac-tab="${k}" aria-selected="${(flow==='signup')===(k==='signup')}">${t[k]}</button>`).join('')}</div>${close}</header>`;
 const plainHead=title=>`<header class="ac-head"><h2>${title}</h2>${close}</header>`;
 const why=()=>{const line=t.reason[reason];return line?`<p class="ac-why">${flow==='signup'?line.replace(...t.asSignup):line}</p>`:'';};
 const error='<p class="ac-error" data-ac-error role="alert" hidden></p>';
 const mail=()=>field('email',t.email,`type="email" autocomplete="email" maxlength="254" placeholder="${t.emailPh}" value="${esc(form.email)}"`);
 const fresh=label=>field('password',label,`type="password" autocomplete="new-password" maxlength="128" placeholder="${t.passwordPh}" value="${esc(form.password)}"`);
 const nick=()=>field('nickname',t.nickname,`autocomplete="nickname" maxlength="16" placeholder="${t.nicknamePh}" value="${esc(form.nickname)}"`);
 const foot=(go,label)=>`<p class="ac-foot"><button type="button" class="ac-link" data-ac-go="${go}">${label}</button></p>`;
 const go=label=>`${error}<button type="submit" class="primary ac-go">${label}</button></form>`;
 const views={
  login:()=>head()+why()+`<form>${field('id',t.id,`autocomplete="username" maxlength="254" placeholder="${t.emailPh}" value="${esc(form.id)}"`)}${field('password',t.password,'type="password" autocomplete="current-password" maxlength="128"',`<button type="button" class="ac-link ac-forgot" data-ac-go="forgot">${t.forgot}</button>`)}${go(t.login)}${foot('bycode',t.byCode)}`,
  bycode:()=>head()+why()+`<form>${mail()}${go(t.send)}${foot('login',t.byPassword)}`,
  forgot:()=>head()+`<form>${mail()}${fresh(t.newPassword)}${go(t.send)}${foot('login',t.byPassword)}`,
  signup:()=>head()+why()+`<form>${mail()}${nick()}${fresh(t.password)}<p class="ac-public">${t.pub}</p>${go(t.send)}`,
  code:()=>plainHead(t.codeTitle)+`<p class="ac-why">${t.sentTo} <b>${esc(form.email)}</b><button type="button" class="ac-link" data-ac-go="${flow}">${t.otherEmail}</button></p><form><input class="ac-code" data-ac="code" inputmode="numeric" autocomplete="one-time-code" maxlength="6" aria-label="${t.codeTitle}">${go(flow==='signup'?t.signup:t.login)}<p class="ac-foot"><span>${t.spam}</span><button type="button" class="ac-link" data-ac-resend>${t.resend}</button></p>`,
  /* 人已经登录，只是还没问到账号的情况（断网） */
  online:()=>plainHead(t.back)+`<p class="ac-why">${t.online}</p><form>${go(t.again)}`,
  more:()=>plainHead(created?t.moreTitle:t.forgotTitle)+(created?`<p class="ac-why">${need.nickname&&need.password?t.moreBoth:need.nickname?t.moreNick:t.morePassword}</p>`:'')+`<form>${need.nickname?nick():''}${need.password?fresh(t.password):''}${need.password&&proof?field('code',t.code,'inputmode="numeric" autocomplete="one-time-code" maxlength="6"'):''}${need.nickname?`<p class="ac-public">${t.pub}</p>`:''}${go(t.finish)}`
 };
 const say=(text,html='')=>{const e=$('[data-ac-error]');if(!e)return;e.textContent=text;if(html)e.insertAdjacentHTML('beforeend',html);e.hidden=!text;};
 const keep=()=>d.querySelectorAll('[data-ac]').forEach(i=>{if(i.dataset.ac in form)form[i.dataset.ac]=i.dataset.ac==='password'?i.value:i.value.trim();});
 const show=next=>{
  keep();if(next==='login'&&!form.id)form.id=form.email;if(next!=='login'&&!form.email&&form.id.includes('@'))form.email=form.id;
  if(next==='forgot'&&view!=='code')form.password='';
  if(['login','bycode','forgot','signup'].includes(next))flow=next;view=next;d.dataset.view=next;d.innerHTML=views[next]();
  d.querySelectorAll('[data-ac-tab]').forEach(b=>b.onclick=()=>show(b.dataset.acTab));
  d.querySelectorAll('[data-ac-go]').forEach(b=>b.onclick=()=>show(b.dataset.acGo));
  d.querySelectorAll('[data-ac-eye]').forEach(b=>b.onclick=()=>{const i=b.previousElementSibling,on=i.type==='password';i.type=on?'text':'password';b.textContent=on?t.hide:t.show;});
  $('[data-ac-close]').onclick=()=>d.close();
  $('form').onsubmit=e=>{e.preventDefault();submit();};
  const code=$('[data-ac=code]');if(code)code.oninput=()=>{code.value=code.value.replace(/\D/g,'').slice(0,6);if(view==='code'&&code.value.length===6)submit();};
  const again=$('[data-ac-resend]');if(again){again.onclick=()=>send();countdown(CODE_GAP);}
  const inputs=[...d.querySelectorAll('[data-ac]')];(inputs.find(i=>!i.value)||inputs[0]||$('.ac-go')).focus();
 };
 const countdown=seconds=>{clearInterval(timer);let left=seconds;const tick=()=>{const b=$('[data-ac-resend]');if(!b){clearInterval(timer);return;}b.disabled=left>0;b.textContent=left>0?fill(t.resendIn,{n:left}):t.resend;if(left--<=0)clearInterval(timer);};tick();timer=setInterval(tick,1000);};
 const lock=on=>{busy=on;d.querySelectorAll('form button,form input,[data-ac-tab],[data-ac-go]').forEach(el=>el.disabled=on);};
 const codeOf=e=>String(e?.code||e?.message||e||'');
 const run=async job=>{if(busy)return;say('');lock(true);try{await job();}catch(e){lock(false);
  if(view==='login'&&/WRONG_PASSWORD/.test(codeOf(e))){say(t.wrong+' ',`<button type="button" class="ac-link" data-ac-wrong>${t.goSignup}</button>`);$('[data-ac-wrong]').onclick=()=>show('signup');}
  else say(accountErrorText(locale,e));}finally{busy=false;}};
 const send=()=>run(async()=>{const r=await api('account_code',{email:form.email});if(r?.email)form.email=r.email;lock(false);if(view!=='code')show('code');else countdown(CODE_GAP);});
 /* 停在没做完的那一步，说清楚为什么；已经做完的不再出现 */
 const stay=(text,focus)=>{lock(false);show('more');say(text);$(`[data-ac=${focus}]`)?.focus();};
 const nameError=(e,name)=>{const code=(codeOf(e).match(/(NAME_[A-Z_]+)/)||[])[1];return ['NAME_TAKEN','NAME_IN_USE'].includes(code)?fill(t.taken,{name}):leaderboardWords(locale)[code]||accountErrorText(locale,e);};
 /* 账号已经建好（或已经登录），把还没做完的一件件做掉 */
 const setup=async()=>{
  if(need.password){
   if(!form.password){stay('','password');return;}
   try{await api('account_password',{password:form.password,...(proof?{code:$('[data-ac=code]')?.value||''}:{})});need.password=false;proof=false;form.password='';}
   catch(e){
    /* 验证码登录满十分钟后，服务端要再确认一次邮箱才许设密码 */
    if(!proof&&/CODE_REQUIRED|WRONG_PASSWORD/.test(codeOf(e))){let sent;try{sent=await api('account_password_code',{});}catch(error){stay(accountErrorText(locale,error),'password');return;}proof=true;stay(fill(t.proof,{email:sent?.email||form.email}),'code');return;}
    stay(accountErrorText(locale,e),proof?'code':'password');return;}
  }
  if(need.nickname){
   if(!form.nickname){stay('','nickname');return;}
   let name;try{name=(await api('profile_name_save',{name:form.nickname,joinBoard:false}))?.name||form.nickname;}catch(e){stay(nameError(e,form.nickname),'nickname');return;}
   /* 昵称占没占用要等发布到排行榜才知道；占用时服务先用「读者xxxx」顶着，所以读回来核对 */
   const shared=await api('sharing_defaults',{locale}).catch(()=>null);
   if(shared?.state==='notice')await api('sharing_notice_seen',{}).catch(()=>{});
   const now=shared&&['notice','done'].includes(shared.state)?await api('leaderboard_profile',{}).catch(()=>null):null;
   if(now?.joined&&now.name&&now.name!==name){stay(fill(t.taken,{name}),'nickname');return;}
   form.nickname=name;need.nickname=false;
  }
  await finish();
 };
 const finish=async()=>{
  finished=true;form.password='';remember(form.email||form.id);
  /* 在网页注册、刚来桌面端的人：七天内头一回在这台电脑登录，也当新用户带一程。问不到注册时间就按老账号 */
  const newcomer=!created&&!nextStepsKnown()&&Date.now()-(Number((await api('account_me',{}).catch(()=>null))?.createdAt)||0)*1000<NEWCOMER_MS;
  if(created||newcomer)unfoldNextSteps();
  if(!created)await showSharingNotice({api,locale,esc}).catch(()=>{});
  d.close();changed();if(created)toast(fill(t.done,{name:form.nickname}));await onDone({created,newcomer});
 };
 /* 验证码已经用掉：从这里开始失败都不再碰验证码 */
 const afterCode=async()=>{
  let me;try{me=await api('account_me',{});}catch{lock(false);show('online');return;}
  const fresh=!me?.hasPassword&&Date.now()-(Number(me?.createdAt)||0)*1000<NEW_ACCOUNT_MS;
  created=fresh;need={nickname:fresh,password:fresh||flow==='forgot'||flow==='signup'&&!me?.hasPassword};
  if(flow==='signup'&&!fresh)toast(need.password?t.existedSet:t.existed);
  await setup();
 };
 const passwordOk=()=>{if(form.password.length>=8)return true;say(accountErrorText(locale,'PASSWORD_LENGTH'));$('[data-ac=password]').focus();return false;};
 const nickOk=()=>{const n=[...form.nickname].length;if(n>=2&&n<=16)return true;say(t.needNick);$('[data-ac=nickname]').focus();return false;};
 const submit=()=>{
  keep();
  if(view==='login'){if(!form.id||!form.password){$(form.id?'[data-ac=password]':'[data-ac=id]').focus();return;}
   run(async()=>{await api('account_password_login',{login:form.id,password:form.password,kinds:kinds()});signed=true;form.email=form.id.includes('@')?form.id:'';await finish();});return;}
  if(view==='code'){const code=$('[data-ac=code]').value;if(code.length!==6){$('[data-ac=code]').focus();return;}
   run(async()=>{await api('account_verify',{email:form.email,code,kinds:kinds()});signed=true;await afterCode();});return;}
  if(view==='online'){run(afterCode);return;}
  if(view==='more'){if((!need.nickname||nickOk())&&(!need.password||passwordOk()))run(setup);return;}
  if(!form.email){$('[data-ac=email]').focus();return;}
  if(view==='signup'&&!(nickOk()&&passwordOk()))return;
  if(view==='forgot'&&!passwordOk())return;
  send();
 };
 show(tab||(remembered()?'login':'signup'));d.showModal();
 return d;
}
