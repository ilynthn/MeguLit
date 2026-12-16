// SPDX-License-Identifier: GPL-3.0-or-later
'use strict';
// Extra translation engines (list follows LunaTranslator's online / API / LLM engines).
// kind: llm = OpenAI-compatible chat API, mt = machine translation API, free = no key needed.
const {createHash,createHmac,randomUUID}=require('node:crypto');
const {singleResult}=require('./translation-format.cjs');

const ENGINES={
 // free
 microsoft:{label:'微软 Edge 翻译（免费）',group:'free',kind:'mt',keyless:true,baseUrl:'https://edge.microsoft.com'},
 // machine translation APIs
 baiduapi:{label:'百度翻译 API',group:'api',kind:'mt',baseUrl:'https://fanyi-api.baidu.com',pair:true,hint:'填「APP ID:密钥」，在百度翻译开放平台申请，标准版免费额度'},
 youdaoapi:{label:'有道智云 API',group:'api',kind:'mt',baseUrl:'https://openapi.youdao.com',pair:true,hint:'填「应用ID:应用密钥」，在有道智云控制台创建应用'},
 tencentapi:{label:'腾讯云机器翻译 API',group:'api',kind:'mt',baseUrl:'https://tmt.tencentcloudapi.com',pair:true,hint:'填「SecretId:SecretKey」，在腾讯云「API 密钥管理」新建，需开通机器翻译'},
 aliyunapi:{label:'阿里云机器翻译 API',group:'api',kind:'mt',baseUrl:'https://mt.cn-hangzhou.aliyuncs.com',pair:true,hint:'填「AccessKey ID:AccessKey Secret」，需开通机器翻译服务'},
 caiyunapi:{label:'彩云小译 API',group:'api',kind:'mt',baseUrl:'https://api.interpreter.caiyunai.com',hint:'填彩云小译开放平台的 Token'},
 xiaoniu:{label:'小牛翻译 API',group:'api',kind:'mt',baseUrl:'https://api.niutrans.com',hint:'填小牛翻译开放平台的 API-KEY'},
 googleapi:{label:'Google Cloud 翻译 API',group:'api',kind:'mt',baseUrl:'https://translation.googleapis.com',hint:'填 Google Cloud 控制台里启用了 Cloud Translation 的 API Key'},
 yandexapi:{label:'Yandex 翻译 API',group:'api',kind:'mt',baseUrl:'https://translate.api.cloud.yandex.net',hint:'填 Yandex Cloud 服务账号的 API Key'},
 // LLMs (OpenAI-compatible)
 gemini:{label:'Google Gemini',group:'llm',kind:'llm',baseUrl:'https://generativelanguage.googleapis.com/v1beta/openai',model:'gemini-2.5-flash',hint:'填 Google AI Studio 的 API Key'},
 claude:{label:'Anthropic Claude',group:'llm',kind:'llm',baseUrl:'https://api.anthropic.com/v1',model:'claude-haiku-5-5',hint:'填 Claude Console 的 API Key（使用官方 OpenAI 兼容接口）'},
 qwen:{label:'通义千问（阿里云百炼）',group:'llm',kind:'llm',baseUrl:'https://dashscope.aliyuncs.com/compatible-mode/v1',model:'qwen-plus',hint:'填阿里云百炼的 API Key'},
 kimi:{label:'Kimi（月之暗面）',group:'llm',kind:'llm',baseUrl:'https://api.moonshot.cn/v1',model:'kimi-latest',hint:'填 Moonshot 开放平台的 API Key'},
 glm:{label:'智谱 GLM',group:'llm',kind:'llm',baseUrl:'https://open.bigmodel.cn/api/paas/v4',model:'glm-4-flash',hint:'填智谱开放平台的 API Key'},
 siliconflow:{label:'硅基流动 SiliconFlow',group:'llm',kind:'llm',baseUrl:'https://api.siliconflow.cn/v1',model:'Qwen/Qwen2.5-7B-Instruct',hint:'填硅基流动的 API Key，可用多种开源模型'},
 doubao:{label:'豆包（火山方舟）',group:'llm',kind:'llm',baseUrl:'https://ark.cn-beijing.volces.com/api/v3',model:'doubao-1-5-lite-32k-250115',hint:'填火山方舟控制台的 API Key；模型名可换成你开通的豆包模型或接入点 ID'},
 grok:{label:'xAI Grok',group:'llm',kind:'llm',baseUrl:'https://api.x.ai/v1',model:'grok-3-mini',hint:'填 xAI Console 的 API Key'},
 mistral:{label:'Mistral AI',group:'llm',kind:'llm',baseUrl:'https://api.mistral.ai/v1',model:'mistral-small-latest',hint:'填 Mistral La Plateforme 的 API Key'},
 openrouter:{label:'OpenRouter',group:'llm',kind:'llm',baseUrl:'https://openrouter.ai/api/v1',model:'google/gemini-2.5-flash',hint:'填 OpenRouter 的 API Key，模型名写 厂商/模型'},
 // local; runtime: the program that runs the model (core/local-model-catalog.cjs, the 本地模型 picker)
 sakura:{label:'Sakura 本地翻译模型',group:'local',runtime:'builtin',kind:'llm',baseUrl:'http://127.0.0.1:8080/v1',model:'sakura',keyless:true,editable:true,hint:'在下方「离线模型下载」下载运行库和一个模型后，MeguLit 会自动在 127.0.0.1:8080 启动本地服务；专为日文轻小说、Galgame 翻译成中文训练'},
 llamacpp:{hidden:true,label:'llama.cpp 本地服务（通用模型）',group:'local',runtime:'builtin',kind:'llm',baseUrl:'http://127.0.0.1:8080/v1',model:'local',keyless:true,editable:true,hint:'下载运行库后，MeguLit 会用已下载的模型自动启动 llama-server；也可以填你自己启动的服务地址。日译中专用模型请选上面的 Sakura'},
 ollama:{label:'Ollama 本地模型',group:'local',runtime:'ollama',kind:'llm',baseUrl:'http://127.0.0.1:11434/v1',model:'qwen2.5:7b',keyless:true,editable:true,hint:'先运行 Ollama 并拉取模型，模型名与 ollama list 一致'},
 lmstudio:{label:'LM Studio 本地模型',group:'local',runtime:'lmstudio',kind:'llm',baseUrl:'http://127.0.0.1:1234/v1',model:'',keyless:true,editable:true,hint:'在 LM Studio 里加载模型并开启本地服务，模型名填加载的模型'},
 /* 2026-12-12 any OpenAI-compatible server the user runs (llama-server, KoboldCpp, text-generation-webui …): used as it is, never
    started or stopped by MeguLit */
 localapi:{label:'自定义本地服务（OpenAI 兼容）',group:'local',runtime:'custom',kind:'llm',baseUrl:'http://127.0.0.1:5000/v1',model:'',keyless:true,editable:true,hint:'填你自己启动的 OpenAI 兼容服务地址（以 /v1 结尾）和它加载的模型名'},
};
/* 2026-11-21 known model names per engine: the 模型名 field offers them as a datalist (it stays free text); a saved model name is
   never changed. Only names the provider documents; the first one is the engine's default. */
const MODELS={
 gpt:['gpt-4.1-mini','gpt-4.1','gpt-4o-mini'],
 deepseek:['deepseek-flash','deepseek-chat','deepseek-reasoner'],
 gemini:['gemini-2.5-flash','gemini-2.5-flash-lite','gemini-2.5-pro'],
 claude:['claude-haiku-5-5','claude-sonnet-5-5','claude-opus-5-5'],
 qwen:['qwen-plus','qwen-turbo','qwen-max'],
 kimi:['kimi-latest','moonshot-v1-8k','moonshot-v1-32k'],
 glm:['glm-4-flash','glm-4-plus','glm-4-air'],
 grok:['grok-3-mini','grok-3'],
 mistral:['mistral-small-latest','mistral-medium-latest','mistral-large-latest'],
 openrouter:['google/gemini-2.5-flash','anthropic/claude-haiku-5-5','deepseek/deepseek-chat'],
};
function modelsFor(provider){const list=[...(MODELS[provider]||[])],def=ENGINES[provider]?.model;if(def&&!list.includes(def))list.unshift(def);return list;}
const GROUPS={free:'免费',api:'翻译 API',llm:'大模型',local:'本地 / 离线'};
const SAKURA_SYSTEM='你是一个轻小说翻译模型，可以流畅通顺地以日本轻小说的风格将日文翻译成简体中文，并联系上下文正确使用人称代词，不擅自添加原文中没有的代词。';
/* 2026-11-29 the prompts the model makers publish, word for word (checked against them on this date):
   - Sakura v1.0: SakuraLLM README 「prompt格式」 (v1.0pre1) and the Sakura-14B-Qwen2.5-v1.0-GGUF card
   - Sakura-GalTransl 7B v3.7 / 14B v3.8 and GalTransl v4 4B: the Sakura-GalTransl-7B-v3.7 card 「请求方式」 (the others say "same as")
   The glossary line is src->dst #note; GalTransl's history is 「历史翻译：」 and the previous translations, one per line. */
const SAKURA_PROMPT={user:'将下面的日文文本翻译成中文：',glossary:'根据以下术语表（可以为空）：\n',glossaryUser:'\n将下面的日文文本根据对应关系和备注翻译成中文：'};
const GALTRANSL_SYSTEM='你是一个视觉小说翻译模型，可以通顺地使用给定的术语表以指定的风格将日文翻译成简体中文，并联系上下文正确使用人称代词，注意不要混淆使役态和被动态的主语和宾语，不要擅自添加原文中没有的特殊符号，也不要擅自增加或减少换行。';
const GALTRANSL_PROMPT='[History]\n参考以下术语表（可为空，格式为src->dst #备注）：\n[Glossary]\n根据以上术语表的对应关系和备注，结合历史剧情和上下文，将下面的文本从日文翻译成简体中文：\n[Input]';
const supportsTranslationTarget=(provider,target,source='ja')=>{
 if(provider==='sakura')return /^ja(?:-|$)/.test(source)&&(!target||['zh','zh-Hans','zh-CN','zh-Hans-CN'].includes(target));
 return provider!=='caiyunapi'||(source!=='ko'&&target!=='ko');
};

function splitPair(key){const m=/^\s*([^:：|\s]+)\s*[:：|]\s*(\S+)\s*$/.exec(key||'');if(!m)throw Error('密钥格式应为「ID:密钥」（中间用英文冒号）');return [m[1],m[2]];}
const md5=v=>createHash('md5').update(v,'utf8').digest('hex'),sha256=v=>createHash('sha256').update(v,'utf8').digest('hex');
const hmac=(key,v,enc)=>createHmac('sha256',key).update(v,'utf8').digest(enc);
async function json(response,name){if(!response.ok){if([401,403].includes(response.status))throw Error(name+' 密钥无效或没有权限');if([402,429].includes(response.status))throw Error(name+' 额度不足或请求过快');throw Error(name+' 请求失败：HTTP '+response.status);}return response.json();}
const form=o=>new URLSearchParams(o).toString();

async function machineTranslate(id,text,apiKey,fetcher,signal,lang='zh',source='ja'){
 const opt={redirect:'error',signal};
 const baidu=code=>({ja:'jp',ko:'kor'}[code]||code),youdao=code=>code==='zh'?'zh-CHS':code,google=code=>code==='zh'?'zh-CN':code;
 switch(id){
  case 'microsoft':return require('./translate.cjs').translateFree(text,{fetcher,signal,source,target:lang,preferred:'microsoft'});
  case 'baiduapi':{
   const [appid,key]=splitPair(apiKey),salt=String(Date.now());
   const b=await json(await fetcher('https://fanyi-api.baidu.com/api/trans/vip/translate',{...opt,method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded'},body:form({q:text,from:baidu(source),to:baidu(lang),appid,salt,sign:md5(appid+text+salt+key)})}),'百度翻译');
   if(b.error_code&&b.error_code!=='52000')throw Error('百度翻译错误 '+b.error_code+'：'+(b.error_msg||''));return (b.trans_result||[]).map(x=>x.dst).join('\n');}
  case 'youdaoapi':{
   const [appKey,secret]=splitPair(apiKey),salt=randomUUID(),curtime=String(Math.floor(Date.now()/1000)),chars=[...text],input=chars.length<=20?text:chars.slice(0,10).join('')+chars.length+chars.slice(-10).join('');
   const b=await json(await fetcher('https://openapi.youdao.com/api',{...opt,method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded'},body:form({q:text,from:youdao(source),to:youdao(lang),appKey,salt,curtime,signType:'v3',sign:sha256(appKey+input+salt+curtime+secret)})}),'有道智云');
   if(b.errorCode&&b.errorCode!=='0')throw Error('有道智云错误码 '+b.errorCode);return (b.translation||[]).join('\n');}
  case 'tencentapi':{
   const [sid,skey]=splitPair(apiKey),host='tmt.tencentcloudapi.com',service='tmt',ts=Math.floor(Date.now()/1000),date=new Date(ts*1000).toISOString().slice(0,10);
   const payload=JSON.stringify({SourceText:text,Source:source,Target:lang,ProjectId:0});
   const canonical=['POST','/','','content-type:application/json; charset=utf-8\nhost:'+host+'\n','content-type;host',sha256(payload)].join('\n');
   const scope=date+'/'+service+'/tc3_request',toSign=['TC3-HMAC-SHA256',ts,scope,sha256(canonical)].join('\n');
   const kDate=hmac('TC3'+skey,date),kService=hmac(kDate,service),kSign=hmac(kService,'tc3_request'),signature=hmac(kSign,toSign,'hex');
   const b=await json(await fetcher('https://'+host,{...opt,method:'POST',headers:{'Content-Type':'application/json; charset=utf-8',Host:host,'X-TC-Action':'TextTranslate','X-TC-Version':'2018-03-21','X-TC-Region':'ap-guangzhou','X-TC-Timestamp':String(ts),Authorization:`TC3-HMAC-SHA256 Credential=${sid}/${scope}, SignedHeaders=content-type;host, Signature=${signature}`},body:payload}),'腾讯翻译');
   if(b?.Response?.Error)throw Error('腾讯翻译：'+b.Response.Error.Message);return b?.Response?.TargetText;}
  case 'aliyunapi':{
   const [akid,secret]=splitPair(apiKey),enc=v=>encodeURIComponent(v).replace(/[!'()*]/g,c=>'%'+c.charCodeAt(0).toString(16).toUpperCase());
   const p={AccessKeyId:akid,Action:'TranslateGeneral',Format:'JSON',FormatType:'text',Scene:'general',SignatureMethod:'HMAC-SHA1',SignatureNonce:randomUUID(),SignatureVersion:'1.0',SourceLanguage:source,SourceText:text,TargetLanguage:lang,Timestamp:new Date().toISOString().replace(/\.\d{3}Z$/,'Z'),Version:'2018-10-12'};
   const query=Object.keys(p).sort().map(k=>enc(k)+'='+enc(p[k])).join('&'),sig=createHmac('sha1',secret+'&').update('POST&%2F&'+enc(query)).digest('base64');
   const b=await json(await fetcher('https://mt.cn-hangzhou.aliyuncs.com/',{...opt,method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded'},body:query+'&Signature='+enc(sig)}),'阿里云翻译');
   if(b.Code&&String(b.Code)!=='200')throw Error('阿里云翻译：'+(b.Message||b.Code));return b?.Data?.Translated;}
  case 'caiyunapi':{
   const b=await json(await fetcher('https://api.interpreter.caiyunai.com/v1/translator',{...opt,method:'POST',headers:{'Content-Type':'application/json','x-authorization':'token '+apiKey},body:JSON.stringify({source:[text],trans_type:source+'2'+lang,request_id:'tome',detect:true})}),'彩云小译');
   return singleResult(b?.target);}
  case 'xiaoniu':{
   const b=await json(await fetcher('https://api.niutrans.com/NiuTransServer/translation',{...opt,method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded'},body:form({from:source,to:lang,apikey:apiKey,src_text:text})}),'小牛翻译');
   if(b.error_code)throw Error('小牛翻译：'+(b.error_msg||b.error_code));return b.tgt_text;}
  case 'googleapi':{
   const b=await json(await fetcher('https://translation.googleapis.com/language/translate/v2?key='+encodeURIComponent(apiKey),{...opt,method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({q:text,source:google(source),target:google(lang),format:'text'})}),'Google Cloud 翻译');
   return singleResult(b?.data?.translations)?.translatedText;}
  case 'yandexapi':{
   const b=await json(await fetcher('https://translate.api.cloud.yandex.net/translate/v2/translate',{...opt,method:'POST',headers:{'Content-Type':'application/json',Authorization:'Api-Key '+apiKey},body:JSON.stringify({sourceLanguageCode:source,targetLanguageCode:lang,texts:[text]})}),'Yandex 翻译');
   return b?.translations?.[0]?.text;}
 }
 throw Error('未知翻译引擎');
}
module.exports={ENGINES,MODELS,modelsFor,GROUPS,SAKURA_SYSTEM,SAKURA_PROMPT,GALTRANSL_SYSTEM,GALTRANSL_PROMPT,machineTranslate,splitPair,supportsTranslationTarget};
