/*!
 * Leaflet.ChinaTiles
 * 一个精简、可自维护的 Leaflet 中国地图源插件
 * 支持: 高德地图(AMap)、腾讯地图(Tencent)、天地图(TianDiTu)、百度地图(Baidu)
 *
 * Copyright (C) 2026 Zhan Kui <solin.zhan@gmail.com>
 *
 * 本文件属于 Leaflet.ChinaTiles 项目，依据 GNU Affero General Public License
 * v3.0（AGPL-3.0）授权，详见项目根目录 LICENSE 文件。
 * 本程序按"现状"提供，不附带任何明示或暗示的担保。
 *
 * 依赖:
 *   - Leaflet >= 1.0
 *   - 百度地图源需要额外引入 proj4.js + proj4leaflet.js（用于 CRS 投影计算）。
 *     如果不引入这两个库，高德 / 腾讯 / 天地图仍可正常使用，仅百度选项不可用。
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
    // 1. 百度地图专用坐标系 (BD-09 墨卡托投影)
    //
    //    为什么百度不能直接用标准 EPSG:3857？
    //    ─────────────────────────────────
    //    (1) 椭球参数不同:
    //        标准 WGS84 / EPSG:3857 → 长半轴 a = 6378137m
    //        百度 BD-09 墨卡托        → 长半轴 a = 6378206m,
    //                                   短半轴 b = 6356584.314245179m
    //        两者椭球体不同，同一个经纬度投影到平面上得到的米制坐标不同。
    //
    //    (2) 瓦片原点定义不同:
    //        标准 Web 墨卡托原点在左上角 [-20037508.34, 20037508.34]，
    //        百度定义原点在 [0, 0]，即投影坐标系的左下角。
    //
    //    (3) 瓦片编号方向不同:
    //        百度采用的是 TMS 规则（Y 轴从下往上编号，与标准 XYZ 相反），
    //        需要在 TileLayer 选项中设置 tms: true。
    //
    //    如果试图用简化的缩放公式（类似 EPSG:3857 的 resolutions 递推）
    //    替代精确的椭球投影计算，在椭球参数和原点定义上都会与真实瓦片
    //    请求坐标对不上，表现为瓦片 404 或显示空白。
    //
    //    解决方案:
    //    ────────
    //    依赖 proj4.js        —— 任意椭球参数的正逆投影计算引擎
    //         proj4leaflet.js —— 将 proj4 投影适配为 Leaflet 的 CRS 接口
    //    必须在引入本文件之前先引入这两个库。
    //    如果未检测到 L.Proj，本文件会打印错误并跳过百度 CRS 注册，
    //    高德 / 腾讯 / 天地图仍可正常使用。
    // =========================================================
    // L.CRS.Baidu 采用懒加载: 只在代码首次访问时检查 proj4 并初始化,
    // 避免只使用高德/腾讯/天地图的用户看到不必要的警告。
    // 如果 proj4 未加载: 打印错误提示并返回 null，
    // 高德 / 腾讯 / 天地图仍可正常使用，仅百度地图不可用。
    var _baiduCRS = null;
    Object.defineProperty(L.CRS, 'Baidu', {
        get: function () {
            if (_baiduCRS) return _baiduCRS;
            if (_baiduCRS === null && typeof L.Proj === 'undefined') {
                console.error(
                    '[Leaflet.ChinaTiles] 百度地图需要 proj4 和 proj4leaflet 库。\n' +
                    '请在引入本文件之前先引入:\n' +
                    '  <script src="https://cdnjs.cloudflare.com/ajax/libs/proj4js/2.9.0/proj4.js"></script>\n' +
                    '  <script src="https://cdnjs.cloudflare.com/ajax/libs/proj4leaflet/1.0.2/proj4leaflet.js"></script>\n' +
                    '高德 / 腾讯 / 天地图仍可正常使用，仅百度地图不可用。'
                );
                _baiduCRS = false; // 用 false 标记"已检测过但不可用"，区别于 null（未检测）
                return undefined;
            }
            if (_baiduCRS === false) {
                return undefined;
            }
            _baiduCRS = new L.Proj.CRS(
                'EPSG:900913',
                '+proj=merc +a=6378206 +b=6356584.314245179 +lat_ts=0.0 +lon_0=0.0 ' +
                '+x_0=0 +y_0=0 +k=1.0 +units=m +nadgrids=@null +wktext +no_defs',
                {
                    resolutions: (function () {
                        var level = 21;
                        var res = [];
                        res[0] = Math.pow(2, 18);
                        for (var i = 1; i < level; i++) {
                            res[i] = res[i - 1] / 2;
                        }
                        return res;
                    })(),
                    origin: [0, 0],
                    bounds: L.bounds([20037508.342789244, 0], [0, 20037508.342789244])
                }
            );
            return _baiduCRS;
        },
        enumerable: true,
        configurable: true
    });

    // 百度瓦片图层: 有了上面精确定义的 CRS 之后，瓦片本身按标准
    // z/x/y 请求即可（配合 tms: true 翻转 Y 轴），不需要再手动翻转或偏移坐标。
    L.TileLayer.Baidu = L.TileLayer.extend({});

    // =========================================================
    // 2. Provider 配置表
    //    每个 provider 提供:
    //      url        — 瓦片地址模板，支持 {s}/{x}/{y}/{z}/{key} 占位符
    //      options    — Leaflet TileLayer 选项（subdomains、attribution、maxZoom 等）
    //      isBaidu    — true 表示需要走百度专用 CRS + TMS
    //      requiresKey— true 表示使用前必须通过 options.key 传入 API Key
    // =========================================================
    var Providers = {

        // ---------- 高德地图 ----------
        // 说明: 直接调用高德网页端瓦片服务地址（非官方开放平台 Key 接入方式）。
        // 注意: 此方式未走高德官方开发者授权协议，仅建议个人/内部/非商用场景使用。
        // 商用请改用高德开放平台官方 Web 服务 API + 申请的 Key。
        'AMap.Normal': {
            url: 'https://webrd0{s}.is.autonavi.com/appmaptile?lang=zh_cn&size=1&scale=1&style=8&x={x}&y={y}&z={z}',
            options: {
                subdomains: '1234',
                attribution: '&copy; AutoNavi (高德地图)',
                maxZoom: 20,
                // 探测工具曾误判到 20 级，但实测 19/20 级返回的是空白占位图
                // (HTTP 200 但无内容)，不是真 404，探测没法区分这种情况。
                // 调回 18 作为保守值，建议结合缩放级别显示肉眼确认你实际场景下
                // 真实的临界点。
                maxNativeZoom: 18
            }
        },
        'AMap.Satellite': {
            url: 'https://webst0{s}.is.autonavi.com/appmaptile?style=6&x={x}&y={y}&z={z}',
            options: {
                subdomains: '1234',
                attribution: '&copy; AutoNavi (高德地图) 卫星图',
                maxZoom: 20,
                // 卫星图瓦片实测通常能到 19 级
                maxNativeZoom: 19
            }
        },

        // ---------- 腾讯地图 ----------
        // 说明:
        //   - 坐标系: 腾讯与高德一致使用 GCJ-02，用标准 L.CRS.EPSG3857 即可。
        //   - TMS 编号: 腾讯瓦片 Y 轴方向与标准 XYZ 相反（从下往上编号），
        //     必须设置 tms: true，漏掉会导致地图显示到错误的地理位置
        //     （比如镜像到南半球）。
        //   - 合规性: 同样是直接调用腾讯地图内部瓦片接口，非官方开放平台
        //     合规接入方式，商用请改用腾讯位置服务官方 API + Key。
        'Tencent.Normal': {
            url: 'https://rt{s}.map.gtimg.com/tile?z={z}&x={x}&y={y}&styleid=1',
            options: {
                subdomains: '0123',
                attribution: '&copy; Tencent (腾讯地图)',
                tileSize: 256,
                tms: true,
                maxZoom: 20,
                // 同高德，探测工具无法区分空白占位图和真实瓦片，调回保守值
                maxNativeZoom: 18
            }
        },

        // ---------- 天地图 ----------
        // 说明: 天地图强制要求 key，必须自行到 https://www.tianditu.gov.cn/
        // 申请，使用时通过 options.key 传入，不内置任何测试 key
        // (避免内置 key 失效导致示例长期无法使用)。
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
        // 说明: 百度采用 BD-09 坐标系 + 非标准瓦片网格，已通过上面自定义的
        // L.CRS.Baidu 和 L.TileLayer.Baidu 处理，不需要额外引入 Proj4Leaflet。
        //
        // 合规性: 与高德/腾讯相同，直接调用百度网页端内部瓦片接口，非官方开放平台
        // 合规接入方式，未经百度地图开放平台 ak 鉴权，存在被限制/封锁的风险。
        // 正式/商用产品请改用百度地图开放平台官方 API + ak。
        //
        // 关键参数:
        //   tms: true  — 百度瓦片是 TMS 编号（Y 轴从下往上），必须设置，
        //                漏掉会镜像到错误位置。
        //   maxZoom: 20 — 配合上面 CRS 的 resolutions 数组含 21 项，
        //                 已支持到 zoom 20。
        //
        // 注: 百度卫星图瓦片地址格式与矢量图不同（使用 starpic 接口 +
        //     分号分隔参数），暂未纳入本文件，如需要可以单独适配。
        'Baidu.Normal': {
            url: 'https://maponline{s}.bdimg.com/tile/?qt=vtile&x={x}&y={y}&z={z}&styles=pl&scaler=1&udt=20240101&from=jsapi2_0',
            options: {
                subdomains: '0123',
                attribution: '&copy; Baidu (百度地图)',
                tileSize: 256,
                // 关键: 百度瓦片是 TMS 编号（Y 轴方向与标准 XYZ 相反），
                // 漏掉此参数会导致地图显示到错误的地理位置
                tms: true,
                maxZoom: 20,
                maxNativeZoom: 20
            },
            isBaidu: true
        }
    };

    // =========================================================
    // 3. 工厂函数: L.tileLayer.chinaProvider('AMap.Normal', options)
    //
    //    使用方式:
    //      L.tileLayer.chinaProvider('AMap.Normal').addTo(map);
    //      L.tileLayer.chinaProvider('Baidu.Normal').addTo(baiduMap);
    //      L.tileLayer.chinaProvider('TianDiTu.Normal.Map', { key: 'xxx' }).addTo(map);
    //
    //    内部逻辑:
    //      - 普通 provider 返回 L.TileLayer.ChinaProvider 实例
    //      - 百度 (isBaidu: true) 返回 L.TileLayer.Baidu 实例（使用专用 CRS）
    //      - requiresKey 的 provider 在 options 中未传 key 时报错
    //
    //    Key 安全性说明:
    //    ─────────────
    //    天地图要求 key 出现在每个瓦片请求的 URL 查询参数中，因此传输层
    //    无法避免 Network 面板可见——这是服务端接口设计决定的硬性限制。
    //    本插件在代码层面做了以下防护:
    //
    //    (1) key 不存入 TileLayer.options
    //        TileLayer 初始化后会把 options 暴露为 this.options，继而
    //        出现在 console.log(layer)、JSON.stringify(layer)、DevTools
    //        审查元素等场景。本插件使用 defineProperty 将 key 挂为
    //        不可枚举、不可序列化的内部属性 _chinaKey；瓦片请求所需的
    //        URL 仍保存在 layer._url 中（必然包含 key），无法避免。
    //
    //    (2) keyLoader — 运行时获取 key 的回调
    //        代替直接传 { key: '明文' }，可以传一个 keyLoader 函数:
    //
    //          L.tileLayer.chinaProvider('TianDiTu.Normal.Map', {
    //            keyLoader: function (callback) {
    //              fetch('/api/tianditu-key', { credentials: 'include' })
    //                .then(function (r) { return r.text(); })
    //                .then(function (k) { callback(k); });
    //            }
    //          }).addTo(map);
    //
    //        keyLoader 在图层初始化时调用，结果被缓存到 _chinaKey，
    //        重复回调时只采用第一次的有效 key。
    //        这样源码中不会出现明文 key，不容易被搜索引擎、代码仓库
    //        或复制粘贴泄露。
    //
    //    (3) 脱敏副本
    //        另存不可枚举的 _chinaKeyMasked（前 4 位 + *** + 后 2 位），
    //        供调试/日志使用，不直接输出完整 key。
    // =========================================================

    /**
     * 从 options 中安全提取 key，并从 options 副本中移除
     * 避免 key 经过 Leaflet 的 extend/options 链泄露
     * @param {Object} options - 用户传入的 options 副本 (会被修改)
     * @param {Object} providerConf - Providers 配置项
     * @returns {Object} { key: String|null, keyLoader: Function|null }
     */
    function extractKey(options, providerConf) {
        var key = null;
        var keyLoader = null;

        if (options.key != null) {
            key = options.key;
        }
        if (typeof options.keyLoader === 'function') {
            keyLoader = options.keyLoader;
        }

        // 从 options 中删除 key 和 keyLoader，避免进入 Leaflet 的 this.options
        delete options.key;
        delete options.keyLoader;

        // requiresKey 的 provider 两者都没传时报错
        if (providerConf.requiresKey && !key && !keyLoader) {
            throw new Error('[Leaflet.ChinaTiles] provider "' + providerConf._name +
                '" 需要传入 key 参数或 keyLoader 回调，' +
                '例如: { key: "你的天地图key" } 或 ' +
                '{ keyLoader: function(cb) { fetch("/api/key").then(...).then(function(k) { cb(k); }); } }');
        }

        return { key: key, keyLoader: keyLoader };
    }

    /**
     * 将 key 安全挂载到图层实例上 (不可枚举、不可序列化)
     * 同时存储 key 的脱敏版本 (如 "abcd***yz") 供调试/日志使用
     */
    function setKeySecurely(layer, key) {
        // 属性为不可配置，重复设置会抛错；key 已存在时直接跳过
        if (Object.prototype.hasOwnProperty.call(layer, '_chinaKey')) return;
        Object.defineProperty(layer, '_chinaKey', {
            value: key,
            enumerable: false,
            writable: true,
            configurable: false
        });
        // 脱敏版本: 前 4 位 + *** + 后 2 位，不足 8 位则只显示长度
        var masked = key;
        if (key && key.length > 6) {
            masked = key.substring(0, 4) + '***' + key.substring(key.length - 2);
        } else if (key) {
            masked = Array(key.length + 1).join('*') + ' (长度' + key.length + ')';
        }
        Object.defineProperty(layer, '_chinaKeyMasked', {
            value: masked,
            enumerable: false,
            writable: false,
            configurable: false
        });
    }

    L.TileLayer.ChinaProvider = L.TileLayer.extend({
        initialize: function (providerName, options) {
            var providerConf = Providers[providerName];

            if (!providerConf) {
                throw new Error('[Leaflet.ChinaTiles] 未知的 provider: ' + providerName +
                    '. 可用 provider: ' + Object.keys(Providers).join(', '));
            }

            // 传入副本，避免修改调用者的原始 options 对象
            var optsCopy = L.extend({}, options || {});
            // 将 provider 名称存入配置引用，供后续 key 校验错误信息使用
            providerConf._name = providerName;

            // 安全提取 key（从 options 中剥离，避免进入 Leaflet 的 this.options）
            var extracted = extractKey(optsCopy, providerConf);

            // 复制 URL 模板 (因为 providerConf.url 是全局共享的引用，
            // 直接修改会污染后续其他图层实例的初始化)
            var urlWithKey = providerConf.url;

            // 如果有明文 key，立即安全挂载并注入 URL 模板
            if (extracted.key) {
                setKeySecurely(this, extracted.key);
                urlWithKey = urlWithKey.replace('{key}', extracted.key);
            }

            var mergedOptions = L.extend({}, providerConf.options, optsCopy);

            // 确保 key 及其衍生字段不会出现在 this.options 中
            delete mergedOptions.key;
            delete mergedOptions.keyLoader;

            // 用已注入 key 的 URL 初始化基类 (而非原始模板 providerConf.url)
            L.TileLayer.prototype.initialize.call(this, urlWithKey, mergedOptions);

            // 保存原始配置引用，方便外部查看/调试
            this._providerConf = providerConf;

            // 如果是 keyLoader 模式：key 尚未就绪，在初始化完成后异步注入
            if (!extracted.key && extracted.keyLoader) {
                this._initKeyLoader(extracted.keyLoader, providerConf);
            }
        },

        /**
         * 异步 keyLoader 初始化：key 到达后更新 URL 并重绘
         * @param {Function} keyLoader - 用户传入的 keyLoader 回调
         * @param {Object} providerConf - Provider 配置引用 (URL 模板存储在这里)
         * @private
         */
        _initKeyLoader: function (keyLoader, providerConf) {
            var self = this;
            // 保存原始 URL 模板 (包含 {key} 占位符)，用于注入 key
            // 注意: 不能直接修改 providerConf.url，那是全局共享的引用
            var rawUrl = providerConf.url;
            var keyLoaded = false;
            keyLoader(function (loadedKey) {
                if (keyLoaded) return;
                if (!loadedKey) {
                    console.error('[Leaflet.ChinaTiles] keyLoader 返回了空值,' +
                        ' 天地图瓦片将无法加载 (provider: ' + providerConf._name + ')');
                    return;
                }
                keyLoaded = true;
                setKeySecurely(self, loadedKey);
                // 更新图层自身的 URL 引用 (不污染全局 providerConf.url)
                self._url = rawUrl.replace('{key}', loadedKey);
                self.redraw();
            });
        }
    });

    L.tileLayer.chinaProvider = function (providerName, options) {
        var providerConf = Providers[providerName];

        if (providerConf && providerConf.isBaidu) {
            // 百度需要用专门的 Baidu TileLayer + 专用 CRS（L.CRS.Baidu）
            // 如果 proj4 未加载，L.CRS.Baidu 为 undefined，百度地图将无法正常显示
            if (!L.CRS.Baidu) {
                console.error(
                    '[Leaflet.ChinaTiles] 百度地图需要 proj4 和 proj4leaflet 库，' +
                    '当前未加载，百度地图将无法正常显示。\n' +
                    '高德 / 腾讯 / 天地图仍可正常使用。'
                );
            }
            var optsCopy = L.extend({}, providerConf.options, options);
            // 百度不需要 key，但安全起见同样剥离敏感字段
            delete optsCopy.key;
            delete optsCopy.keyLoader;
            return new L.TileLayer.Baidu(providerConf.url, optsCopy);
        }

        return new L.TileLayer.ChinaProvider(providerName, options);
    };

    // 暴露 Providers 配置表，方便使用者查看/扩展新的图源
    // 例如: console.table(L.TileLayer.ChinaProvider.Providers);
    // 新增自定义图源: L.TileLayer.ChinaProvider.Providers['MyProvider.Normal'] = { url: '...', options: {...} };
    L.TileLayer.ChinaProvider.Providers = Providers;

    // =========================================================
    // 4. 坐标系转换工具 (BD-09 / GCJ-02 / WGS-84 互转)
    //
    //    这是国内 GIS 开发通用的公开算法（社区俗称 eviltransform /
    //    coordtransform，gcoord 等库用的都是同一套逻辑），用于在不同
    //    图商坐标系之间做近似换算。
    //
    //    为什么需要这些转换？
    //    ──────────────────
    //    国内主流图商的坐标系不统一:
    //      天地图     → WGS-84 (GPS 原始坐标)
    //      高德 / 腾讯 → GCJ-02 (国测局加密，也叫火星坐标)
    //      百度地图   → BD-09  (在 GCJ-02 基础上二次加密)
    //    同一个实际地点在三家地图上的经纬度数值不同，需要互相转换才能
    //    对比定位差异。
    //
    //    提供的 6 个方法（统一返回 { lng, lat } 对象）:
    //      bd09ToGcj02(lng, lat)   — 百度 → 高德/腾讯
    //      gcj02ToBd09(lng, lat)   — 高德/腾讯 → 百度
    //      gcj02ToWgs84(lng, lat)  — 高德/腾讯 → GPS原始坐标 (近似逆)
    //      wgs84ToGcj02(lng, lat)  — GPS原始坐标 → 高德/腾讯
    //      bd09ToWgs84(lng, lat)   — 百度 → GPS原始坐标 (经GCJ-02中转)
    //      wgs84ToBd09(lng, lat)   — GPS原始坐标 → 百度 (经GCJ-02中转)
    //
    //    精度说明:
    //    ────────
    //    GCJ-02 → WGS-84 的转换是"近似逆向"（国测局没有公开这个加密
    //    算法的精确逆运算），本身就有一定误差（通常在 1-2 米以内）。
    //    BD-09 ↔ WGS-84 经过 GCJ-02 中转，累积误差会更大一些。
    //    这不是转换函数写错了，而是国内地图生态本身的限制。
    //
    //    常量说明:
    //    6378245.0           — 克拉索夫斯基椭球长半轴 (中国坐标系常用)
    //    0.00669342162296594323 — 克拉索夫斯基椭球的第一偏心率平方 (ee)
    //    3000.0/180.0 * PI   — χ (chi) 的 π 因子，用于 BD-09 偏移量计算
    //    经度 73.66~135.05   — 中国大陆经度范围 (境外不做 GCJ-02 偏移)
    //    纬度 3.86~53.55     — 中国大陆纬度范围
    // =========================================================

    var PI = Math.PI;
    var X_PI = PI * 3000.0 / 180.0;
    var EARTH_A = 6378245.0;
    var EARTH_EE = 0.00669342162296594323;

    // 中国大陆经纬度大致范围 (境外坐标不做 GCJ-02 偏移，直接返回原值)
    function isOutOfChina(lng, lat) {
        return !(lng > 73.66 && lng < 135.05 && lat > 3.86 && lat < 53.55);
    }

    // transformLat 和 transformLng 是 GCJ-02 偏移算法的核心多项式，
    // 对给定的 (经度偏移量, 纬度偏移量) 计算出一个非线性偏移值。
    // 这个多项式是公开的反向工程结果，所有 eviltransform 系库均使用相同公式。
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

    // BD-09 → GCJ-02（百度坐标转高德/腾讯坐标）
    // 公式原理: 百度在 GCJ-02 基础上叠加了一个极坐标偏移，
    // 此处是精确逆运算（因为百度用的是公开的固定偏移量）。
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

    // GCJ-02 → BD-09（高德/腾讯坐标转百度坐标）
    // BD-09 → GCJ-02 的精确逆运算
    function gcj02ToBd09(gcjLng, gcjLat) {
        var z = Math.sqrt(gcjLng * gcjLng + gcjLat * gcjLat) + 0.00002 * Math.sin(gcjLat * X_PI);
        var theta = Math.atan2(gcjLat, gcjLng) + 0.000003 * Math.cos(gcjLng * X_PI);
        return {
            lng: z * Math.cos(theta) + 0.0065,
            lat: z * Math.sin(theta) + 0.006
        };
    }

    // GCJ-02 → WGS-84（高德/腾讯坐标转 GPS 原始坐标）
    // 算法: 利用 wgs84ToGcj02 正向公式做迭代逼近。
    // 从 GCJ-02 坐标本身出发，假设一个 WGS-84 猜测值，
    // 将其代入 wgs84ToGcj02 正向公式算出偏移量，
    // 用"实际 GCJ-02 − 正向推算 GCJ-02"的差值反向修正，
    // 反复迭代直到误差收敛到 1 米以内（通常 2-3 次即可）。
    function gcj02ToWgs84(gcjLng, gcjLat) {
        var lng = Number(gcjLng), lat = Number(gcjLat);
        if (isOutOfChina(lng, lat)) {
            return { lng: lng, lat: lat };
        }
        var wgsLng = lng;
        var wgsLat = lat;
        // 迭代 3 次确保充分收敛（第 3 次后误差已在毫米级）
        for (var i = 0; i < 3; i++) {
            var g = wgs84ToGcj02(wgsLng, wgsLat);
            wgsLng = wgsLng - (g.lng - lng);
            wgsLat = wgsLat - (g.lat - lat);
        }
        return { lng: wgsLng, lat: wgsLat };
    }

    // WGS-84 → GCJ-02（GPS 原始坐标转高德/腾讯坐标）
    // 这是国测局的正向加密算法，精确无损耗（误差仅来自浮点运算）。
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

    // BD-09 → WGS-84（百度坐标转 GPS 原始坐标）
    // 路径: BD-09 → GCJ-02 → WGS-84（两次转换，累积误差）
    function bd09ToWgs84(bdLng, bdLat) {
        var gcj = bd09ToGcj02(bdLng, bdLat);
        return gcj02ToWgs84(gcj.lng, gcj.lat);
    }

    // WGS-84 → BD-09（GPS 原始坐标转百度坐标）
    // 路径: WGS-84 → GCJ-02 → BD-09（两次转换，累积误差）
    function wgs84ToBd09(wgsLng, wgsLat) {
        var gcj = wgs84ToGcj02(wgsLng, wgsLat);
        return gcj02ToBd09(gcj.lng, gcj.lat);
    }

    // 暴露给外部调用，六个方法统一返回 { lng, lat } 对象
    L.ChinaCRSTransform = {
        bd09ToGcj02: bd09ToGcj02,
        gcj02ToBd09: gcj02ToBd09,
        gcj02ToWgs84: gcj02ToWgs84,
        wgs84ToGcj02: wgs84ToGcj02,
        bd09ToWgs84: bd09ToWgs84,
        wgs84ToBd09: wgs84ToBd09
    };

    // =========================================================
    // 5. 瓦片级别探测工具: L.ChinaTiles.probeZoom(...)
    //
    //    在指定坐标点上，对某个 provider 逐级尝试请求瓦片，判断
    //    实际能加载到第几级。用于替代手动放大地图肉眼查找的过程。
    //
    //    重要局限（务必告知使用者，不要当成绝对可靠的结果）:
    //    ──────────────────────────────────────────────────
    //    探测原理: 用 new Image() 加载瓦片 URL，onload = 成功，onerror = 失败。
    //
    //    但有些图商（如高德、腾讯）在没有真实瓦片的级别会返回一张
    //    HTTP 200 的空白占位图，而不是 404/网络错误。此时 Image.onload
    //    依然触发，探测会将其误判为"这一级有瓦片"。
    //
    //    为什么无法从代码层面规避？
    //    1. 浏览器跨域策略不允许 JS 读取跨域图片的像素数据
    //       （不能用 canvas getImageData 检测图片是否全透明）。
    //    2. 空白占位图的大小通常是 256x256，和真实瓦片尺寸一样，
    //       无法通过 naturalWidth/naturalHeight 区分。
    //    3. 改用 fetch 请求也不一定能拿到 CORS 头——图商服务器
    //       通常不设置 Access-Control-Allow-Origin。
    //
    //    结论: 探测结果仅供参考，建议对探测出的最高那一级做一次
    //    人工目视确认。配合本文件的 L.Control.ZoomIndicator 控件
    //    可以方便地看到当前地图的缩放级别。
    // =========================================================

    /**
     * 计算指定坐标在给定 zoom 下对应的瓦片编号 (tileX, tileY)
     * @param {L.Map} map - 用于投影计算的地图实例
     * @param {{lat, lng}} latlng - 坐标
     * @param {Number} z - zoom 级别
     * @param {Number} tileSize - 瓦片像素尺寸 (通常是 256)
     * @param {Boolean} tms - 是否 TMS 编号规则 (Y 轴翻转)
     * @returns {{x: Number, y: Number}}
     */
    function computeTileXY(map, latlng, z, tileSize, tms) {
        var point = map.project(L.latLng(latlng.lat, latlng.lng), z);
        var tx = Math.floor(point.x / tileSize);
        var ty = Math.floor(point.y / tileSize);
        // TMS 规则: Y 轴从下往上编号，标准 XYZ 则是从上往下
        var y = tms ? (Math.pow(2, z) - 1 - ty) : ty;
        return { x: tx, y: y };
    }

    /**
     * 从 subdomains 字符串中选择一个子域名
     * 取 (x + y) 绝对值 模 subdomains 长度，保证相邻瓦片分散到不同子域
     * @param {String} subdomains - 子域名字符串，如 '0123'
     * @param {Number} x - 瓦片 X 编号
     * @param {Number} y - 瓦片 Y 编号
     * @returns {String} 单个子域名字符
     */
    function pickSubdomain(subdomains, x, y) {
        var idx = Math.abs(x + y) % subdomains.length;
        return subdomains.charAt(idx);
    }

    /**
     * 探测单个 zoom 级别是否有瓦片
     * @param {L.Map} map - 地图实例 (必须用对应 provider 的 CRS 初始化)
     * @param {{lat, lng}} latlng - 探测点坐标 (必须是该 provider 原生坐标系下的值)
     * @param {Number} z - 要探测的 zoom 级别
     * @param {String} urlTemplate - 瓦片 URL 模板
     * @param {Object} opts - 合并后的 TileLayer options (含 subdomains/tms/tileSize/key)
     * @param {Number} timeoutMs - 单个请求超时毫秒数
     * @returns {Promise<{z: Number, ok: Boolean, reason?: String}>}
     */
    function probeOneZoom(map, latlng, z, urlTemplate, opts, timeoutMs) {
        return new Promise(function (resolve) {
            var tileSize = opts.tileSize || 256;
            var xy = computeTileXY(map, latlng, z, tileSize, opts.tms);
            var s = opts.subdomains ? pickSubdomain(opts.subdomains, xy.x, xy.y) : '';
            var url = urlTemplate
                .replace('{s}', s)
                .replace('{x}', xy.x)
                .replace('{y}', xy.y)
                .replace('{z}', z)
                .replace('{key}', opts.key || '');

            var img = new Image();
            var done = false;
            var timer = setTimeout(function () {
                if (done) return;
                done = true;
                resolve({ z: z, ok: false, reason: 'timeout' });
            }, timeoutMs || 6000);

            img.onload = function () {
                if (done) return;
                done = true;
                clearTimeout(timer);
                resolve({ z: z, ok: true });
            };
            img.onerror = function () {
                if (done) return;
                done = true;
                clearTimeout(timer);
                resolve({ z: z, ok: false, reason: 'error' });
            };
            img.src = url;
        });
    }

    /**
     * 探测某个 provider 在指定坐标点上，minZ~maxZ 范围内每一级是否有瓦片
     *
     * @param {L.Map} map - 用于坐标投影计算的地图实例 (必须已用对应 provider
     *                      的 CRS 初始化，比如百度要用 crs: L.CRS.Baidu 的 map)
     * @param {Object} latlng - { lat, lng }，必须是该 provider 原生坐标系下的值
     *                          (高德/腾讯用 GCJ-02，天地图用 WGS-84，百度用 BD-09)
     * @param {String} providerName - Providers 配置表里的 key，如 'AMap.Normal'
     * @param {Object} [extraOptions] - 额外 options，比如天地图需要传 {key: '...'}
     * @param {Number} [minZ=10] - 起始 zoom 级别
     * @param {Number} [maxZ=20] - 结束 zoom 级别
     * @param {Number} [timeoutMs=6000] - 单次请求超时毫秒数
     * @returns {Promise<Array<{z:Number, ok:Boolean, reason?:String}>>}
     *
     * @example
     *   L.ChinaTiles.probeZoom(map, { lat: 39.9, lng: 116.4 }, 'AMap.Normal', {}, 10, 20)
     *     .then(function (results) {
     *       console.log('最高可用级别:', L.ChinaTiles.getMaxOkZoom(results));
     *     });
     */
    function probeZoom(map, latlng, providerName, extraOptions, minZ, maxZ, timeoutMs) {
        var conf = Providers[providerName];
        if (!conf) {
            return Promise.reject(new Error('[Leaflet.ChinaTiles] 未知的 provider: ' + providerName));
        }
        var opts = L.extend({}, conf.options, extraOptions);
        minZ = (typeof minZ === 'number') ? minZ : 10;
        maxZ = (typeof maxZ === 'number') ? maxZ : 20;

        var jobs = [];
        for (var z = minZ; z <= maxZ; z++) {
            jobs.push(probeOneZoom(map, latlng, z, conf.url, opts, timeoutMs));
        }
        return Promise.all(jobs);
    }

    /**
     * 从 probeZoom 的结果中提取最高成功的 zoom 级别
     * @param {Array<{z:Number, ok:Boolean}>} results - probeZoom 的返回数组
     * @returns {Number|null} 最高成功的 zoom 级别，全部失败则返回 null
     */
    function getMaxOkZoom(results) {
        var okZooms = results.filter(function (r) { return r.ok; }).map(function (r) { return r.z; });
        return okZooms.length ? Math.max.apply(null, okZooms) : null;
    }

    L.ChinaTiles = {
        probeZoom: probeZoom,
        getMaxOkZoom: getMaxOkZoom
    };

    // =========================================================
    // 6. 缩放级别显示控件: L.control.zoomIndicator()
    //
    //    在地图角落实时显示"当前缩放: N 级"，随缩放动态更新。
    //    调试瓦片最高级别、检查 maxNativeZoom 设置是否合理时很好用。
    //
    //    使用示例:
    //      L.control.zoomIndicator({ position: 'topleft' }).addTo(map);
    //
    //    自定义显示文字:
    //      L.control.zoomIndicator({
    //        position: 'bottomright',
    //        prefix: 'Zoom: ',
    //        suffix: ''
    //      }).addTo(map);
    //
    //    样式说明:
    //    控件使用 .leaflet-control-zoomindicator CSS 类名，
    //    可以通过外部样式表覆盖默认的半透明黑底白字样式。
    // =========================================================
    L.Control.ZoomIndicator = L.Control.extend({
        options: {
            position: 'topleft',
            prefix: '当前缩放: ',
            suffix: ' 级'
        },
        onAdd: function (map) {
            var div = L.DomUtil.create('div', 'leaflet-control-zoomindicator');
            div.style.cssText = 'background:rgba(0,0,0,0.7);color:#fff;padding:6px 10px;' +
                'font-size:13px;border-radius:4px;font-weight:bold;';
            div.textContent = this.options.prefix + map.getZoom() + this.options.suffix;

            this._map = map;
            this._div = div;

            // zoomend 事件在每次缩放动画完成后触发，保证显示的是最终级别
            map.on('zoomend', this._update, this);
            return div;
        },
        onRemove: function (map) {
            map.off('zoomend', this._update, this);
        },
        _update: function () {
            this._div.textContent = this.options.prefix + this._map.getZoom() + this.options.suffix;
        }
    });

    L.control.zoomIndicator = function (options) {
        return new L.Control.ZoomIndicator(options);
    };

    // =========================================================
    // 7. 方向箭头绘制工具: L.polylineDecorator()
    //
    //    沿折线按固定像素间距放置 SVG 三角形箭头。
    //    箭头间距和大小固定像素值，缩放时密度自适应，方向沿路径段自然。
    //
    //    与高德 showDir 效果接近：
    //      - 基准像素间距 40px，zoom 超过 13 后每级 +15px，缩放时箭头密度自适应
    //      - SVG 三角形通过绝对定位 div 渲染，方向基于当前路径段
    //      - 返回单个 L.Layer 实例（ArrowLayer），可直接 addTo(map)
    //
    //    使用示例:
    //      var arrows = L.polylineDecorator(null, path_points, {
    //          color: '#fff',          // 箭头颜色，默认 #fff
    //          pane: 'arrowPane',      // 可选 leaflet pane
    //          pixelInterval: 40       // 基准箭头间距（像素），默认 40
    //      });
    //      arrows.addTo(map);
    //
    //    注意:
    //      - 调用者负责在切换 CRS 时删除旧箭头 + 重新调用
    //      - 如果指定 pane，调用者需要先 map.createPane('arrowPane')
    // =========================================================

    L.polylineDecorator = function (polyline, pathPoints, options) {
        if (!pathPoints || pathPoints.length < 2) return L.layerGroup();

        var opts = L.extend({
            color: '#fff',
            pane: 'overlayPane',
            pixelInterval: 40
        }, options || {});

        var ArrowLayer = L.Layer.extend({
            initialize: function () {
                this._points = pathPoints;
            },

            onAdd: function (map) {
                this._map = map;
                this._container = L.DomUtil.create('div', 'leaflet-zoom-animated');
                this._container.style.cssText =
                    'position:absolute;top:0;left:0;width:100%;height:100%;pointer-events:none;' +
                    'transition:transform 0s;';
                map.on('zoom', this._rebuild, this);
                map.getPane(opts.pane).appendChild(this._container);
                this._rebuild();
            },

            onRemove: function (map) {
                map.off('zoom', this._rebuild, this);
                if (this._container && this._container.parentNode) {
                    this._container.parentNode.removeChild(this._container);
                }
            },

            _rebuild: function () {
                while (this._container.firstChild) {
                    this._container.removeChild(this._container.firstChild);
                }
                var map = this._map;
                var pts = this._points;
                if (!map || pts.length < 2) return;

                var zoom = map.getZoom();
                var refLat = pts[0][0];
                var metersPerPixel = 40075016.686 * Math.cos(refLat * Math.PI / 180) / (256 * Math.pow(2, zoom));
                var latPerPixel = metersPerPixel / 111320.0;
                var lngPerPixel = latPerPixel / Math.cos(refLat * Math.PI / 180);

                // 动态密度：以 zoom=13 为基准(40px)，缩小不变，放大每+1 级+15px
                var iv = opts.pixelInterval + Math.max(0, zoom - 13) * 15;
                var accumulated = 0;
                var frag = document.createDocumentFragment();

                for (var i = 0; i < pts.length - 1; i++) {
                    var a = pts[i], b = pts[i + 1];
                    var dLat = b[0] - a[0], dLng = b[1] - a[1];
                    var segPx = Math.sqrt(
                        (dLat / latPerPixel) * (dLat / latPerPixel) +
                        (dLng / lngPerPixel) * (dLng / lngPerPixel)
                    );
                    if (segPx < 1) { accumulated += segPx; continue; }

                    var ptA = map.latLngToLayerPoint(L.latLng(a[0], a[1]));
                    var ptB = map.latLngToLayerPoint(L.latLng(b[0], b[1]));
                    var angle = Math.atan2(ptB.y - ptA.y, ptB.x - ptA.x) * 180 / Math.PI;

                    while (accumulated < segPx) {
                        var t = accumulated / segPx;
                        var pxPt = map.latLngToLayerPoint(L.latLng(a[0] + dLat * t, a[1] + dLng * t));
                        var div = document.createElement('div');
                        div.style.cssText =
                            'position:absolute;left:' + (pxPt.x - 4) + 'px;top:' + (pxPt.y - 4) + 'px;' +
                            'width:8px;height:8px;line-height:0;pointer-events:none;' +
                            'transform:rotate(' + angle + 'deg);transform-origin:center center;';
                        var svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
                        svg.setAttribute('width', '8');
                        svg.setAttribute('height', '8');
                        svg.setAttribute('viewBox', '-4 -4 8 8');
                        var polygon = document.createElementNS('http://www.w3.org/2000/svg', 'polygon');
                        polygon.setAttribute('points', '4,0 -3,-3 -3,3');
                        polygon.setAttribute('fill', opts.color);
                        polygon.setAttribute('stroke', 'rgba(0,0,0,0.35)');
                        polygon.setAttribute('stroke-width', '0.6');
                        polygon.setAttribute('stroke-linejoin', 'round');
                        svg.appendChild(polygon);
                        div.appendChild(svg);
                        frag.appendChild(div);
                        accumulated += iv;
                    }
                    accumulated -= segPx;
                }
                this._container.appendChild(frag);
            }
        });

        return new ArrowLayer();
    };

    // =========================================================
    // 8. 坐标系转换辅助函数: L.CRSCoordHelper
    //
    //    自动根据 sourceSwitcher.getActiveKey() 选择正确的 GCJ-02→目标转换。
    //    避免每个页面都重复 toMapCoords / gcj02ToMap / wgs84ToMap 逻辑。
    //
    //    使用方式:
    //      // 预先注册 sourceSwitcher
    //      L.CRSCoordHelper.setSwitcher(sourceSwitcher);
    //
    //      // 后端 GCJ-02 → 当前地图 CRS
    //      var c = L.CRSCoordHelper.gcj02(116.397, 39.908);
    //      L.marker([c.lat, c.lng]).addTo(map);
    //
    //      // 天地图 API WGS-84 → 当前地图 CRS
    //      var c = L.CRSCoordHelper.wgs84(116.391, 39.913);
    //      L.marker([c.lat, c.lng]).addTo(map);
    // =========================================================

    L.CRSCoordHelper = {
        _switcher: null,

        setSwitcher: function (switcher) { this._switcher = switcher; },

        _activeKey: function () {
            return this._switcher ? this._switcher.getActiveKey() : null;
        },

        gcj02: function (lng, lat) {
            var k = this._activeKey();
            if (k === 'TianDiTu') return L.ChinaCRSTransform.gcj02ToWgs84(lng, lat);
            if (k === 'Baidu.Normal') return L.ChinaCRSTransform.gcj02ToBd09(lng, lat);
            return { lng: lng, lat: lat };
        },

        wgs84: function (lng, lat) {
            var k = this._activeKey();
            if (k === 'TianDiTu') return { lng: lng, lat: lat };
            if (k === 'Baidu.Normal') return L.ChinaCRSTransform.wgs84ToBd09(lng, lat);
            return L.ChinaCRSTransform.wgs84ToGcj02(lng, lat);
        }
    };

    return L;

}));

/*
================================================================
使用示例
================================================================

1. 高德地图（无需 key，直接使用，建议仅用于非商用场景）:

    var map = L.map('map', { crs: L.CRS.EPSG3857 }).setView([39.9, 116.4], 10);
    L.tileLayer.chinaProvider('AMap.Normal').addTo(map);

1.5 腾讯地图（坐标系同为 GCJ-02，用法和高德一致，同样无需 key）:

    var map = L.map('map', { crs: L.CRS.EPSG3857 }).setView([39.9, 116.4], 10);
    L.tileLayer.chinaProvider('Tencent.Normal').addTo(map);

2. 天地图（必须传入自己申请的 key）:

    L.tileLayer.chinaProvider('TianDiTu.Normal.Map', {
        key: '你自己申请的天地图key'
    }).addTo(map);
    // 注记层通常叠加在底图之上
    L.tileLayer.chinaProvider('TianDiTu.Normal.Annotion', {
        key: '你自己申请的天地图key'
    }).addTo(map);

3. 百度地图（必须先引入 proj4.js 和 proj4leaflet.js，再引入本文件，
   且需要单独使用 Baidu 专用 CRS 初始化地图，不能和高德/天地图共用
   同一个 map 实例）:

    <script src="https://cdnjs.cloudflare.com/ajax/libs/proj4js/2.9.0/proj4.js"></script>
    <script src="https://cdnjs.cloudflare.com/ajax/libs/proj4leaflet/1.0.2/proj4leaflet.js"></script>
    <script src="Leaflet.ChinaTiles.js"></script>

    var baiduMap = L.map('map', { crs: L.CRS.Baidu }).setView([39.9, 116.4], 10);
    L.tileLayer.chinaProvider('Baidu.Normal').addTo(baiduMap);

4. 坐标系转换（在任何坐标系之间打点对比）:

    // 我在高德地图上看到一个点 (116.397, 39.908),想知道它在百度地图上对应的坐标
    var bd = L.ChinaCRSTransform.gcj02ToBd09(116.397, 39.908);
    // 在百度地图实例上打点
    L.marker([bd.lat, bd.lng]).addTo(baiduMap);

5. 探测瓦片可用级别:

    L.ChinaTiles.probeZoom(map, { lat: 39.9, lng: 116.4 }, 'AMap.Normal', {}, 10, 20)
        .then(function (results) {
            var maxOk = L.ChinaTiles.getMaxOkZoom(results);
            console.log('高德地图在 (39.9, 116.4) 的最高可用级别: ' + maxOk + ' 级');
        });

6. 缩放级别显示控件:

    L.control.zoomIndicator({ position: 'topleft' }).addTo(map);
    // 左上角显示: "当前缩放: 16 级"


================================================================
重要限制说明
================================================================

1. 高德:
   本插件直接调用高德网页端内部瓦片地址，不经过官方开放平台 Key 鉴权。
   这不是高德官方支持的合规接入方式，存在被随时限制/封锁的风险，
   且不符合高德服务条款中关于商用的要求。
   如果是正式对外产品，请改用高德开放平台官方 Web 服务 API。

2. 腾讯:
   与高德一样直接调用内部瓦片地址。同样是 GCJ-02 坐标系，
   但瓦片使用 TMS 编号，必须设置 tms: true，
   否则地图会显示到错误的地理位置。
   商用请改用腾讯位置服务官方 API + Key。

3. 百度:
   百度地图使用与标准 WGS84 / EPSG:3857 不同的椭球参数，且瓦片原点
   定义方式也不同，因此必须依赖 proj4 + proj4leaflet 精确计算投影，
   不能用简化公式替代（简化公式会导致瓦片请求坐标完全对不上，
   显示空白，初版实现已修正）。
   百度图层必须配合 L.CRS.Baidu 使用，不能和高德 / 天地图 / OSM 等
   使用同一个 L.CRS.EPSG3857 的地图实例混用，否则会出现瓦片错位。
   与高德、腾讯一样，Baidu.Normal 直接调用百度网页端内部瓦片地址，
   未经过百度地图开放平台 ak 鉴权，不属于官方支持的合规接入方式，
   存在被限制/封锁的风险，也可能违反百度服务条款；正式产品请改用官方 API。

4. 天地图:
   天地图强制要求 key，请自行前往
   https://www.tianditu.gov.cn/ 申请开发者账号并绑定域名白名单。
   本插件不内置任何测试 key，避免像 htoooth/Leaflet.ChineseTmsProviders
   那样因为内置 key 失效导致示例长期无法使用。

5. 建议:
   将此文件视为你自己维护的起点，而不是"装完就不用管"的第三方依赖。
   如果高德 / 百度接口地址发生变化，直接改 Providers 配置表里对应的
   url 模板即可，不需要等待任何第三方仓库更新。
================================================================
*/
