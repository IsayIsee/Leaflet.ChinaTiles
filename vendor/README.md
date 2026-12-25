# 第三方依赖

本目录存放 Leaflet.ChinaTiles 的本地化运行依赖，文件内容与上游发行版保持一致，未做修改。

| 目录 | 库 | 版本 | 许可 | 来源 |
|---|---|---|---|---|
| `leaflet/` | Leaflet | 1.9.4 | BSD-2-Clause | <https://leafletjs.com/> / <https://unpkg.com/leaflet@1.9.4/dist/> |
| `proj4/` | Proj4js | 2.9.0 | MIT | <https://github.com/proj4js/proj4js> |
| `proj4leaflet/` | Proj4Leaflet | 1.0.2 | BSD-2-Clause | <https://github.com/kartena/Proj4Leaflet> |

各库完整许可文本见同目录下的 `LICENSE` / `LICENSE.md` 文件。

说明：

- `leaflet/leaflet.min.js`、`proj4/proj4.js`、`proj4leaflet/proj4leaflet.js` 来自原开发目录。
- `leaflet/leaflet.css` 与 `leaflet/images/` 为配套的 Leaflet 1.9.4 发行文件，补充用于示例页离线运行。
- 各库的完整许可文本已随库保存于对应目录；本项目自身的许可条款见项目根目录 `LICENSE`，不适用于本目录下的第三方库。
