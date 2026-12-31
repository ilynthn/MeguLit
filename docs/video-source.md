# 视频服务协议

「视频服务」是使用者自己填地址的一个 HTTP 服务，可以在本机、局域网，也可以在外网。MeguLit 向它要作品、分集、播放地址和字幕，自己不附带任何片源，也不关心它背后是什么。

默认关闭。使用者在库里选「影视」，点「添加来源 → 视频服务」填了地址后才会连接。地址加密存在本机，不写进日志和诊断包。

能照着跑起来的最小示例：`node tools/video-source-demo.cjs`，它只放启动时当场生成的示例画面。

## 约定

- 外网的服务必须用 `https`。`http` 只能连回环地址或局域网地址（`127.0.0.0/8`、`10.0.0.0/8`、`172.16.0.0/12`、`192.168.0.0/16`、`169.254.0.0/16`、`::1`、`fc00::/7`、`fe80::/10`）。写域名也可以，但必须解析到这些地址，按真正连上的 IP 判断。
- 全部是 `GET`，返回 UTF-8 的 JSON 对象，一次不超过 1 MB，15 秒内答完。
- 接口地址接在使用者填的地址后面：填 `http://127.0.0.1:8765/`，搜索就是 `http://127.0.0.1:8765/search`。
- 返回里的网址可以写相对地址（相对使用者填的地址）。**所有网址都必须和服务同一个来源**（协议、主机、端口一致），指到别处的一律拒绝。
- 播放地址必须能直接播放。MeguLit 照原样请求，不加任何特别的请求头，不处理登录和防护；这些由服务自己解决。
- MeguLit 把返回值当不可信数据：没写在这里的字段忽略，过长的文字截断，类型不对就报「返回的内容看不懂」。

## `GET manifest`

连接时先问这一条，确认协议和版本。

```json
{ "protocol": "megulit-video", "version": 1, "name": "我的视频" }
```

`version` 是整数，现在是 `1`。MeguLit 只认自己支持的版本，不认识的版本会请使用者更新其中一边。以后有不兼容的改动才加一；只加可选字段时版本不变。

## `GET search?q=<关键词>&cursor=<翻页位置>`

`q` 为空时列出全部（或者服务想先给人看的那些）。第一页不带 `cursor`。

```json
{
  "items": [
    { "id": "sample", "title": "サンプル映像", "subtitle": "全 2 集", "cover": "covers/sample.jpg", "year": "2026" }
  ],
  "next": "20"
}
```

| 字段 | 说明 |
| --- | --- |
| `items` | 最多 200 条 |
| `items[].id` | 必填，字符串，最长 500，以后凭它取详情 |
| `items[].title` | 必填，最长 300 |
| `items[].subtitle`、`cover`、`year` | 可选；封面是 jpg / png / webp，不超过 4 MB；`year` 是四位数字 |
| `next` | 下一页的 `cursor`，最长 500；没有下一页时省略或写 `null` |

## `GET work?id=<作品 id>`

```json
{
  "title": "サンプル映像",
  "summary": "简介",
  "cover": "covers/sample.jpg",
  "year": "2026",
  "episodes": [
    { "id": "1", "title": "第1話" },
    { "id": "2", "title": "第2話" }
  ]
}
```

`episodes` 按播放顺序排，最多 3000 集，`id` 不能重复。电影就只写一集。`id` 要稳定：看到哪里、字幕偏移都记在它上面。

## `GET play?work=<作品 id>&episode=<分集 id>`

```json
{
  "streams": [
    { "url": "media/1/1080.mp4", "type": "mp4", "label": "1080p" },
    { "url": "media/1/index.m3u8", "type": "hls", "label": "自适应" }
  ],
  "subtitles": [
    { "url": "media/1/ja.ass", "language": "ja", "label": "日本語" },
    { "url": "media/1/zh.srt", "language": "zh", "label": "中文" }
  ]
}
```

| 字段 | 说明 |
| --- | --- |
| `streams` | 1 到 20 条，第一条是默认的，其余在播放器的「清晰度」里选 |
| `streams[].type` | `mp4`（mkv 也写这个，MeguLit 看文件头认格式）、`webm` 或 `hls` |
| `subtitles` | 可选，最多 60 条，`srt` / `vtt` / `ass`，每条不超过 8 MB；编码 UTF-8、Shift_JIS、GBK 都认 |
| `subtitles[].language` | `ja`、`zh`、`en` 这样的代码。不写时 MeguLit 按内容判断 |

每次开始播放都会重新问一次 `play`，所以地址可以是有时效的。

文件流要支持 `Range` 请求（回 `206`），不然没法拖动进度。HLS 清单和里面的分段、密钥也要和服务同一个来源。

## 出错

用 HTTP 状态码表示。MeguLit 只看状态码，不把服务返回的错误文字显示出来。
