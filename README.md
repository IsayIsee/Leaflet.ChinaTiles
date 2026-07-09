# Leaflet.ChinaTiles

一个精简、可自维护的 Leaflet 中国地图瓦片源插件，支持高德地图、腾讯地图、天地图、百度地图。

与 [Leaflet.ChineseTmsProviders](https://github.com/htoooth/Leaflet.ChineseTmsProviders) 相比，本插件除了提供开箱即用的瓦片源配置外，还内置了坐标系转换工具（BD-09 / GCJ-02 / WGS-84 互转）、瓦片级别探测工具和缩放级别显示控件，方便在国内多图商坐标系之间做定位对比和调试。

## Usage

直接在 HTML 中通过 `<script>` 标签引入（未发布到 npm）：

```html
<!-- 先引入 Leaflet（>= 1.0） -->
<link rel="stylesheet" href="https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/leaflet.min.css" />
<script src="https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/leaflet.min.js"></script>

<!-- 百度地图需要 proj4 + proj4leaflet（不引入则只能使用高德/腾讯/天地图） -->
<script src="https://cdnjs.cloudflare.com/ajax/libs/proj4js/2.9.0/proj4.js"></script>
<script src="https://cdnjs.cloudflare.com/ajax/libs/proj4leaflet/1.0.2/proj4leaflet.js"></script>

<!-- 最后引入本插件 -->
<script src="Leaflet.ChinaTiles.js"></script>
```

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
<!-- 必须在 Leaflet.ChinaTiles.js 之前引入 proj4 和 proj4leaflet -->
<script src="https://cdnjs.cloudflare.com/ajax/libs/proj4js/2.9.0/proj4.js"></script>
<script src="https://cdnjs.cloudflare.com/ajax/libs/proj4leaflet/1.0.2/proj4leaflet.js"></script>
<script src="Leaflet.ChinaTiles.js"></script>
```

```js
// 百度地图必须使用 L.CRS.Baidu，不能和高德/天地图共用同一个 EPSG3857 的 map 实例
var map = L.map('map', { crs: L.CRS.Baidu }).setView([39.9, 116.4], 10);
L.tileLayer.chinaProvider('Baidu.Normal').addTo(map);
```

> 完整可运行的示例页面包含四图（高德/腾讯/天地图/百度）Tab 切换、坐标打点对比、瓦片级别探测等交互功能。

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

`keyLoader` 只在首次需要 key 时调用一次，结果缓存到图层内部不可枚举属性，后续瓦片请求直接复用。两个选项不能同时使用——传了 `key` 的优先级高于 `keyLoader`。

> **安全说明**：天地图服务端要求 key 作为 URL 查询参数（`tk=xxx`）传输，浏览器 Network 面板中流量不可避免。本插件在代码层面做了三重防护：(1) key 不进入 `layer.options`，避免 `console.log` / `JSON.stringify` 泄露；(2) `keyLoader` 让 key 根本不出现在源码中；(3) 错误信息中只输出脱敏 key（如 `abcd***yz`）。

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

## Important Notes

1. **高德 & 腾讯**：本插件直接调用其网页端内部瓦片地址，不经过官方开放平台 Key 鉴权。这不是官方支持的合规接入方式，存在被随时限制/封锁的风险。正式对外产品请改用各厂商官方 API。

2. **百度**：百度卫星图使用 `starpic` 接口（与矢量图格式不同），暂未纳入本插件。

3. **自维护设计**：本插件将所有瓦片源配置集中在 `Providers` 对象中，如果接口地址发生变化，直接修改对应的 `url` 模板即可，无需等待第三方仓库更新。

## About

本插件参考了 [htoooth/Leaflet.ChineseTmsProviders](https://github.com/htoooth/Leaflet.ChineseTmsProviders) 的 Provider 设计思路，在此基础上扩展了百度专用 CRS、坐标系转换、瓦片级别探测等国内多图商对比场景的实用工具。
