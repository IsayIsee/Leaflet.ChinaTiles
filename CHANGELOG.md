# 修改日志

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

将 GCJ-02 → WGS-84 逆转换从单次近似改为两次迭代逼近：

- 第 1 次迭代：用正向公式算出偏移量，反推近似 WGS-84 值
- 第 2 次迭代：将近似值代入正向公式再算偏移量，取两次平均收敛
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
