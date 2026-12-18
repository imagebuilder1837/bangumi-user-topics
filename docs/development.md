# 开发与交付

## 环境与调试

在仓库根目录用 Node.js 和 npm 运行 `npm ci`。从[架构与维护源](architecture.md)定位改动入口。

- 用 `node --test test/host-view.test.mjs` 这类命令单独复现行为。页面测试从 `test/support/posts-page.mjs` 启动应用，使用 jsdom 模拟宿主、fake-indexeddb 模拟跨文档持久化。真实布局、扩展共存与跨域访问在浏览器中验证。
- 用 `npm run build` 生成 `src/index.user.js`，在脚本管理器中安装该文件。在支持的用户页检查普通访问、直接打开 `#posts`、切换分类和退出恢复；用网络面板区分缓存核验、分页和重试请求。

## 交付

`npm run check` 会将现有交付文件与内存构建结果逐字比较，再运行完整测试。若报告生成物过期，先核对[元数据审批范围](agents/metadata.md)，重新构建后检查差异并再次验证。确认单文件可独立初始化、没有开发期 import，且脚本头与获批字段一致。发布和打标签另行授权。

## 新增宿主页面或外部集成前的最小验证

接入新的宿主页面结构或新的外部服务前，先完成 smoke test 并据此固定假设，不靠候选示例编码：

1. **API 行为**：用真实参数请求目标服务，确认筛选指令、排序顺序、分页钳制与响应 envelope 的实际表现；契约文档与部署实测冲突时，以实测为准并更新 `external/` 对应文档。
2. **CORS**：从 Bangumi 页面上下文用普通 `fetch()` 验证可读性。若被 CORS 阻止，报告结果和所需权限；未经明确批准，不得为解决 CORS 修改 `@grant`、`@connect` 等元数据。
3. **页面结构**：检查候选页面的导航锚点、focus 所在节点、正文容器、列表与分页样式；只有观察到的实时 DOM 能支撑实现后，才固定 selector 和交互假设。若结构无法安全挂载，保留原页面，参见[接管边界的取舍](adr/0004-footer-boundary-takeover.md)。
