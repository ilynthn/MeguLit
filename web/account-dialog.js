// SPDX-License-Identifier: GPL-3.0-or-later
/* 登录 / 注册：全应用只有这一个弹窗（顶栏、个人主页、设置、社区、排行榜都打开它）。两步走完：先填好，再输邮箱里的验证码。
   注册、验证码登录、忘记密码共用「输验证码」这一步。服务端没有「这个邮箱注册过没有」的接口，界面也不去猜：
   验证码对了之后再按账号的真实情况接着走（老账号直接登录，新账号补上昵称和密码）。 */
import {accountErrorText} from './account-ui.js';
import {nextStepsHTML,bindNextSteps,loadNextSteps} from './account-next.js';
const T={
 zh:{login:'登录',signup:'注册',close:'关闭',email:'邮箱',emailPh:'you@example.com',id:'邮箱或登录 ID',password:'密码',passwordPh:'至少 8 位',newPassword:'新密码',nickname:'昵称',nicknamePh:'2–16 个字，以后随时能改',show:'显示',hide:'隐藏',
  forgot:'忘记密码？',byCode:'用验证码登录',byPassword:'用密码登录',send:'发送验证码',
  codeTitle:'去邮箱找 6 位数字',sentTo:'发到了',otherEmail:'换个邮箱',resend:'重新发送',resendIn:'{n} 秒后可以重发',spam:'没收到的话，翻翻垃圾邮件',
  pub:'昵称、头像、等级、读过的游戏和阅读量会公开，在个人主页随时能关。邮箱只有你自己看得到',
  wrong:'账号或密码不对。还没注册过？',goSignup:'去注册',moreTitle:'还差昵称和密码',finish:'完成',
  asSignup:['登录','注册'],reason:{post:'登录后接着发帖',mine:'登录后看你发过的帖子',reply:'登录后接着回复',board:'登录后参加排行榜',follow:'登录后就能关注',card:'登录后就能改资料卡'},
  done:'注册好了，{name}',back:'欢迎回来',existed:'这个邮箱注册过，已经帮你登录了，昵称和密码还是原来的',later:'先逛逛',where:'这些在个人主页也能找到',needNick:'昵称要 2–16 个字'},
 ja:{login:'ログイン',signup:'新規登録',close:'閉じる',email:'メールアドレス',emailPh:'you@example.com',id:'メールアドレスまたはログイン ID',password:'パスワード',passwordPh:'8 文字以上',newPassword:'新しいパスワード',nickname:'ニックネーム',nicknamePh:'2〜16 文字。あとで変えられます',show:'表示',hide:'隠す',
  forgot:'パスワードを忘れた？',byCode:'確認コードでログイン',byPassword:'パスワードでログイン',send:'確認コードを送る',
  codeTitle:'メールに届いた 6 桁の数字',sentTo:'送信先',otherEmail:'アドレスを変える',resend:'もう一度送る',resendIn:'{n} 秒後に再送信できます',spam:'届かないときは迷惑メールも見てみてください',
  pub:'ニックネーム・アイコン・レベル・読んだゲームと読書量は公開されます。プロフィールでいつでもオフにできます。メールアドレスは自分にしか見えません',
  wrong:'アカウントかパスワードが違います。登録がまだなら',goSignup:'新規登録へ',moreTitle:'あとはニックネームとパスワードだけ',finish:'完了',
  asSignup:['ログイン','登録'],reason:{post:'ログインすると、このまま投稿できます',mine:'ログインすると、自分の投稿が見られます',reply:'ログインすると、このまま返信できます',board:'ログインすると、ランキングに参加できます',follow:'ログインすると、フォローできます',card:'ログインすると、プロフィールカードを編集できます'},
  done:'登録できました、{name}さん',back:'おかえりなさい',existed:'このアドレスは登録済みだったので、そのままログインしました。ニックネームとパスワードは前のままです',later:'あとで',where:'プロフィールからいつでも開けます',needNick:'ニックネームは 2〜16 文字です'},
 en:{login:'Sign in',signup:'Sign up',close:'Close',email:'Email',emailPh:'you@example.com',id:'Email or sign-in ID',password:'Password',passwordPh:'At least 8 characters',newPassword:'New password',nickname:'Nickname',nicknamePh:'2–16 characters, change it any time',show:'Show',hide:'Hide',
  forgot:'Forgot it?',byCode:'Use an email code',byPassword:'Use my password',send:'Send the code',
  codeTitle:'Find the 6 digits in your inbox',sentTo:'Sent to',otherEmail:'Change email',resend:'Send again',resendIn:'Send again in {n}s',spam:'Nothing yet? Check your spam folder',
  pub:'Your nickname, picture, level, the games you read and how much you read are public. Turn any of it off in Profile. Only you can see your email',
  wrong:'Wrong account or password. New here?',goSignup:'Sign up',moreTitle:'Just a nickname and a password left',finish:'Done',
  asSignup:['Sign in','Sign up'],reason:{post:'Sign in to go on with your post',mine:'Sign in to see your posts',reply:'Sign in to go on with your reply',board:'Sign in to join the leaderboard',follow:'Sign in to follow readers',card:'Sign in to edit your card'},
  done:'You’re in, {name}',back:'Welcome back',existed:'This email already had an account, so we signed you in. Your nickname and password are unchanged',later:'Look around first',where:'You can find these in Profile too',needNick:'Nicknames need 2–16 characters'}
};
const X='<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M3.5 3.5l9 9M12.5 3.5l-9 9"/></svg>';
const remembered=()=>{try{return localStorage.getItem('megulit.loginId')||'';}catch{return '';}};
const remember=id=>{try{localStorage.setItem('megulit.loginId',id);}catch{}};
const CODE_GAP=60,NEW_ACCOUNT_MS=10*60000;

/* tab: 'login' | 'signup'；省略时，这台电脑登录过就先给「登录」，没有就给「注册」。reason：从哪件事进来的（T.reason 的键），
   做完接着办那件事，不再停在落点上。onDone({created}) 在弹窗关掉之后运行。 */
export function openAccountDialog({api,locale,esc,toast,tab='',reason='',onDone=()=>{},act=()=>{}}){
 const t=T[locale]||T.zh,form={email:remembered().includes('@')?remembered():'',id:remembered(),password:'',nickname:''};
 const d=document.createElement('dialog');d.className='mg-account-dialog';d.setAttribute('aria-label',t.login+' / '+t.signup);
 document.body.append(d);d.addEventListener('close',()=>{clearInterval(timer);d.remove();},{once:true});
 let timer=0,view='',flow='login',busy=false;
 const $=q=>d.querySelector(q),fill=(s,v)=>s.replace(/\{(\w+)\}/g,(_,k)=>esc(String(v[k]??'')));
 const field=(name,label,attrs,extra='')=>`<div class="ac-field"><label for="ac-${name}">${label}</label>${extra}<div class="ac-input"><input id="ac-${name}" data-ac="${name}" spellcheck="false" ${attrs}>${/type="password"/.test(attrs)?`<button type="button" class="ac-eye" data-ac-eye>${t.show}</button>`:''}</div></div>`;
 const head=()=>`<header class="ac-head"><div class="ac-tabs" role="tablist">${['login','signup'].map(k=>`<button type="button" role="tab" data-ac-tab="${k}" aria-selected="${flow==='signup'?k==='signup':k==='login'}">${t[k]}</button>`).join('')}</div><button type="button" class="ac-close" data-ac-close aria-label="${t.close}">${X}</button></header>`;
 const plainHead=title=>`<header class="ac-head"><h2>${title}</h2><button type="button" class="ac-close" data-ac-close aria-label="${t.close}">${X}</button></header>`;
 const why=()=>{const line=t.reason[reason];return line?`<p class="ac-why">${flow==='signup'?line.replace(...t.asSignup):line}</p>`:'';};
 const error='<p class="ac-error" data-ac-error role="alert" hidden></p>';
 const mail=()=>field('email',t.email,`type="email" autocomplete="email" maxlength="254" placeholder="${t.emailPh}" value="${esc(form.email)}"`);
 const fresh=label=>field('password',label,`type="password" autocomplete="new-password" maxlength="128" placeholder="${t.passwordPh}" value="${esc(form.password)}"`);
 const nick=()=>field('nickname',t.nickname,`autocomplete="nickname" maxlength="16" placeholder="${t.nicknamePh}" value="${esc(form.nickname)}"`);
 const views={
  login:()=>head()+why()+`<form>${field('id',t.id,`autocomplete="username" maxlength="254" placeholder="${t.emailPh}" value="${esc(form.id)}"`)}${field('password',t.password,'type="password" autocomplete="current-password" maxlength="128"',`<button type="button" class="ac-link ac-forgot" data-ac-go="forgot">${t.forgot}</button>`)}${error}<button type="submit" class="primary ac-go">${t.login}</button></form><p class="ac-foot"><button type="button" class="ac-link" data-ac-go="bycode">${t.byCode}</button></p>`,
  bycode:()=>head()+why()+`<form>${mail()}${error}<button type="submit" class="primary ac-go">${t.send}</button></form><p class="ac-foot"><button type="button" class="ac-link" data-ac-go="login">${t.byPassword}</button></p>`,
  forgot:()=>head()+`<form>${mail()}${fresh(t.newPassword)}${error}<button type="submit" class="primary ac-go">${t.send}</button></form><p class="ac-foot"><button type="button" class="ac-link" data-ac-go="login">${t.byPassword}</button></p>`,
  signup:()=>head()+why()+`<form>${mail()}${nick()}${fresh(t.password)}<p class="ac-public">${t.pub}</p>${error}<button type="submit" class="primary ac-go">${t.send}</button></form>`,
  code:()=>plainHead(t.codeTitle)+`<p class="ac-why">${t.sentTo} <b>${esc(form.email)}</b><button type="button" class="ac-link" data-ac-go="${flow}">${t.otherEmail}</button></p><form><input class="ac-code" data-ac="code" inputmode="numeric" autocomplete="one-time-code" maxlength="6" aria-label="${t.codeTitle}">${error}<button type="submit" class="primary ac-go">${flow==='signup'?t.signup:t.login}</button></form><p class="ac-foot"><span>${t.spam}</span><button type="button" class="ac-link" data-ac-resend>${t.resend}</button></p>`,
  more:()=>plainHead(t.moreTitle)+`<form>${nick()}${fresh(t.password)}<p class="ac-public">${t.pub}</p>${error}<button type="submit" class="primary ac-go">${t.finish}</button></form>`
 };
 const say=(text,html='')=>{const e=$('[data-ac-error]');if(!e)return;e.textContent=text;if(html)e.insertAdjacentHTML('beforeend',html);e.hidden=!text;};
 const keep=()=>d.querySelectorAll('[data-ac]').forEach(i=>{if(i.dataset.ac in form)form[i.dataset.ac]=i.value.trim();});
 const show=next=>{
  keep();if(next==='login'&&!form.id)form.id=form.email;if(next!=='login'&&!form.email&&form.id.includes('@'))form.email=form.id;
  if(next==='forgot'&&view!=='code')form.password='';
  if(next!=='code'&&next!=='more')flow=next;view=next;d.dataset.view=next;d.innerHTML=views[next]();
  d.querySelectorAll('[data-ac-tab]').forEach(b=>b.onclick=()=>show(b.dataset.acTab));
  d.querySelectorAll('[data-ac-go]').forEach(b=>b.onclick=()=>show(b.dataset.acGo));
  d.querySelectorAll('[data-ac-eye]').forEach(b=>b.onclick=()=>{const i=b.previousElementSibling,on=i.type==='password';i.type=on?'text':'password';b.textContent=on?t.hide:t.show;});
  $('[data-ac-close]').onclick=()=>d.close();
  $('form').onsubmit=e=>{e.preventDefault();submit();};
  const code=$('[data-ac=code]');if(code)code.oninput=()=>{code.value=code.value.replace(/\D/g,'').slice(0,6);if(code.value.length===6)submit();};
  const again=$('[data-ac-resend]');if(again){again.onclick=()=>send();countdown(CODE_GAP);}
  const inputs=[...d.querySelectorAll('[data-ac]')];(inputs.find(i=>!i.value)||inputs[0])?.focus();
 };
 const countdown=seconds=>{clearInterval(timer);let left=seconds;const tick=()=>{const b=$('[data-ac-resend]');if(!b){clearInterval(timer);return;}b.disabled=left>0;b.textContent=left>0?fill(t.resendIn,{n:left}):t.resend;if(left--<=0)clearInterval(timer);};tick();timer=setInterval(tick,1000);};
 const lock=on=>{busy=on;d.querySelectorAll('form button,form input,[data-ac-tab]').forEach(el=>el.disabled=on);};
 const run=async job=>{if(busy)return;say('');lock(true);try{await job();}catch(e){lock(false);if(view==='login'&&/WRONG_PASSWORD/.test(String(e?.code||e?.message||e))){say(t.wrong+' ',`<button type="button" class="ac-link" data-ac-wrong>${t.goSignup}</button>`);$('[data-ac-wrong]').onclick=()=>show('signup');}else say(accountErrorText(locale,e));}finally{busy=false;}};
 const send=()=>run(async()=>{const r=await api('account_code',{email:form.email});if(r?.email)form.email=r.email;lock(false);if(view!=='code')show('code');else countdown(CODE_GAP);});
 const saveNew=async()=>{
  await api('account_password',{password:form.password});
  await api('profile_name_save',{name:form.nickname,joinBoard:false});
 };
 const finish=async created=>{
  remember(form.email||form.id);
  await api('sharing_defaults',{locale}).then(r=>{if(created&&r?.state==='notice')return api('sharing_notice_seen',{});}).catch(()=>{});
  dispatchEvent(new Event('megulit-profile-changed'));
  if(created&&!reason){await landing();return;}
  d.close();if(created)toast(fill(t.done,{name:form.nickname}));await onDone({created});
 };
 const landing=async()=>{
  const steps=await loadNextSteps(api);view='done';d.dataset.view='done';
  d.innerHTML=plainHead(fill(t.done,{name:form.nickname}))+nextStepsHTML(steps,{locale,esc})+`<footer class="ac-done"><span>${t.where}</span><button type="button" class="primary" data-ac-later>${t.later}</button></footer>`;
  $('[data-ac-close]').onclick=$('[data-ac-later]').onclick=()=>{d.close();onDone({created:true});};
  bindNextSteps(d,{act:id=>{d.close();act(id);}});$('[data-ac-later]').focus();
 };
 const passwordOk=()=>{if(form.password.length>=8)return true;say(accountErrorText(locale,'PASSWORD_LENGTH'));$('[data-ac=password]').focus();return false;};
 const nickOk=()=>{const n=[...form.nickname].length;if(n>=2&&n<=16)return true;say(t.needNick);$('[data-ac=nickname]').focus();return false;};
 const submit=()=>{
  keep();
  if(view==='login'){if(!form.id||!form.password){$(form.id?'[data-ac=password]':'[data-ac=id]').focus();return;}
   run(async()=>{await api('account_password_login',{login:form.id,password:form.password});await finish(false);});return;}
  if(view==='code'){const code=$('[data-ac=code]').value;if(code.length!==6){$('[data-ac=code]').focus();return;}
   run(async()=>{
    await api('account_verify',{email:form.email,code});
    const me=await api('account_me',{}),created=!me?.hasPassword&&Date.now()-(Number(me?.createdAt)||0)*1000<NEW_ACCOUNT_MS;
    if(flow==='forgot'){await api('account_password',{password:form.password});await finish(false);return;}
    if(created&&flow!=='signup'){lock(false);show('more');return;}
    if(created)await saveNew();else if(flow==='signup')toast(t.existed);
    await finish(created);
   });return;}
  if(view==='more'){if(nickOk()&&passwordOk())run(async()=>{await saveNew();await finish(true);});return;}
  if(!form.email){$('[data-ac=email]').focus();return;}
  if(view==='signup'&&!(nickOk()&&passwordOk()))return;
  if(view==='forgot'&&!passwordOk())return;
  send();
 };
 show(tab||(remembered()?'login':'signup'));d.showModal();
 return d;
}
