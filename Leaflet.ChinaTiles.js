/*!
 * Leaflet.ChinaTiles
 * 一个精简、可自维护的 Leaflet 中国地图源插件
 * 支持: 高德地图(AMap)、天地图(TianDiTu)、百度地图(Baidu)
 *
 * 依赖:
 *   - Leaflet >= 1.0
 *   - 百度地图源需要额外引入 Proj4Leaflet
 *
 * 使用示例见文件末尾注释
 */
(function (factory) {
    if (typeof module === 'object' && module.exports) {
        module.exports = factory(require('leaflet'));
    } else if (typeof define === 'function' && define.amd) {
        define(['leaflet'], factory);
    } else if (typeof window !== 'undefined' && window.L) {
        factory(window.L);
    }
}(function (L) {
    'use strict';

    // =========================================================
    // 1. 百度地图专用坐标系(BD-09 墨卡托投影)
    //
    //    重要: 百度地图使用的椭球参数(长半轴 a=6378206,短半轴
    //    b=6356584.314245179)和标准 WGS84/EPSG:3857 不同,同时
    //    瓦片原点定义在坐标 (0,0),而不是标准 Web 墨卡托的左上角。
    //    这是社区反复验证过的实现方式,必须依赖 proj4 + proj4leaflet
    //    做精确的椭球投影计算,不能用简化公式替代——简化公式在
    //    椭球参数和原点定义上都会跟真实瓦片请求对不上,导致瓦片
    //    404 或者显示空白。
    //
    //    依赖: 必须在引入本文件之前先引入 proj4.js 和 proj4leaflet.js
    // =========================================================
    if (typeof L.Proj === 'undefined') {
        console.error('[Leaflet.ChinaTiles] 百度地图源需要 proj4 和 proj4leaflet 库,' +
            '请在引入本文件之前先引入:\n' +
            '  <script src="https://cdnjs.cloudflare.com/ajax/libs/proj4js/2.9.0/proj4.js"></script>\n' +
            '  <script src="https://cdnjs.cloudflare.com/ajax/libs/proj4leaflet/1.0.2/proj4leaflet.js"></script>');
    } else {
        L.CRS.Baidu = new L.Proj.CRS(
            'EPSG:900913',
            '+proj=merc +a=6378206 +b=6356584.314245179 +lat_ts=0.0 +lon_0=0.0 ' +
            '+x_0=0 +y_0=0 +k=1.0 +units=m +nadgrids=@null +wktext +no_defs',
            {
                resolutions: (function () {
                    var level = 19;
                    var res = [];
                    res[0] = Math.pow(2, 18);
                    for (var i = 1; i < level; i++) {
                        res[i] = Math.pow(2, 18 - i);
                    }
                    return res;
                })(),
                origin: [0, 0],
                bounds: L.bounds([20037508.342789244, 0], [0, 20037508.342789244])
            }
        );
    }

    // 百度瓦片图层: 有了上面精确定义的 CRS 之后,瓦片本身按标准
    // z/x/y 请求即可,不需要再手动翻转或偏移坐标。
    L.TileLayer.Baidu = L.TileLayer.extend({});

    // =========================================================
    // 2. Provider 配置表
    //    每个 provider 提供: url 模板、subdomains、attribution、crs(可选)
    // =========================================================
    var Providers = {

        // ---------- 高德地图 ----------
        // 说明: 直接调用高德网页端瓦片服务地址(非官方开放平台 Key 接入方式)。
        // 注意: 此方式未走高德官方开发者授权协议,仅建议个人/内部/非商用场景使用。
        // 商用请改用高德开放平台官方 Web 服务 API + 申请的 Key。
        'AMap.Normal': {
            url: 'https://webrd0{s}.is.autonavi.com/appmaptile?lang=zh_cn&size=1&scale=1&style=8&x={x}&y={y}&z={z}',
            options: {
                subdomains: '1234',
                attribution: '&copy; AutoNavi (高德地图)'
            }
        },
        'AMap.Satellite': {
            url: 'https://webst0{s}.is.autonavi.com/appmaptile?style=6&x={x}&y={y}&z={z}',
            options: {
                subdomains: '1234',
                attribution: '&copy; AutoNavi (高德地图) 卫星图'
            }
        },

        // ---------- 腾讯地图 ----------
        // 说明: 腾讯地图坐标系同样是 GCJ-02(和高德一致),可以直接用标准
        // L.CRS.EPSG3857,不需要像百度那样单独定义 CRS。
        // 但瓦片编号是 TMS 规则(y轴方向与标准XYZ相反),需要 tms: true,
        // 这一点和百度类似,漏掉同样会导致定位到错误的地理位置。
        // 同样是直接调用腾讯地图内部瓦片接口,非官方开放平台合规接入方式,
        // 商用请改用腾讯位置服务官方 API + Key。
        'Tencent.Normal': {
            url: 'https://rt{s}.map.gtimg.com/tile?z={z}&x={x}&y={y}&styleid=1',
            options: {
                subdomains: '0123',
                attribution: '&copy; Tencent (腾讯地图)',
                tileSize: 256,
                tms: true
            }
        },

        // ---------- 天地图 ----------
        // 说明: 天地图强制要求 key,必须自行到 https://www.tianditu.gov.cn/ 申请,
        // 使用时通过 options.key 传入,不内置任何测试 key(避免示例失效问题)。
        'TianDiTu.Normal.Map': {
            url: 'https://t{s}.tianditu.gov.cn/DataServer?T=vec_w&x={x}&y={y}&l={z}&tk={key}',
            options: {
                subdomains: '01234567',
                attribution: '&copy; 天地图 (国家测绘地理信息局)',
                minZoom: 5,
                maxZoom: 18
            },
            requiresKey: true
        },
        'TianDiTu.Normal.Annotion': {
            url: 'https://t{s}.tianditu.gov.cn/DataServer?T=cva_w&x={x}&y={y}&l={z}&tk={key}',
            options: {
                subdomains: '01234567',
                attribution: '&copy; 天地图 (国家测绘地理信息局) 注记',
                minZoom: 5,
                maxZoom: 18
            },
            requiresKey: true
        },
        'TianDiTu.Satellite.Map': {
            url: 'https://t{s}.tianditu.gov.cn/DataServer?T=img_w&x={x}&y={y}&l={z}&tk={key}',
            options: {
                subdomains: '01234567',
                attribution: '&copy; 天地图 (国家测绘地理信息局) 卫星图',
                minZoom: 5,
                maxZoom: 18
            },
            requiresKey: true
        },

        // ---------- 百度地图 ----------
        // 说明: 百度采用 BD-09 坐标系 + 非标准瓦片网格,已通过上面自定义的
        // L.CRS.Baidu 和 L.TileLayer.Baidu 处理,不需要额外引入 Proj4Leaflet。
        'Baidu.Normal': {
            url: 'https://maponline{s}.bdimg.com/tile/?qt=vtile&x={x}&y={y}&z={z}&styles=pl&scaler=1&udt=20240101&from=jsapi2_0',
            options: {
                subdomains: '0123',
                attribution: '&copy; Baidu (百度地图)',
                tileSize: 256,
                tms: true   // 关键: 百度瓦片是 TMS 编号(y轴方向与标准XYZ相反),
                            // 漏掉这个参数会导致地图显示到错误的地理位置(比如镜像到南半球)
            },
            isBaidu: true
        }
        // 注: 百度卫星图瓦片地址格式与矢量图不同(使用 starpic 接口 +
        // 分号分隔参数),暂未纳入本文件,如需要可以单独适配。
    };

    // =========================================================
    // 3. 工厂函数: L.tileLayer.chinaProvider('AMap.Normal', options)
    // =========================================================
    L.TileLayer.ChinaProvider = L.TileLayer.extend({
        initialize: function (providerName, options) {
            var providerConf = Providers[providerName];

            if (!providerConf) {
                throw new Error('[Leaflet.ChinaTiles] 未知的 provider: ' + providerName +
                    '. 可用 provider: ' + Object.keys(Providers).join(', '));
            }

            if (providerConf.requiresKey && !(options && options.key)) {
                throw new Error('[Leaflet.ChinaTiles] provider "' + providerName +
                    '" 需要传入 key 参数,例如: L.tileLayer.chinaProvider("' +
                    providerName + '", { key: "你申请的天地图key" })');
            }

            var mergedOptions = L.extend({}, providerConf.options, options);

            L.TileLayer.prototype.initialize.call(this, providerConf.url, mergedOptions);

            this._providerConf = providerConf;
        }
    });

    L.tileLayer.chinaProvider = function (providerName, options) {
        var providerConf = Providers[providerName];

        if (providerConf && providerConf.isBaidu) {
            // 百度需要用专门的 Baidu TileLayer + 专用 CRS
            var mergedOptions = L.extend({}, providerConf.options, options);
            return new L.TileLayer.Baidu(providerConf.url, mergedOptions);
        }

        return new L.TileLayer.ChinaProvider(providerName, options);
    };

    // 暴露 Providers 配置表,方便使用者查看/扩展新的图源
    L.TileLayer.ChinaProvider.Providers = Providers;

    // =========================================================
    // 4. 坐标系转换工具(BD-09 / GCJ-02 / WGS-84 互转)
    //
    //    这是国内 GIS 开发通用的公开算法(社区俗称 eviltransform /
    //    coordtransform,gcoord 等库用的都是同一套逻辑),用于在不同
    //    图商坐标系之间做近似换算,方便你比较高德/天地图/百度三方
    //    对同一实际地物点的定位差异。
    //
    //    注意: GCJ-02 → WGS-84 的转换本身是有精度损耗的"近似逆向"
    //    (因为国测局没有公开这个加密算法的精确逆运算),所以三方一路
    //    换算下来累积会有一定误差,这是国内地图生态本身的限制,
    //    不是这套转换函数写错了。
    // =========================================================
    var PI = 3.1415926535897932384626;
    var X_PI = PI * 3000.0 / 180.0;
    var EARTH_A = 6378245.0;
    var EARTH_EE = 0.00669342162296594323;

    function isOutOfChina(lng, lat) {
        return !(lng > 73.66 && lng < 135.05 && lat > 3.86 && lat < 53.55);
    }

    function transformLat(lng, lat) {
        var ret = -100.0 + 2.0 * lng + 3.0 * lat + 0.2 * lat * lat + 0.1 * lng * lat + 0.2 * Math.sqrt(Math.abs(lng));
        ret += (20.0 * Math.sin(6.0 * lng * PI) + 20.0 * Math.sin(2.0 * lng * PI)) * 2.0 / 3.0;
        ret += (20.0 * Math.sin(lat * PI) + 40.0 * Math.sin(lat / 3.0 * PI)) * 2.0 / 3.0;
        ret += (160.0 * Math.sin(lat / 12.0 * PI) + 320 * Math.sin(lat * PI / 30.0)) * 2.0 / 3.0;
        return ret;
    }

    function transformLng(lng, lat) {
        var ret = 300.0 + lng + 2.0 * lat + 0.1 * lng * lng + 0.1 * lng * lat + 0.1 * Math.sqrt(Math.abs(lng));
        ret += (20.0 * Math.sin(6.0 * lng * PI) + 20.0 * Math.sin(2.0 * lng * PI)) * 2.0 / 3.0;
        ret += (20.0 * Math.sin(lng * PI) + 40.0 * Math.sin(lng / 3.0 * PI)) * 2.0 / 3.0;
        ret += (150.0 * Math.sin(lng / 12.0 * PI) + 300.0 * Math.sin(lng / 30.0 * PI)) * 2.0 / 3.0;
        return ret;
    }

    // BD-09 -> GCJ-02 (百度坐标转高德/谷歌中国坐标)
    function bd09ToGcj02(bdLng, bdLat) {
        var x = bdLng - 0.0065;
        var y = bdLat - 0.006;
        var z = Math.sqrt(x * x + y * y) - 0.00002 * Math.sin(y * X_PI);
        var theta = Math.atan2(y, x) - 0.000003 * Math.cos(x * X_PI);
        return {
            lng: z * Math.cos(theta),
            lat: z * Math.sin(theta)
        };
    }

    // GCJ-02 -> BD-09 (高德坐标转百度坐标)
    function gcj02ToBd09(gcjLng, gcjLat) {
        var z = Math.sqrt(gcjLng * gcjLng + gcjLat * gcjLat) + 0.00002 * Math.sin(gcjLat * X_PI);
        var theta = Math.atan2(gcjLat, gcjLng) + 0.000003 * Math.cos(gcjLng * X_PI);
        return {
            lng: z * Math.cos(theta) + 0.0065,
            lat: z * Math.sin(theta) + 0.006
        };
    }

    // GCJ-02 -> WGS-84 (高德坐标转天地图/GPS原始坐标,近似逆向,有精度损耗)
    function gcj02ToWgs84(gcjLng, gcjLat) {
        if (isOutOfChina(gcjLng, gcjLat)) {
            return { lng: gcjLng, lat: gcjLat };
        }
        var dLat = transformLat(gcjLng - 105.0, gcjLat - 35.0);
        var dLng = transformLng(gcjLng - 105.0, gcjLat - 35.0);
        var radLat = gcjLat / 180.0 * PI;
        var magic = Math.sin(radLat);
        magic = 1 - EARTH_EE * magic * magic;
        var sqrtMagic = Math.sqrt(magic);
        dLat = (dLat * 180.0) / ((EARTH_A * (1 - EARTH_EE)) / (magic * sqrtMagic) * PI);
        dLng = (dLng * 180.0) / (EARTH_A / sqrtMagic * Math.cos(radLat) * PI);
        var mgLat = gcjLat + dLat;
        var mgLng = gcjLng + dLng;
        return {
            lng: gcjLng * 2 - mgLng,
            lat: gcjLat * 2 - mgLat
        };
    }

    // WGS-84 -> GCJ-02 (GPS原始坐标转高德坐标)
    function wgs84ToGcj02(wgsLng, wgsLat) {
        if (isOutOfChina(wgsLng, wgsLat)) {
            return { lng: wgsLng, lat: wgsLat };
        }
        var dLat = transformLat(wgsLng - 105.0, wgsLat - 35.0);
        var dLng = transformLng(wgsLng - 105.0, wgsLat - 35.0);
        var radLat = wgsLat / 180.0 * PI;
        var magic = Math.sin(radLat);
        magic = 1 - EARTH_EE * magic * magic;
        var sqrtMagic = Math.sqrt(magic);
        dLat = (dLat * 180.0) / ((EARTH_A * (1 - EARTH_EE)) / (magic * sqrtMagic) * PI);
        dLng = (dLng * 180.0) / (EARTH_A / sqrtMagic * Math.cos(radLat) * PI);
        return {
            lng: wgsLng + dLng,
            lat: wgsLat + dLat
        };
    }

    // 组合方法: BD-09 -> WGS-84 (百度坐标转GPS原始坐标,经过GCJ-02中转)
    function bd09ToWgs84(bdLng, bdLat) {
        var gcj = bd09ToGcj02(bdLng, bdLat);
        return gcj02ToWgs84(gcj.lng, gcj.lat);
    }

    // 组合方法: WGS-84 -> BD-09 (GPS原始坐标转百度坐标,经过GCJ-02中转)
    function wgs84ToBd09(wgsLng, wgsLat) {
        var gcj = wgs84ToGcj02(wgsLng, wgsLat);
        return gcj02ToBd09(gcj.lng, gcj.lat);
    }

    // 暴露给外部调用: L.ChinaCRSTransform.bd09ToGcj02(lng, lat) 等
    // 统一返回 { lng, lat } 对象
    L.ChinaCRSTransform = {
        bd09ToGcj02: bd09ToGcj02,
        gcj02ToBd09: gcj02ToBd09,
        gcj02ToWgs84: gcj02ToWgs84,
        wgs84ToGcj02: wgs84ToGcj02,
        bd09ToWgs84: bd09ToWgs84,
        wgs84ToBd09: wgs84ToBd09
    };

    return L;

}));

/*
================================================================
使用示例
================================================================

1. 高德地图(无需 key,直接使用,建议仅用于非商用场景):

    var map = L.map('map', { crs: L.CRS.EPSG3857 }).setView([39.9, 116.4], 10);
    L.tileLayer.chinaProvider('AMap.Normal').addTo(map);

1.5 腾讯地图(坐标系同为GCJ-02,用法和高德一致,同样无需key):

    var map = L.map('map', { crs: L.CRS.EPSG3857 }).setView([39.9, 116.4], 10);
    L.tileLayer.chinaProvider('Tencent.Normal').addTo(map);

2. 天地图(必须传入自己申请的 key):

    L.tileLayer.chinaProvider('TianDiTu.Normal.Map', {
        key: '你自己申请的天地图key'
    }).addTo(map);
    // 注记层通常叠加在底图之上
    L.tileLayer.chinaProvider('TianDiTu.Normal.Annotion', {
        key: '你自己申请的天地图key'
    }).addTo(map);

3. 百度地图(必须先引入 proj4.js 和 proj4leaflet.js,再引入本文件,
   且需要单独使用 Baidu 专用 CRS 初始化地图,不能和高德/天地图共用
   同一个 map 实例):

    <script src="https://cdnjs.cloudflare.com/ajax/libs/proj4js/2.9.0/proj4.js"></script>
    <script src="https://cdnjs.cloudflare.com/ajax/libs/proj4leaflet/1.0.2/proj4leaflet.js"></script>
    <script src="Leaflet.ChinaTiles.js"></script>

    var baiduMap = L.map('map', { crs: L.CRS.Baidu }).setView([39.9, 116.4], 10);
    L.tileLayer.chinaProvider('Baidu.Normal').addTo(baiduMap);

================================================================
重要限制说明
================================================================

1. 高德:
   本插件直接调用高德网页端内部瓦片地址,不经过官方开放平台 Key 鉴权。
   这不是高德官方支持的合规接入方式,存在被随时限制/封锁的风险,
   且不符合高德服务条款中关于商用的要求。
   如果是正式对外产品,请改用高德开放平台官方 Web 服务 API。

2. 百度:
   百度地图使用与标准 WGS84/EPSG:3857 不同的椭球参数,且瓦片原点
   定义方式也不同,因此必须依赖 proj4 + proj4leaflet 精确计算投影,
   不能用简化公式替代(简化公式会导致瓦片请求坐标完全对不上,
   显示空白，初版实现已修正)。
   百度图层必须配合 L.CRS.Baidu 使用,不能和高德/天地图/OSM 等
   使用同一个 L.CRS.EPSG3857 的地图实例混用,否则会出现瓦片错位。

3. 天地图:
   天地图强制要求 key,请自行前往
   https://www.tianditu.gov.cn/ 申请开发者账号并绑定域名白名单。
   本插件不内置任何测试 key,避免像 htoooth/Leaflet.ChineseTmsProviders
   那样因为内置 key 失效导致示例长期无法使用。

4. 建议:
   将此文件视为你自己维护的起点,而不是"装完就不用管"的第三方依赖。
   如果高德/百度接口地址发生变化,直接改 Providers 配置表里对应的
   url 模板即可,不需要等待任何第三方仓库更新。
================================================================
*/
