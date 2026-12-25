# 测试

本项目使用 Playwright + Chromium 无头浏览器运行端到端测试，覆盖：

- 坐标系转换互逆性（BD-09 / GCJ-02 / WGS-84）与境外坐标行为
- Provider 配置、天地图 key 校验、key 脱敏、`keyLoader` 重复回调
- 百度专用 CRS、方向箭头渲染（含颜色参数注入检查）、缩放级别控件
- 地图源切换：高德/腾讯/百度切换、百度重建地图后的配置与控件保留、快速连续切换、非法 key
- `localStorage` 不可用环境
- `L.ChinaTiles.probeZoom` 探测流程（瓦片请求通过路由模拟，不依赖真实图商网络）
- 示例页 `examples/index.html` 的 Tab 切换、坐标校验、打点和探测结果展示

## 运行方式

环境要求：Python 3、[uv](https://docs.astral.sh/uv/)、Playwright 及 Chromium。测试环境放在被 `.gitignore` 忽略的 `tmp/` 中，不影响仓库文件。

```bash
# 1. 创建临时虚拟环境并安装 Playwright
uv venv tmp/.venv
uv pip install --python tmp/.venv/bin/python playwright

# 2. 下载 Chromium 无头浏览器到 tmp/
PLAYWRIGHT_BROWSERS_PATH="$PWD/tmp/.pw-browsers" tmp/.venv/bin/playwright install chromium

# 3. 运行测试
PLAYWRIGHT_BROWSERS_PATH="$PWD/tmp/.pw-browsers" tmp/.venv/bin/python tests/run_tests.py
```

国内网络访问 PyPI / Playwright 下载源较慢时，可使用镜像：

```bash
uv pip install --python tmp/.venv/bin/python --index-url https://mirrors.aliyun.com/pypi/simple/ playwright
PLAYWRIGHT_BROWSERS_PATH="$PWD/tmp/.pw-browsers" \
  PLAYWRIGHT_DOWNLOAD_HOST=https://npmmirror.com/mirrors/playwright \
  tmp/.venv/bin/playwright install chromium
```

## 文件说明

- `run_tests.py` — 测试主脚本，内置静态 HTTP 服务并驱动无头浏览器
- `plugin_test.html` — 插件 API 测试页面（加载 `vendor/` 与 `src/` 本地资源）

> 测试中的所有外部瓦片请求都由 Playwright 路由拦截（模拟成功或中止），不会请求真实图商服务，也不需要天地图 key。
