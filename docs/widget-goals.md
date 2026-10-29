# 小组件"独立应用级"完善目标（主模型统筹）

目标：把每个小组件从"占位磁贴"升级为**独立应用级**功能。每个组件包含两层：

- **展示信息（Tile）**：磁贴上一眼可见的核心信息，需适配小/中/大三种尺寸。
- **详细信息（Panel）**：点击 ⤢ 展开的详情弹窗，承载完整的"应用级"交互。

## 统一架构（已由主模型搭好）

- 每个组件是自包含模块：`src/newtab/components/widgets/<type>/index.tsx` + `<type>.css`。
- 模块导出 `Tile(props)` 与 `Panel(props)`，props 为 `WidgetRenderProps`（见 `widgets/kit.ts`）：
  `instance` / `config` / `update` / `setSettings(patch)` / `expand?()`。
- 持久化：
  - 小的私有偏好 → `setSettings({...})`，读用 `widgetSettings(instance, DEFAULTS)`（走 sync，需精简）。
  - 较大/易变数据（缓存、历史、收藏、多条记录）→ `@/lib/localStore` 的 `localGet/localSet`（走 local，配额大）。
  - 已在全局 config 的共享数据（todos / memo / weather / rate / countdown）保持原位。
- 样式：新增样式写进 `<type>.css`，类名前缀 `wx-<type>-`；复用液态玻璃 token 与既有类
  （`.tile .tile-head .faint .lg .we-body .we-center .we-clock .set-field .set-btn .set-mini .chip-toggle .row .we-muted`）。
- 只用免 Key、CORS 友好的接口；失败要优雅降级并可重试；不新增 npm 依赖。
- 目录元数据（`catalog.ts`）：`multi` 声明该类型可添加多实例（私有偏好独立，如时钟/一言）；
  `tapExpand` 声明磁贴无易误触交互、非编辑态点击磁贴任意空白即展开（时钟/倒计时/汇率；日历/天气在磁贴内自行处理）。

## 各组件目标

### 🕐 时钟 clock
- Tile：12/24 小时切换、可选显示秒、日期与星期；可显示一个附加时区标签。
- Panel：世界时钟——可添加/删除多个时区并实时走时；模拟表盘 + 数字并存；显示当年第几周/第几天。
- 偏好：时制、是否显示秒、时区列表。

### 📅 日历 calendar
- Tile：今日大号日期 + 月份 + 星期；可显示农历/今日待办数。
- Panel：可翻月月视图（已具备）+ 农历与节气（本地推算，免接口）+ 每日便签（localStore，标记有备注的日子）+ 跳转到指定日期。

### ⛅ 天气 weather（可改 `src/lib/weather.ts`）
- Tile：温度、图标、城市、体感/最高最低；单位 °C/°F 切换。
- Panel：当前详情（体感、湿度、风、气压、日出日落、UV）+ 未来 24h 逐时 + 7 日预报 + 空气质量（Open-Meteo air-quality，免 Key）+ 城市搜索。
- 扩展 weather.ts：新增字段/函数，**不破坏**现有导出签名。

### ✅ 待办 todo
- Tile：清单 + 快速增删勾选 + 剩余计数。
- Panel：任务管理——优先级、截止日期、标签、过滤（全部/未完成/已完成）、排序、清除已完成、进度条。
- 约束：`TodoItem` 类型固定为 `{id,text,done}`（types.ts 不可改），扩展字段存 localStore/instance.settings 的旁挂结构（按 todo id 关联）。

### 📝 备忘 memo
- Tile：便签预览/快速编辑（保持写入 config.memo）。
- Panel：多便签（localStore）+ Markdown 精简预览/清单 + 字数统计 + 最近编辑 + 置顶。

### ⏳ 倒计时 countdown
- Tile：主事件大号天数 + 进度环。
- Panel：多事件管理（增删改，标题/日期/emoji/颜色）、按最近排序、过去的事件正计时、临近事件精确到时分秒；主事件回写 config.countdown 保持兼容。

### 💱 汇率 rate（可改 `src/lib/rate.ts`）
- Tile：基准 → 目标清单（已具备）+ 更新时间。
- Panel：换算器——金额输入、一键互换基准、任意增删币种、更多货币；扩展 rate.ts 的货币表，保持 `fetchRates` 签名。

### 💬 一言 hitokoto
- Tile：句子 + 出处 + 换一句 + 复制。
- Panel：分类选择（动画/游戏/文学/诗词/网易云…）、最近历史、收藏（localStore）、复制/分享、自动换一句间隔。

### 🔥 打卡 habit（已完成）
- Tile：今日完成 x/y + 每习惯一行快速打卡 + 连续天数 🔥；空状态引导新建。
- Panel：今日进度条 + 新建习惯（图标 + 名称）+ 每习惯近 14 天格子（点格子补打卡/取消）+ 连续/累计统计 + 重命名/删除。
- 持久化：全部走 localStore（`w:habit:data`），模块级缓存 + 订阅广播保证 Tile 与 Panel 同页实时同步。

### 🍅 番茄钟 pomodoro
- Tile：MM:SS、开始/暂停/重置、当前阶段（专注/休息）与轮数。
- Panel：可配置专注/短休/长休时长与轮数、自动开始下一段、完成提示（页面提示 + 可选 WebAudio 提示音）、当日完成数统计（localStore）、任务标签；用起始时间戳持久化以跨标签页续走。

## 验收标准（主模型）

1. `npm run build`（tsc 严格 + vite）通过，无类型错误、无未用导入。
2. 只改各自 `widgets/<type>/` 文件夹（天气/汇率可加改各自 lib）；共享文件未被改动。
3. Tile 在小/中/大尺寸下不溢出、不错位；Panel 交互可用、失败可重试；偏好持久化生效。
4. 视觉符合液态玻璃深色主题。
