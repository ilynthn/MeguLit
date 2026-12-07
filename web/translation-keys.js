/* SPDX-License-Identifier: GPL-3.0-or-later */
/* 2026-12-08 (owner: 「DeepL 的密钥是啥 有这玩意？」「优化这里的教程 不能只有 DeepSeek」). How to get the key of every engine that
   needs one: the official page where it is made, what the console calls it, whether it opens from mainland China without a VPN,
   whether the provider itself gives new users free use, and the steps. The one owner of this: the 「API 密钥」 row of 连接设置
   and the 「翻译怎么选？」 tutorial both read it, nothing else describes keys.
   Checked against each provider's own documentation on 2026-12-08. free is set only when an official page says so, and never
   carries an amount the page does not state. cn: true = a mainland-China service, false = overseas; blocked: the provider's own
   supported-region list leaves out mainland China (OpenAI, Anthropic, Google AI Studio). No page of any provider says outright
   whether it opens without a VPN, so the page says 国内服务 / 海外服务, not 直连. */

const T = (zh, en, ja) => ({ zh, en, ja });

/* llm: chat model (sent the game profile and previous lines); mt: machine translation API. Order: the tutorial's lists. */
export const KEY_GUIDES = {
  qwen: {
    kind: 'llm', cn: true, url: 'https://bailian.console.aliyun.com/cn-beijing/model/settings/api-key',
    name: T('通义千问', 'Qwen', 'Qwen'),
    key: T('阿里云百炼的 API Key（北京地域）', 'An API key from Alibaba Cloud Model Studio (Beijing region)', 'Alibaba Cloud Model Studio の API キー（北京リージョン）'),
    free: T('开通百炼后发新人免费额度，90 天内有效，需实名认证', 'New accounts get a free quota for 90 days after activating Model Studio (real-name verification required)', '開通後 90 日間の無料枠あり（実名認証が必要）'),
    steps: [
      T('用阿里云账号登录，完成实名认证', 'Sign in with an Alibaba Cloud account and finish real-name verification', 'Alibaba Cloud アカウントでログインし、実名認証を済ませる'),
      T('「API Key」→「创建 API Key」，创建后立即复制（只完整显示一次）', 'API Key → Create API Key, then copy it at once (shown in full only once)', '「API Key」→「API Key を作成」、すぐにコピー（全文表示は一度だけ）'),
    ],
  },
  deepseek: {
    kind: 'llm', cn: true, url: 'https://platform.deepseek.com/api_keys',
    name: T('DeepSeek', 'DeepSeek', 'DeepSeek'),
    key: T('DeepSeek 开放平台的 API key', 'An API key from the DeepSeek platform', 'DeepSeek プラットフォームの API キー'),
    steps: [
      T('注册登录开放平台，在「充值」里充少量余额', 'Sign up on the platform and top up a small balance', 'プラットフォームに登録し、少額をチャージ'),
      T('「API keys」→「创建 API key」，复制保存', 'API keys → Create API key, copy it', '「API keys」→「API key を作成」してコピー'),
    ],
  },
  kimi: {
    kind: 'llm', cn: true, url: 'https://platform.kimi.com/console/api-keys',
    name: T('Kimi', 'Kimi', 'Kimi'),
    key: T('Kimi 开放平台（月之暗面）的 API Key', 'An API key from the Kimi (Moonshot AI) platform', 'Kimi（Moonshot AI）プラットフォームの API キー'),
    free: T('用中国大陆手机号注册的新用户送 15 元代金券，3 个月有效', 'New users who sign up with a mainland China phone number get a ¥15 voucher for 3 months', '中国本土の電話番号で登録すると 15 元分のクーポン（3 か月有効）'),
    steps: [
      T('注册登录 Kimi 开放平台', 'Sign up on the Kimi platform', 'Kimi プラットフォームに登録'),
      T('在控制台的 API Key 页新建一个，复制保存', 'Create one on the console’s API key page and copy it', 'コンソールの API キーのページで作成してコピー'),
    ],
  },
  glm: {
    kind: 'llm', cn: true, url: 'https://bigmodel.cn/usercenter/proj-mgmt/apikeys',
    name: T('智谱 GLM', 'Zhipu GLM', 'Zhipu GLM'),
    key: T('智谱开放平台的 API Key', 'An API key from the Zhipu open platform', 'Zhipu オープンプラットフォームの API キー'),
    steps: [
      T('注册登录智谱开放平台', 'Sign up on the Zhipu open platform', 'Zhipu オープンプラットフォームに登録'),
      T('「个人中心」→「API Keys」→ 添加新的 API Key，复制', 'Personal center → API Keys → Add, copy it', '「個人センター」→「API Keys」→ 追加してコピー'),
    ],
  },
  doubao: {
    kind: 'llm', cn: true, url: 'https://ark.volcengine.com/region:cn-beijing/apiKey',
    name: T('豆包', 'Doubao', 'Doubao'),
    key: T('火山方舟的 API Key，还要开通所用的模型', 'An API key from Volcengine Ark; the model must be activated too', 'Volcengine Ark の API キー。使うモデルの開通も必要'),
    steps: [
      T('注册登录火山引擎，进入火山方舟控制台', 'Sign up at Volcengine and open the Ark console', 'Volcengine に登録し、Ark コンソールを開く'),
      T('「API Key 管理」→ 创建 API Key，复制', 'API Key management → Create, copy it', '「API Key 管理」→ 作成してコピー'),
      T('「开通管理」里开通要用的豆包模型', 'Activate the Doubao model you want under Model activation', '「開通管理」で使う Doubao モデルを開通'),
    ],
  },
  siliconflow: {
    kind: 'llm', cn: true, url: 'https://cloud.siliconflow.cn/account/ak',
    name: T('硅基流动', 'SiliconFlow', 'SiliconFlow'),
    key: T('硅基流动的 API 密钥，一个密钥能用多种开源模型', 'A SiliconFlow API key; one key works with many open models', 'SiliconFlow の API キー。1 つで多数のオープンモデルを使える'),
    free: T('官方文档列有免费模型（有速率限制）', 'The official docs list free models (rate limited)', '公式ドキュメントに無料モデルあり（速度制限つき）'),
    steps: [
      T('手机号或邮箱登录硅基流动', 'Sign in to SiliconFlow with a phone number or email', '電話番号かメールで SiliconFlow にログイン'),
      T('「API 密钥」→「新建 API 密钥」，复制', 'API keys → New API key, copy it', '「API 密钥」→ 新規作成してコピー'),
    ],
  },
  gpt: {
    kind: 'llm', cn: false, blocked: true, url: 'https://platform.openai.com/api-keys',
    name: T('OpenAI', 'OpenAI', 'OpenAI'),
    key: T('OpenAI 平台的 API key（或中转站给的密钥）', 'An API key from the OpenAI platform (or the one your relay gives you)', 'OpenAI プラットフォームの API キー（中継サービスならそのキー）'),
    steps: [
      T('注册登录 OpenAI 平台，在 Billing 里充值', 'Sign up on the OpenAI platform and add credit under Billing', 'OpenAI プラットフォームに登録し、Billing でクレジットを追加'),
      T('「API keys」→「Create new secret key」，复制保存', 'API keys → Create new secret key, copy it', '「API keys」→「Create new secret key」してコピー'),
    ],
  },
  claude: {
    kind: 'llm', cn: false, blocked: true, url: 'https://platform.claude.com/keys/api-keys',
    name: T('Claude', 'Claude', 'Claude'),
    key: T('Claude Console 的 API key，以 sk-ant- 开头', 'An API key from the Claude Console, starting with sk-ant-', 'Claude Console の API キー（sk-ant- で始まる）'),
    steps: [
      T('注册登录 Claude Console', 'Sign up for the Claude Console', 'Claude Console に登録'),
      T('「API keys」→「Create key」，立即复制（只显示一次）', 'API keys → Create key, copy it at once (shown only once)', '「API keys」→「Create key」、すぐにコピー（表示は一度だけ）'),
    ],
  },
  gemini: {
    kind: 'llm', cn: false, blocked: true, url: 'https://aistudio.google.com/apikey',
    name: T('Gemini', 'Gemini', 'Gemini'),
    key: T('Google AI Studio 的 Gemini API key', 'A Gemini API key from Google AI Studio', 'Google AI Studio の Gemini API キー'),
    free: T('有免费层级，免费层的内容会被用于改进产品', 'Has a free tier; free-tier content is used to improve Google’s products', '無料枠あり（無料枠の内容は製品改善に使われます）'),
    steps: [
      T('用 Google 账号登录 Google AI Studio', 'Sign in to Google AI Studio with a Google account', 'Google アカウントで Google AI Studio にログイン'),
      T('在 API Keys 页点「Create API key」，复制', 'On the API Keys page press Create API key, copy it', 'API Keys のページで「Create API key」を押してコピー'),
    ],
  },
  grok: {
    kind: 'llm', cn: false, url: 'https://console.x.ai/team/default/api-keys',
    name: T('Grok', 'Grok', 'Grok'),
    key: T('xAI Console 的 API key', 'An API key from the xAI Console', 'xAI Console の API キー'),
    steps: [
      T('注册登录 xAI Console，先充值 credits', 'Sign up for the xAI Console and load credits', 'xAI Console に登録し、クレジットを追加'),
      T('「API Keys」→「Create API Key」，复制', 'API Keys → Create API Key, copy it', '「API Keys」→「Create API Key」してコピー'),
    ],
  },
  mistral: {
    kind: 'llm', cn: false, url: 'https://console.mistral.ai/api-keys',
    name: T('Mistral', 'Mistral', 'Mistral'),
    key: T('Mistral 控制台的 API key', 'An API key from the Mistral console', 'Mistral コンソールの API キー'),
    steps: [
      T('注册登录 Mistral 控制台，选一个带 API 访问的方案', 'Sign up for the Mistral console and choose a plan with API access', 'Mistral コンソールに登録し、API 付きのプランを選ぶ'),
      T('「API Keys」→「Create new key」，立即复制（只显示一次）', 'API Keys → Create new key, copy it at once (shown only once)', '「API Keys」→「Create new key」、すぐにコピー（表示は一度だけ）'),
    ],
  },
  openrouter: {
    kind: 'llm', cn: false, url: 'https://openrouter.ai/keys',
    name: T('OpenRouter', 'OpenRouter', 'OpenRouter'),
    key: T('OpenRouter 的 API key，以 sk-or- 开头；模型名写「厂商/模型」', 'An OpenRouter API key, starting with sk-or-; model names are provider/model', 'OpenRouter の API キー（sk-or- で始まる）。モデル名は「提供元/モデル」'),
    free: T('有免费模型，每天限次数', 'Free models with a daily request limit', '無料モデルあり（1 日の回数制限つき）'),
    steps: [
      T('注册登录 OpenRouter；用付费模型要先在 Credits 里充值', 'Sign up on OpenRouter; paid models need credits first', 'OpenRouter に登録。有料モデルは先にクレジットを追加'),
      T('「Keys」→「Create Key」，复制', 'Keys → Create Key, copy it', '「Keys」→「Create Key」してコピー'),
    ],
  },
  deepl: {
    kind: 'mt', cn: false, url: 'https://www.deepl.com/your-account/keys',
    name: T('DeepL', 'DeepL', 'DeepL'),
    key: T('DeepL 账户「API Keys」页的 Authentication Key；以 :fx 结尾的是免费账户的，上面「DeepL 账户」选 Free，其余选 Pro', 'The Authentication Key on the API Keys page of your DeepL account. A key ending in :fx belongs to a free account: choose Free under DeepL account above, otherwise Pro', 'DeepL アカウントの「API Keys」にある Authentication Key。:fx で終わるキーは無料アカウント用なので上の「DeepL アカウント」で Free を、それ以外は Pro を選ぶ'),
    free: T('有免费方案，额度以官网为准', 'Has a free plan; see the site for its limits', '無料プランあり（上限は公式サイト参照）'),
    steps: [
      T('在 DeepL 官网选一个 API 方案注册（和网页版 DeepL 翻译的账户分开）', 'Sign up for a DeepL API plan on the website (separate from a DeepL Translator account)', '公式サイトで DeepL API のプランに登録（DeepL 翻訳のアカウントとは別）'),
      T('账户「API Keys」→ 创建 Key，复制', 'Account → API Keys → create a key, copy it', 'アカウント「API Keys」→ キーを作成してコピー'),
      T('Key 以 :fx 结尾就在上面「DeepL 账户」选 Free，否则选 Pro', 'If the key ends in :fx choose Free under DeepL account above, otherwise Pro', ':fx で終わるなら上の「DeepL アカウント」で Free、それ以外は Pro'),
    ],
  },
  bing: {
    kind: 'mt', cn: false, url: 'https://portal.azure.com/#create/Microsoft.CognitiveServicesTextTranslation',
    name: T('Azure 翻译', 'Azure Translator', 'Azure Translator'),
    key: T('Azure 翻译资源的密钥，还要把资源的区域填进上面「Azure 区域」', 'A key of your Azure Translator resource; also put the resource’s region in Azure region above', 'Azure Translator リソースのキー。リソースのリージョンも上の「Azure リージョン」に入れる'),
    free: T('免费定价层 F0：每月 200 万字符', 'Free tier F0: 2 million characters a month', '無料レベル F0：毎月 200 万文字'),
    steps: [
      T('在 Azure 门户创建 Translator 资源，定价层可选免费的 F0', 'Create a Translator resource in the Azure portal; the free F0 tier is available', 'Azure ポータルで Translator リソースを作成（無料の F0 を選べる）'),
      T('打开资源的「密钥和终结点」，复制一个密钥和「位置/区域」', 'Open the resource’s Keys and Endpoint, copy a key and the Location/Region', 'リソースの「キーとエンドポイント」でキーと「場所/リージョン」をコピー'),
      T('区域填进上面「Azure 区域」', 'Put the region in Azure region above', 'リージョンを上の「Azure リージョン」に入れる'),
    ],
  },
  baiduapi: {
    kind: 'mt', cn: true, url: 'https://fanyi-api.baidu.com/manage/developer',
    name: T('百度翻译', 'Baidu Translate', 'Baidu 翻訳'),
    key: T('百度翻译开放平台的 APP ID 和密钥，填成「APP ID:密钥」（英文冒号）', 'The APP ID and secret key from the Baidu Translate open platform, entered as APP ID:key', 'Baidu 翻訳オープンプラットフォームの APP ID と秘密鍵を「APP ID:鍵」の形で入力'),
    free: T('标准版每月 5 万字符免费，个人认证后高级版每月 100 万字符', 'Standard: 50,000 free characters a month; 1 million a month after personal verification', '標準版は毎月 5 万文字無料、個人認証後の上位版は毎月 100 万文字'),
    steps: [
      T('用百度账号登录百度翻译开放平台，开通「通用文本翻译」', 'Sign in to the Baidu Translate open platform and activate general text translation', 'Baidu アカウントでログインし「通用文本翻译」を開通'),
      T('「管理控制台」→「开发者信息」，复制 APP ID 和密钥', 'Console → Developer info, copy the APP ID and key', '「管理控制台」→「开发者信息」で APP ID と鍵をコピー'),
    ],
  },
  youdaoapi: {
    kind: 'mt', cn: true, url: 'https://ai.youdao.com/',
    name: T('有道智云', 'Youdao', 'Youdao'),
    key: T('有道智云应用的应用ID 和应用密钥，填成「应用ID:应用密钥」（英文冒号）', 'The app ID and app secret of a Youdao AI Cloud app, entered as appID:secret', 'Youdao AI Cloud アプリの应用ID と应用密钥を「ID:鍵」の形で入力'),
    steps: [
      T('注册登录有道智云，进入控制台', 'Sign up for Youdao AI Cloud and open the console', 'Youdao AI Cloud に登録してコンソールを開く'),
      T('「创建应用」，服务选「文本翻译」', 'Create an app with the text translation service', '「创建应用」でテキスト翻訳サービスを選ぶ'),
      T('在「应用总览」复制应用ID 和应用密钥', 'Copy the app ID and secret from the app overview', '「应用总览」で ID と鍵をコピー'),
    ],
  },
  tencentapi: {
    kind: 'mt', cn: true, url: 'https://console.cloud.tencent.com/cam/capi',
    name: T('腾讯翻译', 'Tencent TMT', 'Tencent 翻訳'),
    key: T('腾讯云的 SecretId 和 SecretKey，填成「SecretId:SecretKey」（英文冒号）', 'Your Tencent Cloud SecretId and SecretKey, entered as SecretId:SecretKey', 'Tencent Cloud の SecretId と SecretKey を「SecretId:SecretKey」の形で入力'),
    steps: [
      T('腾讯云控制台开通「机器翻译」服务', 'Activate Machine Translation in the Tencent Cloud console', 'Tencent Cloud コンソールで機械翻訳を開通'),
      T('「访问管理」→「API 密钥管理」→ 新建密钥；SecretKey 只在创建时显示，马上保存', 'CAM → API keys → Create; the SecretKey is shown only at creation, save it at once', '「访问管理」→「API 密钥管理」→ 新規作成。SecretKey は作成時のみ表示'),
    ],
  },
  aliyunapi: {
    kind: 'mt', cn: true, url: 'https://ram.console.aliyun.com/manage/ak',
    name: T('阿里翻译', 'Alibaba MT', 'Alibaba 翻訳'),
    key: T('阿里云的 AccessKey ID 和 AccessKey Secret，填成「ID:Secret」（英文冒号）', 'Your Alibaba Cloud AccessKey ID and Secret, entered as ID:Secret', 'Alibaba Cloud の AccessKey ID と Secret を「ID:Secret」の形で入力'),
    free: T('通用版每月 100 万字符免费', 'General edition: 1 million free characters a month', '汎用版は毎月 100 万文字無料'),
    steps: [
      T('实名认证后开通「机器翻译」通用版', 'After real-name verification, activate Machine Translation (general edition)', '実名認証後、機械翻訳の汎用版を開通'),
      T('「AccessKey 管理」→ 创建 AccessKey；Secret 只在创建时显示', 'AccessKey management → Create; the Secret is shown only at creation', '「AccessKey 管理」→ 作成。Secret は作成時のみ表示'),
    ],
  },
  caiyunapi: {
    kind: 'mt', cn: true, url: 'https://platform.caiyunapp.com/',
    name: T('彩云小译', 'Caiyun', 'Caiyun'),
    key: T('彩云科技开放平台的小译 Token', 'The Xiaoyi token from the Caiyun open platform', 'Caiyun オープンプラットフォームの小译 Token'),
    free: T('新用户送 100 万字，一个月内有效', 'New users get 1 million characters, valid for a month', '新規は 100 万文字分（1 か月有効）'),
    steps: [
      T('注册彩云科技开放平台', 'Sign up on the Caiyun open platform', 'Caiyun オープンプラットフォームに登録'),
      T('申请开通小译 Token，复制', 'Apply for a Xiaoyi token, copy it', '小译 Token を申請してコピー'),
    ],
  },
  xiaoniu: {
    kind: 'mt', cn: true, url: 'https://niutrans.com/cloud/api/list',
    name: T('小牛翻译', 'NiuTrans', 'NiuTrans'),
    key: T('小牛翻译开放平台的 APIKEY', 'The APIKEY from the NiuTrans open platform', 'NiuTrans オープンプラットフォームの APIKEY'),
    free: T('每天赠送积分（1 积分 = 2000 字符）', 'Free points every day (1 point = 2,000 characters)', '毎日ポイント付与（1 ポイント = 2000 文字）'),
    steps: [
      T('注册并绑定手机号', 'Sign up and link a phone number', '登録して電話番号を紐付け'),
      T('控制台「翻译 API」→ 开通服务，复制 APIKEY', 'Console → Translation API → activate, copy the APIKEY', 'コンソール「翻译 API」→ 開通して APIKEY をコピー'),
    ],
  },
  googleapi: {
    kind: 'mt', cn: false, url: 'https://console.cloud.google.com/apis/credentials',
    name: T('Google Cloud 翻译', 'Google Cloud Translation', 'Google Cloud 翻訳'),
    key: T('Google Cloud 的 API 密钥，所在项目要启用 Cloud Translation API', 'A Google Cloud API key from a project with the Cloud Translation API enabled', 'Cloud Translation API を有効にしたプロジェクトの API キー'),
    free: T('每月前 50 万字符免费（需开通结算）', 'First 500,000 characters a month free (billing required)', '毎月最初の 50 万文字は無料（請求先の設定が必要）'),
    steps: [
      T('在 Google Cloud 项目里开通结算，启用 Cloud Translation API', 'Set up billing in a Google Cloud project and enable the Cloud Translation API', 'Google Cloud プロジェクトで請求先を設定し Cloud Translation API を有効化'),
      T('「凭据」→「创建凭据」→「API 密钥」，复制', 'Credentials → Create credentials → API key, copy it', '「認証情報」→「認証情報を作成」→「API キー」でコピー'),
    ],
  },
  yandexapi: {
    kind: 'mt', cn: false, url: 'https://console.yandex.cloud/',
    name: T('Yandex 翻译', 'Yandex Translate', 'Yandex 翻訳'),
    key: T('Yandex Cloud 服务账号的 API 密钥，账号要有 ai.translate.user 角色', 'An API key of a Yandex Cloud service account with the ai.translate.user role', 'ai.translate.user ロールを持つ Yandex Cloud サービスアカウントの API キー'),
    steps: [
      T('在 Yandex Cloud 控制台建服务账号，授予 ai.translate.user 角色', 'Create a service account in the Yandex Cloud console with the ai.translate.user role', 'Yandex Cloud でサービスアカウントを作り ai.translate.user を付与'),
      T('服务账号里「Create new key」→「Create API key」；密钥只显示一次', 'In the account: Create new key → Create API key; the secret is shown once', '「Create new key」→「Create API key」。秘密は一度だけ表示'),
    ],
  },
};

/* the label of the 获取密钥 button and the words of the tutorial; the engine names come from KEY_GUIDES */
const W = {
  get: T('获取密钥', 'Get a key', 'キーを取得'),
  open: T('打开申请页', 'Open the sign-up page', '申請ページを開く'),
  cn: T('国内服务', 'Mainland China service', '中国本土のサービス'),
  abroad: T('海外服务', 'Overseas service', '海外サービス'),
  blocked: T('官方不对中国大陆开放', 'Not offered in mainland China', '中国本土は提供対象外'),
  paste: name => T(`回到上面选「${name.zh}」，把密钥粘贴到「API 密钥」，点「试译」确认能连上`, `Back at the top, pick ${name.en}, paste the key into API key and press Translate to check it works`, `上で「${name.ja}」を選び、「API キー」に貼り付けて「試し訳」で接続を確認`),
  head: name => T(`接入 ${name.zh}`, `Set up ${name.en}`, `${name.ja} の設定`),
  llmCn: T('大模型 · 国内', 'Language models · China', '大規模言語モデル・中国'),
  llmAbroad: T('大模型 · 海外', 'Language models · overseas', '大規模言語モデル・海外'),
  mt: T('机器翻译', 'Machine translation', '機械翻訳'),
};
const pick = (v, locale) => v?.[locale] || v?.zh || '';

export const keyEngines = () => Object.keys(KEY_GUIDES);
export const keyGuide = id => KEY_GUIDES[id] || null;
/* the engines of the tutorial's picker, as groups of ids */
export function keyGroups() {
  const ids = keyEngines(), of = test => ids.filter(id => test(KEY_GUIDES[id]));
  return [['llmCn', of(g => g.kind === 'llm' && g.cn)], ['llmAbroad', of(g => g.kind === 'llm' && !g.cn)], ['mt', of(g => g.kind === 'mt')]].filter(([, list]) => list.length);
}
export const keyGroupTitle = (group, locale = 'zh') => pick(W[group], locale);
export const keyName = (id, locale = 'zh') => pick(KEY_GUIDES[id]?.name, locale);
/* the one line under 「API 密钥」: what the credential is called and where it comes from */
export const keyLine = (id, locale = 'zh') => pick(KEY_GUIDES[id]?.key, locale);
/* the tutorial's steps for one engine: its own, then the common last step in MeguLit */
export function keySteps(id, locale = 'zh') {
  const g = KEY_GUIDES[id]; if (!g) return [];
  return [...g.steps.map(s => pick(s, locale)), pick(W.paste(g.name), locale)];
}
/* the small facts under the engine's name: reachable from China or not, free use when the provider says so */
export function keyFacts(id, locale = 'zh') {
  const g = KEY_GUIDES[id]; if (!g) return [];
  const where = g.cn ? 'cn' : g.blocked ? 'blocked' : 'abroad';
  return [{ kind: where, text: pick(W[where], locale) }, ...(g.free ? [{ kind: 'free', text: pick(g.free, locale) }] : [])];
}
export const keyHeading = (id, locale = 'zh') => KEY_GUIDES[id] ? pick(W.head(KEY_GUIDES[id].name), locale) : '';
export const keyButtonLabel = (locale = 'zh') => pick(W.get, locale);

/* opens the provider's page in the system browser (bridge open_source allows only these hosts) */
export function openKeyPage(id, { api, toast } = {}) {
  const url = KEY_GUIDES[id]?.url; if (!url) return;
  api('open_source', { url }).catch(() => toast && toast(url));
}

/* 连接设置 › API 密钥: the line that says what to paste for the chosen engine, with a button to the page that makes it */
export function mountKeyHelp({ conn, provider, locale = 'zh', esc, api, toast }) {
  const panel = conn?.querySelector('.key-panel'); if (!panel || !provider) return () => {};
  const line = document.createElement('p'); line.className = 'tr-key-how';
  panel.querySelector('.panel-title')?.after(line);
  const show = () => {
    const id = provider.value, text = keyLine(id, locale);
    line.hidden = !text; line.dataset.engine = id;
    line.innerHTML = text ? `<span class="tr-key-what">${esc(text)}</span><button type="button" class="guide-chip tr-key-get" data-key-page="${esc(id)}">${esc(keyButtonLabel(locale))} ↗</button>` : '';
  };
  line.addEventListener('click', event => { const b = event.target.closest('[data-key-page]'); if (b) openKeyPage(b.dataset.keyPage, { api, toast }); });
  provider.addEventListener('change', show); show();
  return () => { provider.removeEventListener('change', show); line.remove(); };
}
