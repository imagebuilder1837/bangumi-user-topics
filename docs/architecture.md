# 架构与维护源

脚本在 Bangumi 宿主文档内运行。`entry.mjs` 协调两条生命周期不同的流程：一条负责临时接管页面，另一条为目标用户准备数据。退出帖子页时可以交还宿主，同时保留可复用的查询进度。

## 模块导航

从 [src/](../src/) 下的维护源开始。构建与生成物验证见[开发与交付](development.md)。

| 要修改的部分 | 入口与职责 |
| --- | --- |
| 启动与路由 | [main.mjs](../src/main.mjs) 启动脚本；[entry.mjs](../src/entry.mjs) 装配依赖，协调用户会话、分类导航和页面发布 |
| 页面集成 | [host-view.mjs](../src/host-view.mjs) 识别宿主和目标用户，管理接管与恢复 |
| 帖子界面 | [posts-view.mjs](../src/posts-view.mjs) 渲染导航、列表、状态与分页，将操作交回应用层 |
| 内容组织 | [topic-feed.mjs](../src/topic-feed.mjs) 将来源数据组合成分类页，协调加载、核验与更新 |
| 持久化 | [topic-cache.mjs](../src/topic-cache.mjs) 管理 IndexedDB 连接及来源快照 |
| 请求调度 | [request-scheduler.mjs](../src/request-scheduler.mjs) 协调前后台请求、重试和共享限流 |
| 服务适配 | [search-encore.mjs](../src/search-encore.mjs) 将 [SearchEncore](external/search-encore.md) 的响应转换为领域数据 |

## 状态归属

- **文档与用户。** 调度器和数据库连接由文档共享。查询任务与内存数据属于目标用户的会话，跨文档保存的快照按用户和来源隔离。
- **来源与分类。** 小组话题、条目讨论各有自己的数据和游标。“全部帖子”复用这两条流，评论回复使用独立流。各分类分别记录浏览进度、[冻结页与晚到内容](adr/0002-frozen-category-pages-with-single-lookahead.md)。因此同一条主题在不同分类中的可见性可能不同。
- **视图与宿主。** 应用层持有当前浏览意图，宿主集成层负责恢复临时控制的节点和焦点。页面上的其他扩展也可能修改这些节点。

## 关键运行流程

**两个入口。** 头像菜单和个人导航各自通过本栏的日志链接识别用户。在他人个人页，头像入口指向登录用户的 `/user/{key}#posts`，个人导航入口指向当前页的 `#posts`。头像入口只负责跳转，页面接管和查询会话属于个人导航流程。

**进入与退出。** 应用先[识别个人导航](adr/0003-entry-scope-decoupled-from-takeover.md)，进入帖子路由时才检查[正文接管边界](adr/0004-footer-boundary-takeover.md)。切分类时复用宿主视图，退出时交还页面。

**查询与发布。** 数据层先读取来源快照，再通过共享调度器核验或加载。来源可独立更新，但合并列表由数据层[协调替换](adr/0006-cache-first-prefix-revalidation.md)。数据就绪后，应用层按当前浏览意图选择要渲染的页面；实际展示才触发页面冻结。
