import base64, http.server, json, os, socketserver, threading, sys
from playwright.sync_api import sync_playwright

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
PNG = base64.b64decode('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=')

class Quiet(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass

def start_server():
    os.chdir(ROOT)
    socketserver.TCPServer.allow_reuse_address = True
    srv = socketserver.TCPServer(('127.0.0.1', 0), Quiet)
    port = srv.server_address[1]
    t = threading.Thread(target=srv.serve_forever, daemon=True); t.start()
    return srv, port

results = []
def check(name, cond, detail=''):
    results.append((name, bool(cond), detail))
    print(('PASS' if cond else 'FAIL'), '-', name, ('' if cond else f':: {detail}'))

srv, port = start_server()
base = f'http://127.0.0.1:{port}'

with sync_playwright() as p:
    browser = p.chromium.launch(headless=True)

    # ---------- 插件 API 测试 ----------
    ctx = browser.new_context()
    page = ctx.new_page()
    errors = []
    page.on('pageerror', lambda e: errors.append(str(e)))
    tile_state = {'abort_high': True}
    def route_handler(route):
        url = route.request.url
        if url.startswith(base):
            route.continue_(); return
        if 'webrd' in url and 'appmaptile' in url:
            from urllib.parse import urlparse, parse_qs
            q = parse_qs(urlparse(url).query)
            z = int(q.get('z', ['0'])[0])
            if z <= 16:
                route.fulfill(status=200, content_type='image/png', body=PNG)
            else:
                route.abort()
            return
        route.abort()
    page.route('**/*', route_handler)
    page.goto(base + '/tests/plugin_test.html')
    page.wait_for_function('!!(window.L && L.ChinaTiles && L.tileLayer && L.tileLayer.chinaProvider)')

    r = page.evaluate(r'''() => {
      const out = {};
      // 1. 坐标转换互逆性
      const T = L.ChinaCRSTransform;
      const bd = T.gcj02ToBd09(116.397, 39.908);
      const back = T.bd09ToGcj02(bd.lng, bd.lat);
      out.gcj_bd_roundtrip = Math.abs(back.lng - 116.397) < 1e-6 && Math.abs(back.lat - 39.908) < 1e-6;
      const wgs = T.gcj02ToWgs84(116.397, 39.908);
      const back2 = T.wgs84ToGcj02(wgs.lng, wgs.lat);
      out.gcj_wgs_roundtrip = Math.abs(back2.lng - 116.397) < 1e-5 && Math.abs(back2.lat - 39.908) < 1e-5;
      const outChina = T.wgs84ToGcj02(-74.0, 40.7);
      out.out_of_china_unchanged = outChina.lng === -74.0 && outChina.lat === 40.7;
      out.wgs_gcj_shift = Math.abs(T.wgs84ToGcj02(116.397, 39.908).lng - 116.397) > 0.0001;

      // 2. Provider / key 安全
      const a = L.tileLayer.chinaProvider('AMap.Normal');
      out.amap_ok = a._url.indexOf('autonavi.com') !== -1;
      let threw = false;
      try { L.tileLayer.chinaProvider('TianDiTu.Normal.Map'); } catch (e) { threw = true; }
      out.tdt_requires_key = threw;
      const t = L.tileLayer.chinaProvider('TianDiTu.Normal.Map', { key: 'abcdef123456' });
      out.key_not_in_options = !('key' in t.options) && !('keyLoader' in t.options);
      out.key_masked = t._chinaKeyMasked === 'abcd***56';
      out.key_in_url = t._url.indexOf('tk=abcdef123456') !== -1;
      out.tencent_tms = L.tileLayer.chinaProvider('Tencent.Normal').options.tms === true;
      out.baidu_crs = !!L.CRS.Baidu;
      out.baidu_tms = L.tileLayer.chinaProvider('Baidu.Normal').options.tms === true;
      let unknownThrew = false;
      try { L.tileLayer.chinaProvider('Nope'); } catch (e) { unknownThrew = true; }
      out.unknown_provider_throws = unknownThrew;

      // keyLoader 重复回调
      let loaderCb;
      let multiErr = null;
      try {
        const kl = L.tileLayer.chinaProvider('TianDiTu.Normal.Map', { keyLoader: function(cb) { loaderCb = cb; } });
        loaderCb('firstKey12345');
        loaderCb('secondKey67890');
        out.keyloader_first_wins = kl._chinaKey === 'firstKey12345' && kl._url.indexOf('firstKey12345') !== -1;
      } catch (e) { multiErr = String(e); }
      out.keyloader_no_throw = multiErr === null;

      // 3. 地图与控件
      const map = L.map('map', { center: [39.908, 116.397], zoom: 12, minZoom: 3, maxZoom: 18 });
      window.__map = map;
      const zi = L.control.zoomIndicator().addTo(map);
      out.zoomindicator = document.querySelector('.leaflet-control-zoomindicator').textContent.indexOf('12') !== -1;

      // 4. 方向箭头（含恶意 color）
      const pts = [[39.9,116.3],[39.9,116.4],[39.95,116.4]];
      const arrows = L.polylineDecorator(null, pts, { color: '" onmouseover="window.__xss=1' }).addTo(map);
      out.arrows_is_layer = typeof arrows.addTo === 'function';
      const arrowEls = document.querySelectorAll('.leaflet-zoom-animated polygon');
      out.arrows_rendered = arrowEls.length > 0;
      out.arrows_no_injection = !document.querySelector('.leaflet-zoom-animated [onmouseover]') && document.querySelectorAll('.leaflet-zoom-animated img').length === 0;
      out.arrows_fill_attr = arrowEls.length > 0 && arrowEls[0].getAttribute('fill') === '" onmouseover="window.__xss=1';
      const emptyArrows = L.polylineDecorator(null, [[39.9,116.3]]);
      out.arrows_empty_layer = typeof emptyArrows.addTo === 'function';

      // 5. 地图源切换
      localStorage.removeItem('leaflet_chinatiles_map_source');
      const sw = L.control.mapSourceSwitcher({ tiandituKey: 'testkey' }).addTo(map);
      window.__sw = sw;
      out.switcher_added = !!document.querySelector('.leaflet-control-map-source select');
      out.switcher_initial_key = sw.getActiveKey() === 'TianDiTu';
      sw.switchTo('AMap.Normal');
      const afterAmap = sw.getActiveKey();
      sw.switchTo('Tencent.Normal');
      const mapLayers1 = []; sw.getMap().eachLayer(l => { if (l instanceof L.TileLayer) mapLayers1.push(l); });
      out.switch_amap_then_tencent = afterAmap === 'AMap.Normal' && sw.getActiveKey() === 'Tencent.Normal' && mapLayers1.length === 1 && mapLayers1[0]._url.indexOf('gtimg') !== -1;
      sw.switchTo('Baidu.Normal');
      const bmap = sw.getMap();
      const bLayers = []; bmap.eachLayer(l => { if (l instanceof L.TileLayer) bLayers.push(l); });
      out.switch_baidu_crs = bmap.options.crs === L.CRS.Baidu;
      out.switch_baidu_layer = bLayers.length === 1 && bLayers[0].options.tms === true && bLayers[0]._url.indexOf('bdimg') !== -1;
      out.switch_baidu_preserve_opts = bmap.options.minZoom === 3 && bmap.options.maxZoom === 18;
      out.switch_baidu_zoom_control = !!bmap.zoomControl;
      out.switch_baidu_control_moved = document.querySelector('#map .leaflet-control-map-source select') !== null;
      const c = bmap.getCenter();
      const exp = T.gcj02ToBd09(116.397, 39.908);
      out.switch_baidu_center_converted = Math.abs(c.lng - exp.lng) < 0.01 && Math.abs(c.lat - exp.lat) < 0.01;

      // 百度 ↔ 高德 ↔ 腾讯 快速切换（回归竞态）
      sw.switchTo('AMap.Normal');
      sw.switchTo('Tencent.Normal');
      const fmap = sw.getMap();
      const fLayers = []; fmap.eachLayer(l => { if (l instanceof L.TileLayer) fLayers.push(l); });
      out.switch_baidu_back_rapid = fmap.options.crs === L.CRS.EPSG3857 && sw.getActiveKey() === 'Tencent.Normal' && fLayers.length === 1 && fLayers[0]._url.indexOf('gtimg') !== -1;

      // 非法 key 被拒绝
      const beforeKey = sw.getActiveKey();
      sw.switchTo('NoSuchSource');
      out.switch_invalid_rejected = sw.getActiveKey() === beforeKey;

      // toMapCoords
      const mc = sw.toMapCoords(116.397, 39.908);
      out.toMapCoords_tencent_identity = Math.abs(mc.lng - 116.397) < 1e-9 && Math.abs(mc.lat - 39.908) < 1e-9;

      // CRSCoordHelper
      L.CRSCoordHelper.setSwitcher(sw);
      const hc = L.CRSCoordHelper.gcj02(116.397, 39.908);
      out.helper_amap = Math.abs(hc.lng - 116.397) < 1e-9;
      sw.switchTo('Baidu.Normal');
      const hb = L.CRSCoordHelper.gcj02(116.397, 39.908);
      out.helper_baidu = Math.abs(hb.lng - T.gcj02ToBd09(116.397, 39.908).lng) < 1e-9;

      // probeZoom（使用 route 拦截）
      window.__probeMap = sw.getMap();
      return out;
    }''')
    for k, v in r.items():
        check('plugin.' + k, v is True, repr(v))

    unk = page.evaluate("() => L.ChinaTiles.probeZoom(null, {lat:39.9,lng:116.4}, 'Nope').then(function(){return false;}, function(e){return e instanceof Error;})")
    check('plugin.probe_unknown_rejects', unk is True, repr(unk))
    # probeZoom 异步
    pr = page.evaluate('''() => L.ChinaTiles.probeZoom(window.__map, {lat:39.9,lng:116.4}, 'AMap.Normal', {}, 15, 17).then(res => ({res, max: L.ChinaTiles.getMaxOkZoom(res)}))''')
    check('plugin.probeZoom_results', [x['ok'] for x in pr['res']] == [True, True, False] and pr['max'] == 16, json.dumps(pr))
    check('plugin.probeZoom_reason', pr['res'][2].get('reason') in ('error', 'timeout'), json.dumps(pr))
    check('plugin.no_page_errors', len(errors) == 0, '; '.join(errors))
    ctx.close()

    # ---------- localStorage 不可用环境 ----------
    ctx2 = browser.new_context()
    ctx2.add_init_script("Object.defineProperty(window, 'localStorage', { get() { throw new Error('blocked'); } });")
    p2 = ctx2.new_page()
    errs2 = []
    p2.on('pageerror', lambda e: errs2.append(str(e)))
    p2.route('**/*', lambda route: route.continue_() if route.request.url.startswith(base) else route.abort())
    p2.goto(base + '/tests/plugin_test.html')
    p2.wait_for_function('!!(window.L && L.tileLayer && L.tileLayer.chinaProvider)')
    r2 = p2.evaluate('''() => {
      const map = L.map('map', { center: [39.908, 116.397], zoom: 12 });
      const sw = L.control.mapSourceSwitcher().addTo(map);
      sw.switchTo('Tencent.Normal');
      return { ok: sw.getActiveKey() === 'Tencent.Normal', noThrow: true };
    }''')
    check('localStorage.unavailable', r2['ok'] and r2['noThrow'], json.dumps(r2))
    check('localStorage.no_page_errors', len(errs2) == 0, '; '.join(errs2))
    ctx2.close()

    # ---------- 示例页 ----------
    ctx3 = browser.new_context()
    p3 = ctx3.new_page()
    errs3 = []
    p3.on('pageerror', lambda e: errs3.append(str(e)))
    p3.route('**/*', lambda route: route.continue_() if route.request.url.startswith(base) else route.abort())
    p3.goto(base + '/examples/index.html')
    p3.wait_for_function('!!(window.L) && document.querySelectorAll("#tabs button").length === 4')
    ex = p3.evaluate('''() => {
      const res = {};
      res.tabs = document.querySelectorAll('#tabs button').length;
      res.maps = document.querySelectorAll('.mapPane.leaflet-container').length;
      res.zoomIndicators = document.querySelectorAll('.leaflet-control-zoomindicator').length;
      // 非法坐标被拒绝
      const inp = document.getElementById('coordInput');
      inp.value = '39.9087,116.3975abc';
      document.getElementById('addMarkerBtn').click();
      res.invalid_rejected = document.getElementById('coordMsg').textContent.indexOf('格式错误') !== -1;
      // 越界坐标被拒绝
      inp.value = '95,116.3975';
      document.getElementById('addMarkerBtn').click();
      res.range_rejected = document.getElementById('coordMsg').textContent.indexOf('格式错误') !== -1;
      // 合法坐标打点
      inp.value = '39.9087,116.3975';
      document.getElementById('addMarkerBtn').click();
      res.marker_placed = document.querySelectorAll('.leaflet-marker-icon').length >= 3;
      // Tab 切换
      document.querySelector('#tabs button[data-pane="baidu"]').click();
      res.baidu_tab_active = document.getElementById('baidu').classList.contains('active');
      // 天地图填 key 后应用
      document.getElementById('tiandituKey').value = 'demokey123';
      document.getElementById('applyKeyBtn').click();
      res.tianditu_map = !!document.querySelector('#tianditu.leaflet-container');
      return res;
    }''')
    for k, v in ex.items():
        check('example.' + k, v is True or (isinstance(v, int) and v > 0), repr(v))
    # 瓦片探测按钮
    p3.click('#probeZoomBtn')
    p3.wait_for_function("document.getElementById('probeResult').textContent.indexOf('高德') !== -1", timeout=15000)
    probe_text = p3.inner_text('#probeResult')
    check('example.probe_results', all(x in probe_text for x in ['高德', '腾讯', '百度', '最高可用']), probe_text[:200])
    check('example.no_page_errors', len(errs3) == 0, '; '.join(errs3))
    ctx3.close()

    browser.close()
srv.shutdown()

failed = [n for n, ok, _ in results if not ok]
print(f'\n总计 {len(results)} 项，通过 {len(results)-len(failed)} 项，失败 {len(failed)} 项')
if failed:
    print('失败项:', failed)
    sys.exit(1)
