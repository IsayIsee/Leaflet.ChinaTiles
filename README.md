# Leaflet.ChinaTiles

一个精简、可自维护的 Leaflet 中国地图瓦片源插件，支持高德地图、腾讯地图、天地图、百度地图。

与 [Leaflet.ChineseTmsProviders](https://github.com/htoooth/Leaflet.ChineseTmsProviders) 相比，本插件除了提供开箱即用的瓦片源配置外，还内置了坐标系转换工具（BD-09 / GCJ-02 / WGS-84 互转）、瓦片级别探测工具和缩放级别显示控件，方便在国内多图商坐标系之间做定位对比和调试。

## 目录结构

```
Leaflet.ChinaTiles/
├── src/                       # 插件源码
│   ├── Leaflet.ChinaTiles.js  # 核心插件（瓦片源、CRS、坐标转换、探测、控件）
│   └── map-source-switcher.js # 地图源切换控件
├── vendor/                    # 本地化的第三方运行依赖（见 vendor/README.md）
│   ├── leaflet/               # Leaflet 1.9.4（js / css / images）
│   ├── proj4/                 # Proj4js 2.9.0
│   └── proj4leaflet/          # Proj4Leaflet 1.0.2
├── examples/
│   └── index.html             # 四图源对比示例页
├── tests/                     # 无头浏览器端到端测试（见 tests/README.md）
│   ├── run_tests.py
│   ├── plugin_test.html
│   └── README.md
├── docs/
│   └── adr/                   # 架构决策记录
│       └── ADR-001-gps-leaflet-migration.md
├── CHANGELOG.md               # 修改日志
├── LICENSE                    # GNU AGPL v3.0 许可
└── tmp/                       # 本地临时文件（不纳入版本管理）
```

## Usage

直接在 HTML 中通过 `<script>` 标签引入（未发布到 npm）。项目已把运行依赖本地化到 `vendor/`，离线或受限网络环境也可使用：

```html
<!-- 先引入 Leaflet（>= 1.0） -->
<link rel="stylesheet" href="vendor/leaflet/leaflet.css" />
<script src="vendor/leaflet/leaflet.min.js"></script>

<!-- 百度地图需要 proj4 + proj4leaflet（不引入则只能使用高德/腾讯/天地图） -->
<script src="vendor/proj4/proj4.js"></script>
<script src="vendor/proj4leaflet/proj4leaflet.js"></script>

<!-- 最后引入本插件 -->
<script src="src/Leaflet.ChinaTiles.js"></script>
```

> 也可以改为从 CDN 引入 Leaflet / proj4 / proj4leaflet，只要保证引入顺序正确即可。

**基本调用方式：**

```js
L.tileLayer.chinaProvider('AMap.Normal').addTo(map);
```

## Example

### 高德地图

```js
var map = L.map('map', { crs: L.CRS.EPSG3857 }).setView([39.9, 116.4], 10);
L.tileLayer.chinaProvider('AMap.Normal', { maxZoom: 20 }).addTo(map);
```

### 腾讯地图

```js
var map = L.map('map', { crs: L.CRS.EPSG3857 }).setView([39.9, 116.4], 10);
L.tileLayer.chinaProvider('Tencent.Normal', { maxZoom: 20 }).addTo(map);
```

### 天地图（需要 key）

```js
var map = L.map('map', { crs: L.CRS.EPSG3857 }).setView([39.9, 116.4], 10);
L.tileLayer.chinaProvider('TianDiTu.Normal.Map', {
    key: '你申请的天地图key',
    maxZoom: 18,
    minZoom: 5
}).addTo(map);
// 注记层叠加在底图之上
L.tileLayer.chinaProvider('TianDiTu.Normal.Annotion', {
    key: '你申请的天地图key',
    maxZoom: 18,
    minZoom: 5
}).addTo(map);
```

### 百度地图（需要 proj4 + proj4leaflet + 专用 CRS）

```html
<!-- 必须在 src/Leaflet.ChinaTiles.js 之前引入 proj4 和 proj4leaflet -->
<script src="vendor/proj4/proj4.js"></script>
<script src="vendor/proj4leaflet/proj4leaflet.js"></script>
<script src="src/Leaflet.ChinaTiles.js"></script>
```

```js
// 百度地图必须使用 L.CRS.Baidu，不能和高德/天地图共用同一个 EPSG3857 的 map 实例
var map = L.map('map', { crs: L.CRS.Baidu }).setView([39.9, 116.4], 10);
L.tileLayer.chinaProvider('Baidu.Normal').addTo(map);
```

> **合规提示**：与高德/腾讯相同，`Baidu.Normal` 直接调用百度网页端内部瓦片地址，未经百度地图开放平台 `ak` 鉴权，不属于官方支持的合规接入方式，存在被限制/封锁的风险。正式/商用产品请改用百度地图开放平台官方 API。

> 完整可运行的示例页面见 [`examples/index.html`](examples/index.html)，包含四图（高德/腾讯/天地图/百度）Tab 切换、坐标打点对比、瓦片级别探测、缩放级别显示等交互功能。
>
> 本地运行方式（在项目根目录执行，然后访问 <http://localhost:8080/examples/>）：
>
> ```bash
> python3 -m http.server 8080
> ```

<a name="providers"></a>
## Providers

目前支持的瓦片源：

* AMap（高德）
    * AMap.Normal — 包含注记
    * AMap.Satellite — 卫星图（不含注记）
* Tencent（腾讯）
    * Tencent.Normal — 包含注记
* TianDiTu（天地图）
    * TianDiTu.Normal.Map — 底图
    * TianDiTu.Normal.Annotion — 注记
    * TianDiTu.Satellite.Map — 卫星图
* Baidu（百度）
    * Baidu.Normal — 包含注记

## Options

### 通用选项

所有 provider 都支持传入 Leaflet 标准 `L.TileLayer` 选项：

```js
L.tileLayer.chinaProvider('AMap.Normal', {
    maxZoom: 20,
    minZoom: 3,
    maxNativeZoom: 18
}).addTo(map);
```

### key（天地图）

天地图要求传入 key，请前往 [国家地理信息公共服务平台](https://www.tianditu.gov.cn/) 申请开发者账号。本插件不内置任何测试 key。

**基础用法（直接传入）：**

```js
L.tileLayer.chinaProvider('TianDiTu.Normal.Map', {
    key: '你申请的天地图key'
}).addTo(map);
```

**安全用法（keyLoader 回调）：**

为避免 key 明文出现在源码中（容易被复制、搜索引擎抓取或误提交到 Git），建议通过 `keyLoader` 在运行时从后端获取：

```js
L.tileLayer.chinaProvider('TianDiTu.Normal.Map', {
    keyLoader: function (callback) {
        // 从后端端点获取 key，利用已有的登录态做鉴权
        fetch('/api/tianditu-key', { credentials: 'include' })
            .then(function (res) { return res.text(); })
            .then(function (k) { callback(k); })
            .catch(function () { callback(null); });           // 失败时传 null，避免地图白屏
    }
}).addTo(map);
```

`keyLoader` 在图层初始化时调用一次，结果缓存到图层内部不可枚举属性，后续瓦片请求直接复用；重复回调时仅采用第一次的有效 key。两个选项不能同时使用——传了 `key` 的优先级高于 `keyLoader`。

> **安全说明**：天地图服务端要求 key 作为 URL 查询参数（`tk=xxx`）传输，浏览器 Network 面板以及图层内部的瓦片 URL（`layer._url`）中不可避免会包含 key。本插件在代码层面做了以下降低泄露风险的处理：(1) key 不进入 `layer.options`，降低配置被日志/序列化泄露的风险；(2) `keyLoader` 让 key 不出现在源码中，支持从后端按需获取；(3) 图层实例另存脱敏副本 `_chinaKeyMasked`（如 `abcd***yz`）供调试使用，不直接输出完整 key。

### 百度地图专用选项

使用百度地图时需注意以下两点，缺一不可：

1. **引入依赖**：必须在 `Leaflet.ChinaTiles.js` 之前引入 `proj4.js` 和 `proj4leaflet.js`
2. **专用 CRS**：地图实例必须使用 `L.CRS.Baidu`，不能使用默认的 `L.CRS.EPSG3857`

原因是百度地图使用的椭球参数（长半轴 a=6378206）和瓦片原点定义与标准 Web 墨卡托不同，简化公式计算会导致瓦片请求坐标完全对不上，显示空白。

## 坐标系转换工具

`L.ChinaCRSTransform` 提供 6 种坐标互转方法，返回 `{ lng, lat }` 对象：

```js
// BD-09（百度）→ GCJ-02（高德/腾讯）
var gcj = L.ChinaCRSTransform.bd09ToGcj02(116.404, 39.915);

// GCJ-02 → BD-09
var bd = L.ChinaCRSTransform.gcj02ToBd09(116.397, 39.908);

// GCJ-02 → WGS-84（天地图/GPS 原始坐标，近似逆向，有精度损耗）
var wgs = L.ChinaCRSTransform.gcj02ToWgs84(116.397, 39.908);

// WGS-84 → GCJ-02
var gcj = L.ChinaCRSTransform.wgs84ToGcj02(116.391, 39.913);

// BD-09 → WGS-84（经 GCJ-02 中转）
var wgs = L.ChinaCRSTransform.bd09ToWgs84(116.404, 39.915);

// WGS-84 → BD-09（经 GCJ-02 中转）
var bd = L.ChinaCRSTransform.wgs84ToBd09(116.391, 39.913);
```

> **精度说明**：GCJ-02 → WGS-84 的转换是"近似逆向"（国测局未公开精确逆运算），本身存在精度损耗。BD-09 ↔ WGS-84 经过 GCJ-02 中转，累积误差更大，这是国内地图生态本身的限制。

## 瓦片级别探测

`L.ChinaTiles.probeZoom()` 在指定坐标上逐级探测各图源的瓦片可用情况：

```js
L.ChinaTiles.probeZoom(map, { lat: 39.9, lng: 116.4 }, 'AMap.Normal', {}, 10, 20)
    .then(function (results) {
        var maxOk = L.ChinaTiles.getMaxOkZoom(results);
        console.log('最高可用级别:', maxOk);
        results.forEach(function (r) {
            console.log('z=' + r.z, r.ok ? '✓' : '✗ ' + (r.reason || ''));
        });
    });
```

> **局限**：部分图商在无数据的级别会返回 HTTP 200 的空白占位图而非 404，探测工具的 `Image.onload` 无法区分这种情况（浏览器跨域限制），建议对探测结果的最高级别做人工目视复核。

## 缩放级别显示控件

在地图角落实时显示当前缩放级别，方便调试 `maxNativeZoom` 设置：

```js
L.control.zoomIndicator({ position: 'topleft' }).addTo(map);
// 左上角显示: "当前缩放: 16 级"
```

## 方向箭头绘制工具

`L.polylineDecorator(polyline, pathPoints, options)` 沿折线路线均匀绘制方向箭头（▶），自动适应角度。用于轨迹页面的行进方向指示。

```js
// path_points 格式: [[lat, lng], [lat, lng], ...]
var pl = L.polyline(path_points, { color: 'blue', weight: 6 }).addTo(map);
var arrows = L.polylineDecorator(pl, path_points, {
    color: '#fff',        // 箭头颜色，默认 #fff
    pane: 'arrowPane',    // 可选自定义 pane（需先 map.createPane）
    pixelInterval: 40     // 基准箭头间距（像素），默认 40，放大时自动增大间距
});
arrows.addTo(map);
```

> 注意：切换地图源（坐标系变化）时需要清除旧箭头并重新调用。

## 坐标系转换辅助函数

`L.CRSCoordHelper` 自动根据当前地图源选择正确的坐标转换，避免每个页面重复编写 `if (activeKey === 'Baidu') ... else if (activeKey === 'TianDiTu') ...` 样板代码。

```js
// 1. 注册 sourceSwitcher（必须，否则无法获知当前地图源）
L.CRSCoordHelper.setSwitcher(sourceSwitcher);

// 2. 后端 GCJ-02 → 当前地图 CRS（高德/腾讯直接返回，百度→BD-09，天地图→WGS-84）
var c = L.CRSCoordHelper.gcj02(116.397, 39.908);
L.marker([c.lat, c.lng]).addTo(map);

// 3. 天地图 API 的 WGS-84 → 当前地图 CRS（天地图直接返回，其他→GCJ-02，百度→BD-09）
var c = L.CRSCoordHelper.wgs84(116.391, 39.913);
L.marker([c.lat, c.lng]).addTo(map);
```

> **关键**：`setSwitcher()` 必须在 sourceSwitcher 创建后立即调用，否则 `_activeKey` 为 null，百度和天地图的坐标转换会跳过，导致标记点偏移。切换地图源后 `sourceSwitcher.getActiveKey()` 已更新，无需重新注册。

## 地图源切换控件

`src/map-source-switcher.js` 提供左上角地图源下拉切换控件，支持高德 / 腾讯 / 天地图 / 百度，选择结果通过 `localStorage` 持久化。切换百度与其他图源时会自动重建地图实例（因 CRS 不同），并完成中心点坐标转换。

需在 `Leaflet.ChinaTiles.js` 之后引入：

```html
<script src="src/Leaflet.ChinaTiles.js"></script>
<script src="src/map-source-switcher.js"></script>
```

```js
var switcher = L.control.mapSourceSwitcher({
    // 天地图 key：直接传 tiandituKey，或通过 tiandituKeyLoader 运行时获取
    tiandituKeyLoader: function (callback) {
        fetch('/api/tianditu-key')
            .then(function (r) { return r.text(); })
            .then(function (k) { callback(k); });
    },
    onMapRecreate: function (newMap) { map = newMap; redraw(); },   // 百度 ↔ 非百度切换时回调（必重建 map）
    onSourceChange: function (map) { redraw(); }                    // 非百度之间切换时回调（仅换图层）
}).addTo(map);

// 可选：让 L.CRSCoordHelper 感知当前地图源
L.CRSCoordHelper.setSwitcher(switcher);
```

常用方法：`switchTo(key)`、`getActiveKey()`、`getMap()`、`toMapCoords(gcjLng, gcjLat)`（后端 GCJ-02 → 当前地图原生坐标）。

> **注意**：在百度与其他图源之间切换时会重建地图实例（`L.CRS.Baidu` ↔ `L.CRS.EPSG3857`）。原地图配置项（`minZoom`、`maxZoom`、`zoomControl`、`maxBounds` 等）会尽量保留，默认缩放/版权控件会重新创建；但自定义图层和自定义控件不会自动迁移，请在 `onMapRecreate` 回调中重新添加，并重新绑定所需事件。

## Important Notes

1. **高德 / 腾讯 / 百度**：本插件直接调用其网页端内部瓦片地址，不经过官方开放平台 Key / ak 鉴权。这不是官方支持的合规接入方式，存在被随时限制/封锁的风险，也可能违反各厂商的服务条款。正式对外产品请改用各厂商官方 API + Key（高德开放平台、腾讯位置服务、百度地图开放平台）。

2. **百度卫星图**：百度卫星图使用 `starpic` 接口（与矢量图格式不同），暂未纳入本插件。

3. **自维护设计**：本插件将所有瓦片源配置集中在 `Providers` 对象中，如果接口地址发生变化，直接修改对应的 `url` 模板即可，无需等待第三方仓库更新。

## 测试

项目包含基于 Playwright + Chromium 无头浏览器的端到端测试，覆盖坐标转换、Provider/key 安全、地图源切换、方向箭头、探测工具和示例页，详见 [tests/README.md](tests/README.md)。

```bash
# 准备临时环境（tmp/ 已被 gitignore）
uv venv tmp/.venv
uv pip install --python tmp/.venv/bin/python playwright
PLAYWRIGHT_BROWSERS_PATH="$PWD/tmp/.pw-browsers" tmp/.venv/bin/playwright install chromium

# 运行测试
PLAYWRIGHT_BROWSERS_PATH="$PWD/tmp/.pw-browsers" tmp/.venv/bin/python tests/run_tests.py
```

> 国内网络可使用 PyPI / Playwright 镜像，命令见 [tests/README.md](tests/README.md)。测试会拦截所有外部瓦片请求，不依赖真实图商网络和天地图 key。

## 文档

- [CHANGELOG.md](CHANGELOG.md) — 修改日志
- [tests/README.md](tests/README.md) — 测试说明
- [docs/adr/ADR-001-gps-leaflet-migration.md](docs/adr/ADR-001-gps-leaflet-migration.md) — GPS 模块从高德 AMap 迁移到 Leaflet + ChinaTiles 的架构决策记录
- [vendor/README.md](vendor/README.md) — 第三方依赖版本与许可说明

## License

本项目采用 **GNU Affero General Public License v3.0（AGPL-3.0）** 许可，详见 [LICENSE](LICENSE)。

- 允许个人、企业等以任何目的使用、修改和分发本项目（包括商业用途）；
- 分发修改后的作品时，必须以 AGPL-3.0 开源其完整源码；
- 通过网络向用户提供服务（如 SaaS、Web 服务）时，也必须向用户开放修改后的完整源码。

> 若需要闭源商用或无法接受 AGPL 的源码公开义务，需另行取得版权所有者的**书面商业授权**（商业授权协议由双方线下签署，不在本仓库内提供）：
>
> - 联系人：Zhan Kui
> - 邮箱：solin.zhan@gmail.com
>
> 未取得书面商业授权前，不得以闭源方式使用或分发本项目。商业授权仅覆盖本项目原创部分（`src/` 及文档）；`vendor/` 下的 Leaflet、Proj4js、Proj4Leaflet 仍遵循其各自的宽松型许可（BSD-2-Clause / MIT），闭源分发时保留其版权与许可声明即可，与商业授权不冲突。

## About

本插件参考了 [htoooth/Leaflet.ChineseTmsProviders](https://github.com/htoooth/Leaflet.ChineseTmsProviders) 的 Provider 设计思路，在此基础上扩展了百度专用 CRS、坐标系转换、瓦片级别探测等国内多图商对比场景的实用工具。

本项目为独立项目，与 Leaflet 官方项目无隶属或背书关系；"Leaflet" 名称仅用于说明本插件所依赖的基础库。
