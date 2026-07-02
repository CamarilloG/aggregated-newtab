# 个人动态数据源扩展调研

本轮目标：斗鱼、虎牙、YouTube、X、知乎与现有 B 站统一纳入“个人动态”数据源体系；同步方式优先复用浏览器网页登录态，不要求用户在扩展里二次粘贴 Cookie。

## 总体结论

- B 站：已上线真实同步，继续作为参考适配器。
- 斗鱼 / 虎牙：官方开放平台偏直播业务合作、弹幕或小程序能力；当前已按手动订阅房间做直播状态同步。
- YouTube：官方 Data API 能管理 subscriptions，但需要 Google OAuth；当前已按网页登录态解析订阅页或手动频道页的 `ytInitialData`。
- X：官方 home timeline 需要 OAuth 用户授权；网页登录态内部接口通常还需要 csrf token 与内部 GraphQL/REST 参数，当前先做页面登录态探测与清晰降级。
- 知乎：已有开放平台 Bearer 鉴权文档，但更偏搜索/内容开放能力；个人关注流缺少稳定公开 API，当前先做关注页登录态探测与清晰降级。

## 平台记录

| 平台 | 当前状态 | 建议订阅标识 | 同步策略 |
| --- | --- | --- | --- |
| 哔哩哔哩 | 已接入 | UP 主 mid | `credentials: include` 调用 nav、feed/all、feed/space、followings。 |
| 斗鱼 | 已接入房间状态 | 房间号 / 主播 ID | `https://www.douyu.com/betard/{roomId}`，携带浏览器登录态，归一化为直播卡片。 |
| 虎牙 | 已接入房间状态 | 房间号 / 主播短链 | 请求房间页并解析 `TT_ROOM_DATA`，归一化为直播卡片。 |
| YouTube | 已接入订阅/频道解析 | Channel ID / `@handle` | 未配置频道时读 `/feed/subscriptions`；配置频道时读频道 `/videos` 页面并解析 `ytInitialData`。 |
| X | 登录态探测 | `@handle` / 用户 ID | 页面可访问性探测；完整时间线仍需 csrf token 与内部接口参数。 |
| 知乎 | 登录态探测 | 用户 token / 专栏 slug | 关注页可访问性探测；后续解析 `__INITIAL_STATE__`。 |

## 参考来源

- YouTube subscriptions: <https://developers.google.com/youtube/v3/docs/subscriptions/list>
- YouTube activities: <https://developers.google.com/youtube/v3/docs/activities/list>
- X timelines: <https://docs.x.com/x-api/posts/timelines/introduction>
- 斗鱼开放平台文档中心: <https://open.douyu.com/source>
- 虎牙开放平台 API 接入基础文档: <https://open.huya.com/index.php?m=Open&wiki=basis>
- 虎牙开放平台 API 列表: <https://dev.huya.com/docs/miniapp/dev/open/list/>
- 知乎开放平台 Bearer 鉴权说明: <https://developer.zhihu.com/docs?key=authorization>

## 后续适配顺序建议

1. 斗鱼 / 虎牙：数据形态最接近 B 站直播动态，先做开播状态和关注主播更新。
2. YouTube：订阅页 HTML 数据量较大，先支持手动 Channel ID 拉取上传动态，再尝试订阅页聚合。
3. 知乎：先按手动用户 token / 专栏 slug 拉取，再评估关注流。
4. X：最后接入，原因是 csrf、登录态内部接口和平台频率限制更敏感。
