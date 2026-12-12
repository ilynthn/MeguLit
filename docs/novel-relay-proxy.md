# 书架网文的只读中转

维护者已批准，代码和迁移已提供，生产部署和国内网络未验证

## 客户端

小説家になろう的搜索、日周月积分榜、目录和正文使用 `GET https://api.megulit.com/novel/fetch?url=<编码的目标地址>`。用户填写的 HTTP 代理优先。沿用下载器的时区和语言判断，判为国内时中转排在直连前，其他地区直连失败后才尝试中转。上次成功的线路优先。HTTP 429、验证页和 404 停止尝试，不切换线路。客户端正文缓存 30 天

不转发哔哩轻小说、图片、青空文庫、少年ジャンプ＋或第三方自建书库。没有接入 Novelia 的内部接口。搜索深分页使用的 `st` 不在白名单内，只走用户代理或直连

## Worker

- 只接受 GET 和单个 `url`，只认 `https://ncode.syosetu.com/` 下的标准作品目录、分页和章节，以及 `https://api.syosetu.com/novelapi/api/` 的只读 JSON 查询
- 搜索只接受 `out=json`、固定字段组合 `of`、`word` 或 `ncode`、`lim` 1–20 和列举的 `order`。参数不能重复，其他目标返回 403。上游请求使用固定 UA 和 `over18=yes`，不携带调用方的 Cookie、凭据或其他请求头，不跟随重定向
- 只转发对应的 200 HTML 或 JSON，流式计数上限 2 MiB，响应类型或大小不符返回 502。其他状态保留状态码，去掉正文和原站响应头。响应启用 CSP sandbox
- `RL_NOVEL` 按现有客户端 IP 摘要限速，每 60 秒 30 次，命中缓存也计数。Cache API 用规范化目标地址的 SHA-256 作键，搜索 10 分钟、目录 1 小时、章节 7 天
- 所有缓存未命中共用单个 SQLite Durable Object，回源至少间隔 1 秒，繁忙立即返回 503。只存下次可请求时间，无 D1 业务表。中转不写访问记录，不走活跃统计，不记录书名、URL、IP 或用户标识。Worker 关闭自动调用日志以避免记录查询串，保留显式应用日志

## 发布与验证

从仓库的 `relay/` 目录执行，先发布 Worker，再分发开启线路的客户端

```sh
npm ci
npx wrangler deploy --dry-run
npx wrangler deploy
```

`wrangler.toml` 中的 `novel-gate-v1` 随发布创建 `NovelGate`，无需单独运行 D1 迁移。若同时发布其他变更，须先核对其 D1 要求。确认生产环境存在 `RL_NOVEL`、`NOVEL_GATE` 及原有的 `HASH_SALT`

发布后验证最小搜索请求 `out=json&lim=1&of=n`、目录和正文，间隔至少一秒。检查非法地址返回 403，真实国内出口和 Worker 出口能否访问上游需分别验证。回滚客户端可关闭 `services/novel/webnovel/fetch.cjs` 的 `RELAY.enabled`，无需删除 Durable Object

## 运行边界

只为阅读按需转发，不建立作品列表或长期归档。上线前核对站点使用条件、出口可用性与 Cloudflare 用量，特别是同一时间多个读者首次请求不同章节时的 503 比例
