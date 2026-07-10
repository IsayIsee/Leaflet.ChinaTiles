/*!
 * Map Source Switcher for Leaflet.ChinaTiles
 * 地图源切换控件 — 左上角下拉菜单
 * 支持: 高德 / 腾讯 / 天地图 / 百度
 * 选择自动保存到 localStorage，下次打开时复用
 *
 * 使用方式:
 *   var switcher = L.control.mapSourceSwitcher({
 *       tiandituKey: '你的天地图key',    // 可选，不传则不含天地图选项
 *       onMapRecreate: function(newMap) { // 百度切换时重建 map 的回调
 *           map = newMap;
 *           data_refresh();
 *       }
 *   }).addTo(map);
 *
 * 坐标系说明:
 *   - 后端 API 返回 GCJ-02 坐标
 *   - 高德/腾讯: GCJ-02，无需转换
 *   - 天地图:   WGS-84，需 GCJ-02 → WGS-84
 *   - 百度:     BD-09， 需 GCJ-02 → BD-09，且需重建 map (crs: L.CRS.Baidu)
 *
 * 依赖:
 *   - Leaflet >= 1.0
 *   - Leaflet.ChinaTiles.js
 *   - 百度需要 proj4 + proj4leaflet (在 Leaflet.ChinaTiles.js 之前引入)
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

    var STORAGE_KEY = 'leaflet_chinatiles_map_source';

    // =========================================================
    // 内置 CSS
    // =========================================================
    function injectCSS() {
        if (document.getElementById('map-source-switcher-css')) return;
        var css = [
            '.leaflet-control-map-source { clear: none; }',
            '.leaflet-control-map-source select {',
                'padding: 4px 6px;',
                'border: 2px solid rgba(0,0,0,0.2);',
                'border-radius: 4px;',
                'background: #fff;',
                'color: #333;',
                'font-size: 12px;',
                'font-family: "Microsoft YaHei","PingFang SC","Helvetica Neue",sans-serif;',
                'cursor: pointer;',
                'outline: none;',
                'max-width: 90px;',
            '}',
            '.leaflet-control-map-source select:hover {',
                'border-color: rgba(0,0,0,0.4);',
            '}'
        ].join('');
        var style = document.createElement('style');
        style.id = 'map-source-switcher-css';
        style.textContent = css;
        document.head.appendChild(style);
    }

    // =========================================================
    // 坐标转换缓存（避免每次创建 marker 都查 key）
    // =========================================================

    // 安全检查: 不访问 L.CRS.Baidu（避免触发 lazy getter throw），
    // 直接检查 L.Proj（proj4leaflet 注入的）
    function getBaiduCRSSafe() {
        try {
            return typeof L.Proj !== 'undefined';
        } catch(e) {
            return false;
        }
    }

    function buildSources(tiandituKey) {
        var list = [
            { key: 'AMap.Normal',    label: '高德',   crs: 'gcj02',  createLayer: function() { return L.tileLayer.chinaProvider('AMap.Normal',    { maxZoom: 20 }); }},
            { key: 'Tencent.Normal', label: '腾讯',   crs: 'gcj02',  createLayer: function() { return L.tileLayer.chinaProvider('Tencent.Normal', { maxZoom: 20 }); }}
        ];
        if (tiandituKey) {
            list.push({ key: 'TianDiTu', label: '天地图', crs: 'wgs84', createLayer: function() {
                return L.layerGroup([
                    L.tileLayer.chinaProvider('TianDiTu.Normal.Map',      { key: tiandituKey, maxZoom: 18 }),
                    L.tileLayer.chinaProvider('TianDiTu.Normal.Annotion', { key: tiandituKey, maxZoom: 18 })
                ]);
            }});
        }
        // 百度: getBaiduCRSSafe() check
        if (getBaiduCRSSafe()) {
            list.push({ key: 'Baidu.Normal', label: '百度', crs: 'bd09', createLayer: function() {
                return L.tileLayer.chinaProvider('Baidu.Normal');
            }, isBaidu: true });
        }
        return list;
    }

    // =========================================================
    // 控件定义
    // =========================================================
    L.Control.MapSourceSwitcher = L.Control.extend({
        options: {
            position: 'topleft',
            tiandituKey: null,
            onMapRecreate: null   // function(newMap) — 百度切换时回调
        },

        initialize: function (options) {
            L.setOptions(this, options);
            injectCSS();

            this._sources = buildSources(this.options.tiandituKey);
            this._layer = null;       // 当前 tile layer / layerGroup
            this._featureGroups = []; // 注册的 featureGroup，百度切换时自动迁移

            // 读取持久化选择
            var saved = localStorage.getItem(STORAGE_KEY);
            var validKeys = this._sources.map(function(s) { return s.key; });
            this._activeKey = (saved && validKeys.indexOf(saved) !== -1) ? saved : this._sources[0].key;
        },

        onAdd: function (map) {
            this._map = map;
            var container = L.DomUtil.create('div', 'leaflet-control-map-source');
            var select = L.DomUtil.create('select', '', container);

            var self = this;
            this._sources.forEach(function(src) {
                var opt = L.DomUtil.create('option', '', select);
                opt.value = src.key;
                opt.textContent = src.label;
                if (src.key === self._activeKey) opt.selected = true;
            });

            L.DomEvent.on(select, 'change', function(e) {
                L.DomEvent.stopPropagation(e);
                self.switchTo(select.value);
            });
            L.DomEvent.disableClickPropagation(container);
            L.DomEvent.disableScrollPropagation(container);

            // 首次激活
            var src = this._getSource(this._activeKey);
            if (src.isBaidu) {
                // 首次加载就是百度：先放一个占位 layer，等 initMap 里重建
                this._layer = src.createLayer();
                this._layer.addTo(map);
            } else {
                this._layer = src.createLayer();
                this._layer.addTo(map);
            }

            this._select = select;
            return container;
        },

        _getSource: function(key) {
            for (var i = 0; i < this._sources.length; i++) {
                if (this._sources[i].key === key) return this._sources[i];
            }
            return this._sources[0];
        },

        /**
         * 切换到指定地图源
         * @param {String} key
         */
        switchTo: function (key) {
            if (key === this._activeKey) return;
            var src = this._getSource(key);
            if (!src) return;

            var wasBaidu = this._getSource(this._activeKey).isBaidu;
            var isBaidu  = src.isBaidu;

            if (wasBaidu || isBaidu) {
                // 百度 ↔ 非百度：需要重建 map
                this._rebuildMap(key);
            } else {
                // 非百度之间切换：只换 tile layer
                // 延迟执行，让 select 的原生 change 行为先完成，避免 select 重置
                var self = this;
                var oldLayer = this._layer;
                var newLayer = src.createLayer();
                this._activeKey = key;
                localStorage.setItem(STORAGE_KEY, key);
                if (this._select) this._select.value = key;
                setTimeout(function() {
                    if (oldLayer) self._map.removeLayer(oldLayer);
                    self._layer = newLayer;
                    self._layer.addTo(self._map);
                }, 0);
            }
        },

        /**
         * 百度切换时重建地图
         */
        _rebuildMap: function (newKey) {
            var oldMap = this._map;
            var newSrc = this._getSource(newKey);
            var oldCenter = oldMap.getCenter();
            var oldZoom   = oldMap.getZoom();
            var container = oldMap.getContainer();

            // 1. 从旧地图剥离所有 featureGroup
            var groups = this._featureGroups.slice();
            groups.forEach(function(g) {
                if (g && oldMap.hasLayer(g)) oldMap.removeLayer(g);
            });

            // 2. 坐标转换: GCJ-02 ↔ BD-09
            var convert;
            if (newSrc.isBaidu) {
                convert = function(lng, lat) { return L.ChinaCRSTransform.gcj02ToBd09(lng, lat); };
            } else {
                convert = function(lng, lat) { return L.ChinaCRSTransform.bd09ToGcj02(lng, lat); };
            }

            // 转换视野中心
            var c = convert(oldCenter.lng, oldCenter.lat);

            // 转换所有 featureGroup 中的 marker 坐标
            groups.forEach(function(g) {
                if (!g) return;
                g.eachLayer(function(layer) {
                    if (layer.getLatLng && layer.setLatLng) {
                        var ll = layer.getLatLng();
                        var nc = convert(ll.lng, ll.lat);
                        layer.setLatLng([nc.lat, nc.lng]);
                    }
                });
            });

            // 3. 移除旧图层
            if (this._layer) oldMap.removeLayer(this._layer);

            // 4. 销毁旧地图
            oldMap.remove();

            // 5. 创建新地图
            var mapOpts = { zoom: oldZoom, center: [c.lat, c.lng], zoomControl: false };
            if (newSrc.isBaidu) mapOpts.crs = L.CRS.Baidu;

            var newMap = L.map(container, mapOpts);

            // 6. 创建新图层
            this._layer = newSrc.createLayer();
            this._layer.addTo(newMap);

            // 7. 重新添加 featureGroup
            groups.forEach(function(g) {
                if (g) newMap.addLayer(g);
            });

            // 8. 重加基础控件（scale, zoom 等）
            //    注意: 这些控件在 initMap 中创建，回调中模板会重新添加
            //    这里只处理 tile layer 和 featureGroup 的迁移

            // 9. 更新引用
            this._map = newMap;
            this._activeKey = newKey;
            localStorage.setItem(STORAGE_KEY, newKey);
            if (this._select) this._select.value = newKey;

            // 10. 触发回调，让模板重加控件并更新 map 变量
            if (typeof this.options.onMapRecreate === 'function') {
                this.options.onMapRecreate(newMap);
            }

            // 11. 清理旧地图 DOM 残留
            // L.map 的 remove() 已经处理了，这里不需要额外操作
        },

        /**
         * 将后端 API 返回的 GCJ-02 坐标转换为当前地图源坐标系
         * @param {Number} gcjLng - GCJ-02 经度
         * @param {Number} gcjLat - GCJ-02 纬度
         * @returns {{lng: Number, lat: Number}}
         */
        toMapCoords: function (gcjLng, gcjLat) {
            var crs = this._getSource(this._activeKey).crs;
            if (crs === 'gcj02') {
                return { lng: gcjLng, lat: gcjLat };
            } else if (crs === 'wgs84') {
                return L.ChinaCRSTransform.gcj02ToWgs84(gcjLng, gcjLat);
            } else if (crs === 'bd09') {
                return L.ChinaCRSTransform.gcj02ToBd09(gcjLng, gcjLat);
            }
            return { lng: gcjLng, lat: gcjLat };
        },

        /**
         * 注册 featureGroup，百度切换时自动迁移坐标
         * @param {L.FeatureGroup} group
         */
        registerFeatureGroup: function (group) {
            if (group && this._featureGroups.indexOf(group) === -1) {
                this._featureGroups.push(group);
            }
        },

        /**
         * 注销 featureGroup
         */
        unregisterFeatureGroup: function (group) {
            var idx = this._featureGroups.indexOf(group);
            if (idx !== -1) this._featureGroups.splice(idx, 1);
        },

        getActiveKey: function () { return this._activeKey; },
        getMap:       function () { return this._map; }
    });

    L.control.mapSourceSwitcher = function (options) {
        return new L.Control.MapSourceSwitcher(options);
    };

    return L;
}));
