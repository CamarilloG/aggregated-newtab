<div align="center">

# 🗂️ 聚合标签页 · Aggregated New Tab

**把常用网站、AI 搜索、B 站动态和实用小组件聚合在一起的浏览器新标签页**

一个属于自己的互联网入口 —— Apple 液态玻璃风格,深色为底,一切皆可定制。

![Manifest V3](https://img.shields.io/badge/Manifest-V3-4285F4?logo=googlechrome&logoColor=white)
![React](https://img.shields.io/badge/React-18-61DAFB?logo=react&logoColor=black)
![TypeScript](https://img.shields.io/badge/TypeScript-5.6-3178C6?logo=typescript&logoColor=white)
![Vite](https://img.shields.io/badge/Vite-5-646CFF?logo=vite&logoColor=white)
![Platform](https://img.shields.io/badge/Chrome%20%7C%20Edge-MV3-orange)

</div>

---

## ✨ 功能亮点

### 🔍 综合网页搜索 + AI 总结

顶部搜索框会用原始关键词并行检索 Google / Bing / 百度，先展示可追溯的完整网页结果，再自动生成可折叠的 AI 总结。

- 综合或单引擎模式、引擎状态、原生搜索页入口和下一页加载
- AI 扩展词只作为带原因的可选建议，不会替换原始关键词
- AI 总结支持可点击引用；未配置模型时网页搜索仍可独立使用
- 统一的 **OpenAI 兼容网关**:每个提供方一组 `baseUrl + apiKey`,下挂多个模型(chat / embedding / image / tts 能力标记)
- 内置 **DeepSeek**、**OpenRouter** 预设,填 Key 即用;也可接入任意 OpenAI 兼容端点
- API Key 只存当前设备的 `chrome.storage.local`,不随浏览器账号同步

### 📺 B 站动态聚合(免登录配置)

- 复用浏览器里 **B 站的真实登录态**,无需粘贴 Cookie:后台 Service Worker 用 `credentials: 'include'` 拉取关注动态流
- 视频 / 直播 / 图文动态统一渲染,支持"只看订阅的 UP 主"筛选
- 后台定时刷新(`chrome.alarms`),有新动态时扩展图标**角标提醒**,打开新标签页自动清除
- 斗鱼 / 虎牙 / YouTube / X / 知乎已完成接口调研,列入路线图

### 🧩 十种小组件

启用停用、拖拽排序(带目标位高亮反馈)、三档尺寸,点击磁贴或 ⤢ 展开"应用级"详情面板:

| | 组件 | 亮点 | | 组件 | 亮点 |
| :-: | :-- | :-- | :-: | :-- | :-- |
| 🕐 | 时钟 | 世界时钟,**可多实例** | ⏳ | 倒计时 | 多事件、进度环 |
| 📅 | 日历 | 内置**农历**换算 | 💱 | 汇率 | er-api 实时,免 Key |
| ⛅ | 天气 | Open-Meteo 实时,免 Key | 💬 | 一言 | 分类/收藏,**可多实例** |
| ✅ | 待办 | 优先级 / 截止日期 | 🍅 | 番茄钟 | 专注计时 |
| 📝 | 备忘 | **Markdown** 渲染 | 🔥 | 打卡 | 习惯养成,连续天数统计 |

### 🖼️ 背景与外观

- 四种背景模式:**渐变光晕** / **纯色** / **自定义图片**(URL 或本地上传)/ **在线壁纸**
- 在线壁纸源均免 API Key:**Bing 每日一图**(默认,按天缓存)、**Lorem Picsum 随机美图**、**Wallhaven 高清**;失败自动逐级降级
- 液态玻璃深度定制:主题色、模糊、透明度、圆角、阴影、饱和度、布局宽度……
- 深色 / 浅色 / 跟随系统;压暗与模糊可调,保证玻璃面板上的文字可读性
- 图标快捷入口九宫格:增删改、拖拽排序、自定义图标

### ⚙️ 其他

- 全部配置走 `chrome.storage.sync` **随浏览器账号同步**;大文件(上传背景图、壁纸缓存)走 `storage.local`
- 设置支持**导入 / 导出**,换机无忧
- 固定扩展 ID:`oihbcfgganjamihpjdmjbpdfjgjblgec`(manifest `key`)

---

## 🚀 安装使用

`dist/` 是完整自包含的扩展,**不依赖开发服务器**,构建一次长期可用。

```bash
npm install     # 仅首次
npm run build   # 产物输出到 dist/
```

1. 打开 `chrome://extensions`(Edge 为 `edge://extensions`)
2. 打开右上角 **开发者模式**
3. 点击 **加载已解压的扩展程序** → 选择项目的 `dist/` 目录
4. 新开一个标签页即用,右上角 ⚙ 进入设置 🎉

> [!TIP]
> - 装在日常已登录 B 站的浏览器里,动态功能开箱即用
> - 请勿移动或删除 `dist/` 目录(解压扩展指向该文件夹)
> - 改代码后重新 `npm run build`,再到扩展页点「重新加载」即可更新

## 🛠️ 开发调试

```bash
npm run dev        # http://localhost:5173/newtab.html 热更新调 UI
npm run typecheck  # TypeScript 类型检查
```

> [!NOTE]
> dev 模式跑在普通网页里:`chrome.*` API 不可用(存储自动回退 localStorage),B 站动态 / Bing 壁纸等受 CORS 限制的能力会自动降级为示例数据 / 随机美图。验证完整功能请用「加载已解压」方式。

---

## 📁 目录结构

```
聚合标签页/
├─ public/
│  ├─ manifest.json          # MV3 清单(含 key、权限、host_permissions)
│  └─ icons/                 # 占位图标(scripts/gen-icons.mjs 生成)
├─ scripts/
│  ├─ gen-icons.mjs          # 无依赖 PNG 图标生成器
│  └─ gen-key.mjs            # 生成固定扩展 key / ID
├─ newtab.html / options.html
├─ src/
│  ├─ background/index.ts    # 后台 SW:B站接口代理 + alarms + 消息通道
│  ├─ lib/
│  │  ├─ types.ts            # 全量配置 + B站 / 背景类型
│  │  ├─ defaults.ts         # 默认配置
│  │  ├─ storage.ts          # 同步存储(sync + localStorage 回退 + 导入导出)
│  │  ├─ localStore.ts       # 本地存储(上传图 / 壁纸缓存)
│  │  ├─ useConfig.ts        # 配置加载 + 跨页面订阅 Hook
│  │  ├─ wallpaper.ts        # 在线壁纸源与解析
│  │  ├─ ai/                 # AI 统一网关(chat 流式 / embed / image / tts)
│  │  ├─ feeds/              # 多平台订阅流抽象
│  │  └─ bili/client.ts      # 页面侧 → background 的 B站消息客户端
│  ├─ newtab/
│  │  └─ components/         # TopBar / AISearchBar / ShortcutsGrid /
│  │                         # BiliFeed / WidgetsArea / widgets/* …
│  ├─ options/               # 设置页
│  └─ styles/                # theme.css(变量) + global.css(液态玻璃)
└─ vite.config.ts            # 多页 + 固定名 background.js 构建
```

---

## 🔍 关键设计

<details>
<summary><b>AI 接入 —— OpenAI 兼容网关</b></summary>

每个 `AIProvider` 是一组 OpenAI 兼容端点与设备本地 API Key，其下登记若干 `AIModel`。网页搜索不依赖模型；模型只生成可选扩展词和基于当前可见结果的流式总结。调用逻辑见 `src/lib/ai/gateway.ts` 与 `src/lib/search/`。

</details>

<details>
<summary><b>背景系统 —— 四种模式与自动降级</b></summary>

`gradient`(渐变光晕)/ `solid`(纯色)/ `image`(URL 或本地上传)/ `api`(在线壁纸)。在线源解析见 `src/lib/wallpaper.ts`:Bing 按天缓存,随机源按时间间隔刷新;解析失败(如 dev 页 CORS)自动降级到随机美图,再不行回退渐变。新标签右下角 `⟳` 一键换图。

</details>

<details>
<summary><b>B 站动态 —— 复用浏览器登录态</b></summary>

background 用 `credentials: 'include'` 调用 `x/web-interface/nav`(登录态)与 `x/polymer/web-dynamic/v1/feed/all`(关注动态流),自动携带浏览器中的 B 站 Cookie。归一化解析为统一的 `BiliUpdate[]` 渲染,状态芯片提示 `已接入 / 未登录 / 接口受限 / 示例数据`。

**已知风险**:B 站 web 接口有风控,个别情况 `feed/all` 需 WBI 签名或 Referer 头(`code=-352/-412`)。当前为纯 Cookie 方案;若遇到该错误码,可补 WBI 签名或用 `declarativeNetRequest` 注入 Referer。

</details>

---

## 🗺️ 路线图

- [x] 组件多实例(时钟 / 一言)与三档尺寸
- [ ] 快捷入口分组
- [ ] 斗鱼 / 虎牙 / YouTube / X / 知乎订阅流接入
- [ ] B 站「我的关注直播」独立面板、动态详情内嵌
- [x] 结果优先的多引擎网页搜索、分页、AI 总结和引用来源
- [ ] 纯模型问答独立模式;向量 / 生图 / TTS 落地调用
- [ ] 安全:收紧 `host_permissions`(自定义 AI 端点改用 `optional_host_permissions` 运行时申请)

## 📝 备注

- 图标为程序生成的占位图,可替换 `public/icons/*.png`
- `host_permissions` 暂为 `<all_urls>`(便于任意 AI 端点 / 抓取),安装时会提示相应权限
- 若将来上架 Chrome Web Store,请**移除 manifest 的 `key` 字段**(商店会重新分配 ID)

## 🔒 隐私

无数据采集、无统计埋点。API Key 与全部个人配置仅存于浏览器本地 / 账号同步存储;订阅动态直接从对应平台官方接口获取,不经过任何第三方服务器。
