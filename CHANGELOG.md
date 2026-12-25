# 修改日志

本项目修改日志。历史条目整理自开发过程文档。

## 2026-12-25

### chore: 项目结构整理

- 从开发目录整理为独立项目：源码移至 `src/`，第三方运行依赖本地化至 `vendor/`，示例页移至 `examples/`，ADR 移至 `docs/adr/`
- 新增 `README.md`（补充目录结构、地图源切换控件、文档与许可章节）、`LICENSE`（GNU AGPL-3.0）、`package.json`、`.gitignore`、`.editorconfig`
- 重建示例页 `examples/index.html`，改为引用本地 `vendor/` 与 `src/` 资源
- 补充 `vendor/leaflet/leaflet.css` 及图标资源，示例页可完全离线运行
- 公开前脱敏：移除公司标识、内部接口路径与 ADR 中的业务敏感信息，示例坐标改为中性坐标，补充第三方库许可文本
- README 新增商业授权联系方式说明（商业授权协议由双方线下签署，不在仓库内公开）
- 发布前审查修正：同步源码注释与实现（箭头工具返回值、CoordHelper 示例参数），补充源码 AGPL 版权声明头，修正 ADR 过时表述
- 补充百度地图非官方接入风险提示（与高德/腾讯同级）

### fix: 代码审查修复

- 消除地图源切换异步竞态，取消过期的百度初始化重建
- 百度 ↔ 非百度切换重建地图时保留原地图配置选项，移除对 Leaflet 私有属性 `_controlCorners` 的依赖
- 加固 `keyLoader`：重复回调仅采用首次有效 key，避免重复定义不可配置属性报错；修正 key 安全说明
- 方向箭头改用 DOM API 渲染，避免颜色参数拼接进 `innerHTML`
- `localStorage` 读写增加异常保护，兼容隐私模式 / 存储禁用
- `switchTo` 拒绝未注册地图源，不再回退到第一个图源
- 示例页坐标输入改为严格数值与范围校验
- 新增 `tests/` 无头浏览器端到端测试脚本与测试说明

## 2026-07-31

### docs: README 重构与安全说明补充

- 补充 `L.polylineDecorator` 方向箭头绘制工具、`L.CRSCoordHelper` 坐标系转换辅助函数、`map-source-switcher.js` 切换控件文档

### feat: 坐标系转换辅助函数

- 新增 `L.CRSCoordHelper`：根据 `sourceSwitcher.getActiveKey()` 自动选择 GCJ-02 / WGS-84 → 当前地图 CRS 的转换

### feat: 方向箭头绘制工具

- 新增 `L.polylineDecorator(polyline, pathPoints, options)`：沿折线均匀绘制 SVG 方向箭头，支持颜色、pane、间距等选项

### feat: 地图源切换控件

- 新增 `map-source-switcher.js`：左上角下拉菜单切换高德/腾讯/天地图/百度，`localStorage` 持久化
- 百度 ↔ 非百度切换时自动重建地图实例（`L.CRS.Baidu` ↔ `L.CRS.EPSG3857`）并转换视野中心坐标
- 支持 `tiandituKeyLoader` 运行时获取天地图 key

## 2026-07-13

### docs: 新增 ADR-001

- 记录 GPS 模块从高德 AMap 迁移到 Leaflet + ChinaTiles 的背景、决策、后果与影响范围

## 2026-07-10

### feat: 多地图源对比测试页

- 四图（高德/腾讯/天地图/百度）Tab 切换、跨图源坐标打点、瓦片级别探测结果展示

## 2026-07-09

### feat: 天地图 key 安全防护

新增三层 key 安全机制，降低明文 key 在代码层面的泄露风险：

- **extractKey()** — 初始化时将 key 从 options 副本中剥离，阻止 key 进入
  Leaflet 的 `this.options` 公开属性（避免 `console.log`/`JSON.stringify` 泄露）
- **setKeySecurely()** — 用 `Object.defineProperty` 将真实 key 和脱敏 key
  （如 `abcd***yz`）挂为不可枚举属性 `_chinaKey` / `_chinaKeyMasked`
- **keyLoader 回调** — 新增 `{ keyLoader: function(cb) { ... } }` 选项，
  支持从后端端点运行时获取 key，源码中不出现明文，结果缓存复用
- **URL 注入优化** — key 在初始化阶段直接注入 URL 模板，不依赖 Leaflet
  的 `{key}` 占位符运行时替换，且不污染全局共享的 `providerConf.url`

### fix: gcj02ToWgs84 精度提升

将 GCJ-02 → WGS-84 逆转换从单次近似改为多次迭代逼近：

- 用正向公式算出偏移量，反推近似 WGS-84 值，反复迭代收敛
- 国内区域精度从 ~5-10 米提升到 ~1-2 米

### perf: resolutions 计算优化

百度 CRS 的 resolutions 数组改用 `res[i] = res[i - 1] / 2` 递推，
替代每次 `Math.pow(2, 18 - i)` 调用，避免重复计算。

### refactor: 常量规范化

坐标系转换模块的自定义 `PI` 常量改为 `Math.PI`。

### fix: 测试页面 Tab 切换稳定性

`invalidateSize` 改用 `map.whenReady()`（Leaflet 1.6+）替代
`setTimeout(50)`，避免隐藏容器中 Leaflet 读取到零尺寸的竞态问题。

### feat: 测试页面探测结果增强

瓦片级别探测结果区分"加载失败"和"请求超时"两种错误：

- 超时项单独显示 `✗⏱`（橙色下划线），普通失败显示 `✗`（红色）
- 每个 provider 结果中标注是否含超时项
- 新增 CSS 类 `.probe-ok` / `.probe-fail` / `.probe-timeout`

### docs: 完善注释

补充各模块注释：

- **百度 CRS（§1）** — 拆解为三个独立问题（椭球参数/原点定义/Y 轴方向），
  每项附数据对比和后果说明
- **坐标系转换（§4）** — 新增"为什么需要这些转换"三图商对比、
  6 个方法逐个标注输入输出、所有 magic number 加物理含义注释
- **瓦片探测（§5）** — 新增"为什么无法区分空白占位图"三层技术解释
  （跨域策略/图片尺寸/CORS 头），四个辅助函数全部加 JSDoc
- **测试页面** — 四段地图初始化函数、跨图打点 5 步流程、
  探测参数坐标系匹配等关键逻辑加完整注释

### docs: README 更新

Options 章节新增 `keyLoader` 安全用法示例和安全说明，
补充 key 传输层限制说明。

### feat: 腾讯地图支持

- 新增 `Tencent.Normal` provider（GCJ-02 + TMS 编号，`tms: true`）

### feat: 百度地图支持

- 新增 `L.CRS.Baidu`（懒加载，依赖 proj4 + proj4leaflet）与 `Baidu.Normal` provider
