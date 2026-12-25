/*!
 * Map Source Switcher for Leaflet.ChinaTiles
 * 地图源切换控件 — 左上角下拉菜单
 * 支持: 高德 / 腾讯 / 天地图 / 百度
 * 选择自动保存到 localStorage，下次打开时复用
 *
 * Copyright (C) 2026 Zhan Kui <solin.zhan@gmail.com>
 *
 * 本文件属于 Leaflet.ChinaTiles 项目，依据 GNU Affero General Public License
 * v3.0（AGPL-3.0）授权，详见项目根目录 LICENSE 文件。
 * 本程序按"现状"提供，不附带任何明示或暗示的担保。
 *
 * 坐标系说明:
 *   - 后端 API 返回 GCJ-02 坐标
 *   - 高德/腾讯: GCJ-02，无需转换
 *   - 天地图:   WGS-84，需 GCJ-02 → WGS-84
 *   - 百度:     BD-09， 需 GCJ-02 → BD-09，且需重建 map (crs: L.CRS.Baidu)
 *
 * 使用方式:
 *   var switcher = L.control.mapSourceSwitcher({
 *       tiandituKeyLoader: function(callback) {
 *           fetch('/api/tianditu-key')
 *               .then(function(r) { return r.text(); })
 *               .then(function(k) { callback(k); });
 *       },
 *       onMapRecreate: function(newMap) { map = newMap; redraw(); },
 *       onSourceChange: function(map) { redraw(); }
 *   }).addTo(map);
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

    function injectCSS() {
        if (document.getElementById('map-source-switcher-css')) return;
        var css = [
            '.leaflet-control-map-source { clear: none; }',
            '.leaflet-control-map-source select {',
                'padding: 4px 6px; border: 2px solid rgba(0,0,0,0.2); border-radius: 4px;',
                'background: #fff; color: #333; font-size: 12px; cursor: pointer; outline: none;',
                'max-width: 90px; font-family: "Microsoft YaHei","PingFang SC","Helvetica Neue",sans-serif;',
            '}',
            '.leaflet-control-map-source select:hover { border-color: rgba(0,0,0,0.4); }'
        ].join('');
        var style = document.createElement('style');
        style.id = 'map-source-switcher-css';
        style.textContent = css;
        document.head.appendChild(style);
    }

    function getBaiduCRSSafe() {
        try { return typeof L.Proj !== 'undefined'; } catch(e) { return false; }
    }

    function storageGet(key) {
        try {
            return (typeof localStorage !== 'undefined') ? localStorage.getItem(key) : null;
        } catch (e) {
            return null;
        }
    }

    function storageSet(key, value) {
        try {
            if (typeof localStorage !== 'undefined') localStorage.setItem(key, value);
        } catch (e) {
            // 隐私模式或存储被禁用时忽略写入失败
        }
    }

    function getCoordConverter(fromCrs, toCrs) {
        if (fromCrs === toCrs) return null;
        var T = L.ChinaCRSTransform;
        if (fromCrs === 'gcj02' && toCrs === 'wgs84') return function(lng, lat) { return T.gcj02ToWgs84(lng, lat); };
        if (fromCrs === 'wgs84' && toCrs === 'gcj02') return function(lng, lat) { return T.wgs84ToGcj02(lng, lat); };
        if (fromCrs === 'gcj02' && toCrs === 'bd09')  return function(lng, lat) { return T.gcj02ToBd09(lng, lat); };
        if (fromCrs === 'bd09'  && toCrs === 'gcj02') return function(lng, lat) { return T.bd09ToGcj02(lng, lat); };
        if (fromCrs === 'wgs84' && toCrs === 'bd09')  return function(lng, lat) { return T.wgs84ToBd09(lng, lat); };
        if (fromCrs === 'bd09'  && toCrs === 'wgs84') return function(lng, lat) { return T.bd09ToWgs84(lng, lat); };
        return null;
    }

    function appendControlToCorner(map, controlContainer, position) {
        var cornerClasses = {
            topleft: 'leaflet-top leaflet-left',
            topright: 'leaflet-top leaflet-right',
            bottomleft: 'leaflet-bottom leaflet-left',
            bottomright: 'leaflet-bottom leaflet-right'
        };
        var cls = cornerClasses[position] || cornerClasses.topleft;
        var selector = '.' + cls.split(' ').join('.');
        var corner = map.getContainer().querySelector(selector);
        (corner || map.getContainer()).appendChild(controlContainer);
    }

    function buildSources(tiandituKey) {
        var list = [];
        // 天地图优先（无需 key 时不出现）
        if (tiandituKey) {
            list.push({ key: 'TianDiTu', label: '天地图', crs: 'wgs84', createLayer: function() {
                return L.layerGroup([
                    L.tileLayer.chinaProvider('TianDiTu.Normal.Map',      { key: tiandituKey, maxZoom: 18 }),
                    L.tileLayer.chinaProvider('TianDiTu.Normal.Annotion', { key: tiandituKey, maxZoom: 18 })
                ]);
            }});
        }
        list.push(
            { key: 'AMap.Normal',    label: '高德', crs: 'gcj02', createLayer: function() { return L.tileLayer.chinaProvider('AMap.Normal',    { maxZoom: 20 }); }},
            { key: 'Tencent.Normal', label: '腾讯', crs: 'gcj02', createLayer: function() { return L.tileLayer.chinaProvider('Tencent.Normal', { maxZoom: 20 }); }}
        );
        if (getBaiduCRSSafe()) {
            list.push({ key: 'Baidu.Normal', label: '百度', crs: 'bd09', createLayer: function() {
                return L.tileLayer.chinaProvider('Baidu.Normal');
            }, isBaidu: true });
        }
        return list;
    }

    L.Control.MapSourceSwitcher = L.Control.extend({
        options: {
            position: 'topleft',
            tiandituKey: null,
            tiandituKeyLoader: null,
            onMapRecreate: null,     // 百度↔非百度切换时回调 (必然重建 map)
            onSourceChange: null     // 非百度间切换时回调 (只换图层，不重建，用于重新转换 marker 坐标)
        },

        initialize: function (options) {
            L.setOptions(this, options);
            injectCSS();
            this._tiandituKey = this.options.tiandituKey || null;
            this._tiandituKeyLoader = this.options.tiandituKeyLoader || null;
            this._sources = buildSources(this._tiandituKey);
            this._layer = null;
            var saved = storageGet(STORAGE_KEY);
            var validKeys = this._sources.map(function(s) { return s.key; });
            this._activeKey = (saved && validKeys.indexOf(saved) !== -1) ? saved : this._sources[0].key;
        },

        onAdd: function (map) {
            this._map = map;
            var container = L.DomUtil.create('div', 'leaflet-control-map-source');
            this._select = L.DomUtil.create('select', '', container);
            var self = this;

            L.DomEvent.on(this._select, 'change', function(e) {
                L.DomEvent.stopPropagation(e);
                self.switchTo(self._select.value);
            });
            L.DomEvent.disableClickPropagation(container);
            L.DomEvent.disableScrollPropagation(container);

            if (!this._tiandituKey && this._tiandituKeyLoader) {
                this._renderSelect();
                this._initDefaultLayer();
                this._tiandituKeyLoader(function(loadedKey) {
                    if (loadedKey) {
                        self._tiandituKey = loadedKey;
                        self._sources = buildSources(loadedKey);
                        self._renderSelect();
                        // 如果用户没有选择过（localStorage 为空）或之前选的是天地图，切到天地图
                        var saved = storageGet(STORAGE_KEY);
                        if (!saved || saved === 'TianDiTu') {
                            self.switchTo('TianDiTu');
                        }
                    }
                });
            } else {
                this._renderSelect();
                this._initDefaultLayer();
            }
            return container;
        },

        _renderSelect: function() {
            var self = this;
            while (this._select.firstChild) this._select.removeChild(this._select.firstChild);
            this._sources.forEach(function(src) {
                var opt = L.DomUtil.create('option', '', self._select);
                opt.value = src.key;
                opt.textContent = src.label;
                if (src.key === self._activeKey) opt.selected = true;
            });
        },

        _initDefaultLayer: function() {
            var src = this._getSource(this._activeKey);
            if (src && src.isBaidu) {
                this._layer = src.createLayer();
                this._pendingBaiduInit = true;
                var self = this;
                var initKey = this._activeKey;
                this._pendingBaiduTimer = setTimeout(function() {
                    self._pendingBaiduTimer = null;
                    if (self._pendingBaiduInit && self._activeKey === initKey) {
                        self._pendingBaiduInit = false;
                        self._rebuildMap(initKey);
                    }
                }, 0);
            } else if (src) {
                this._layer = src.createLayer();
                this._layer.addTo(this._map);
            }
        },

        _getSource: function(key) {
            for (var i = 0; i < this._sources.length; i++) { if (this._sources[i].key === key) return this._sources[i]; }
            return this._sources[0];
        },

        switchTo: function (key) {
            if (key === this._activeKey) return;
            var src = this._getSource(key);
            if (!src) return;

            var wasPendingBaidu = !!this._pendingBaiduInit;
            if (wasPendingBaidu) {
                this._pendingBaiduInit = false;
                if (this._pendingBaiduTimer) {
                    clearTimeout(this._pendingBaiduTimer);
                    this._pendingBaiduTimer = null;
                }
            }

            var prevSrc = this._getSource(this._activeKey);
            var wasBaidu = !wasPendingBaidu && prevSrc && prevSrc.isBaidu;
            var isBaidu  = src.isBaidu;

            if (wasBaidu || isBaidu) {
                // 仅百度 ↔ 非百度时需要重建 map（百度用 L.CRS.Baidu，其他用 EPSG:3857）
                this._rebuildMap(key);
            } else {
                // 高德/腾讯/天地图都使用 EPSG:3857，只需换瓦片图层 + 通知模板重绘
                var oldLayer = this._layer, newLayer;
                try { newLayer = src.createLayer(); } catch(e) {
                    console.error('[MapSourceSwitcher]', e);
                    if (this._select) this._select.value = this._activeKey;
                    return;
                }
                this._activeKey = key;
                storageSet(STORAGE_KEY, key);
                if (this._select) this._select.value = key;
                if (oldLayer) this._map.removeLayer(oldLayer);
                this._layer = newLayer;
                this._layer.addTo(this._map);
                // 通知模板：坐标系变化，需要重新转换 marker/折线坐标
                if (typeof this.options.onSourceChange === 'function') {
                    this.options.onSourceChange(this._map);
                }
            }
        },

        _rebuildMap: function (newKey) {
            var oldMap = this._map, newSrc = this._getSource(newKey);
            if (!newSrc) return;
            var oldZoom = oldMap.getZoom(), container = oldMap.getContainer();

            // 保存控件容器
            var controlContainer = this.getContainer(), controlParent = controlContainer && controlContainer.parentNode;
            if (controlParent) controlParent.removeChild(controlContainer);

            // 转换视野中心：获取旧地图的实际中心，按旧→新坐标系转换
            var prevSrc = this._getSource(this._activeKey);
            var oldCrs = prevSrc ? prevSrc.crs : 'gcj02', newCrs = newSrc.crs;
            var oldCenter = oldMap.getCenter();
            var convert = getCoordConverter(oldCrs, newCrs) || function(l, a) { return {lng:l, lat:a}; };
            var center = convert(oldCenter.lng, oldCenter.lat);

            // 保留原地图配置项（minZoom / maxZoom / zoomControl / maxBounds 等），
            // 覆盖与新视图、坐标系相关的字段；不重新添加旧图层和旧 renderer
            var mapOpts = L.extend({}, oldMap.options);
            mapOpts.zoom = oldZoom;
            mapOpts.center = [center.lat, center.lng];
            mapOpts.crs = newSrc.isBaidu ? L.CRS.Baidu : L.CRS.EPSG3857;
            delete mapOpts.layers;
            delete mapOpts.renderer;

            // 销毁旧地图（及其上所有 layers）
            if (this._layer) oldMap.removeLayer(this._layer);
            oldMap.remove();

            // 创建新地图
            var newMap = L.map(container, mapOpts);

            this._map = newMap;
            this._activeKey = newKey;
            storageSet(STORAGE_KEY, newKey);
            if (this._select) this._select.value = newKey;

            this._layer = newSrc.createLayer();
            this._layer.addTo(newMap);

            if (controlContainer) {
                appendControlToCorner(newMap, controlContainer, this.options.position);
            }

            // 触发模板重绘——全部 marker/折线基于原始 GCJ-02 + toMapCoords(newCrs)
            if (typeof this.options.onMapRecreate === 'function') this.options.onMapRecreate(newMap);
        },

        toMapCoords: function (gcjLng, gcjLat) {
            var src = this._getSource(this._activeKey);
            if (!src) return { lng: gcjLng, lat: gcjLat };
            var crs = src.crs;
            if (crs === 'wgs84') return L.ChinaCRSTransform.gcj02ToWgs84(gcjLng, gcjLat);
            if (crs === 'bd09')  return L.ChinaCRSTransform.gcj02ToBd09(gcjLng, gcjLat);
            return { lng: gcjLng, lat: gcjLat };
        },

        getActiveKey: function () { return this._activeKey; },
        getMap:       function () { return this._map; }
    });

    L.control.mapSourceSwitcher = function (options) { return new L.Control.MapSourceSwitcher(options); };
    return L;
}));
