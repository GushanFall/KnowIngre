<p align="center">
  <img src="public/icons/icon-192.png" alt="知食分子 KnowIngre" width="76" height="76" />
</p>

<h1 align="center">知食分子 KnowIngre</h1>

<p align="center">
  <b>吃，是一门学问</b><br />
  轻量级自托管智能厨房应用：菜谱管理 · 离线 RAG 辅助 AI 起草 · 食材库存与精确扣减 · 烹饪足迹 · 家庭共享 · PWA 独立安装
</p>

<p align="center">
  <code>React 19</code> · <code>TypeScript</code> · <code>Vite</code> · <code>Bun</code> · <code>SQLite</code> · <code>PWA</code> · <code>OpenAI 兼容 API</code>
</p>

---

## 界面预览

### 今日菜单与智能备料（桌面端）
左侧规划今日菜品，右侧实时汇总待采购、数量不足与已备齐食材，支持一键入库/更新、清单复制与长图导出。

![今日菜单与备料清单](docs/screenshots/menu-desktop.png)

### 菜谱库与食材库存

<table>
  <tr>
    <td align="center" width="50%">
      <img src="docs/screenshots/recipes-desktop.png" alt="菜谱库" />
      <br />
      <sub><b>菜谱库</b>：支持实拍成品照轮播、20 类自动匹配线稿插画与直接五星打分</sub>
    </td>
    <td align="center" width="50%">
      <img src="docs/screenshots/inventory-desktop.png" alt="食材库存" />
      <br />
      <sub><b>食材库存</b>：3 列紧凑卡片、10 大分类，实时匹配当前「现在就能做」的菜品</sub>
    </td>
  </tr>
  <tr>
    <td align="center" width="50%">
      <img src="docs/screenshots/history-desktop.png" alt="烹饪足迹" />
      <br />
      <sub><b>烹饪足迹</b>：年度下厨热力图、连续天数统计、常做排行与内联下厨心得</sub>
    </td>
    <td align="center" width="50%">
      <img src="docs/screenshots/assistant-desktop.png" alt="厨房灵感 AI 助手" />
      <br />
      <sub><b>厨房灵感</b>：结合现有库存与离线中餐菜谱参考库进行流式多轮问答</sub>
    </td>
  </tr>
</table>

### 移动端与 PWA 独立应用

<table>
  <tr>
    <td align="center" width="320">
      <img src="docs/screenshots/mobile-menu.png" alt="移动端今日菜单" width="280" />
    </td>
    <td valign="middle">
      <ul>
        <li><b>全端响应式设计</b>：针对手机触控优化（<code>44px</code> 最小触控区、<code>16px</code> 防自动缩放输入框、零横向溢出）。</li>
        <li><b>支持安装为 PWA 应用</b>：iPhone / Android / 电脑均可添加到主屏幕或桌面，以无地址栏独立窗口运行。</li>
        <li><b>安全区适配</b>：完整适配刘海屏与底部手势条（<code>safe-area-inset</code>）。</li>
        <li><b>极速加载</b>：静态资源预压缩（Brotli / Gzip）+ 内存缓存 + 首屏合并 <code>/api/bootstrap</code>，弱网也能流畅打开。</li>
      </ul>
    </td>
  </tr>
</table>

---

## 核心功能

### 1. 今日菜单与智能备料
- **菜品与备料联动**：桌面端左右分栏、移动端上下排布；自动汇总所有菜品所需食材，优先展示「待采购」「数量不足」「待确认」项，已备齐与常备调料默认折叠保持清爽。
- **单道或整批做完**：支持逐道点击「做完了」或一键「全部做完」。整批做完会自动合并同名食材的总用量，统一预览、确认剩余量并在单事务内提交，中途失败自动回滚。
- **外带买菜**：备料清单与实际扣减共用同一套计算结果，支持一键复制文本清单或生成长图保存。

### 2. 菜谱库与成品照
- **AI 起草与微调**：输入菜名一键生成食材清单、步骤与标签，并支持继续对话微调（如「换成牛肉」「少油少盐」「空气炸锅版」）。
- **离线中餐 RAG 增强**：内置 374 道中餐菜谱参考库，AI 起草和厨房灵感在本地检索相似菜谱作为参考，减少幻觉、提升用量与火候实用度。
- **多图成品照管理**：菜谱详情与「做完了」弹窗均可直接上传实拍成品照；前端自动压缩为 WebP/JPEG 后存入 SQLite，每道菜保留最近 3 张，支持左右滑动轮播、查看上传时间与随时删除（孤立图片自动回收）。
- **视觉与评分**：未上传照片时根据菜名与标签自动匹配 20 类烹饪简笔插画；支持列表卡片和详情页直接点击五星评分。

### 3. 食材库存与精确单位换算
- **10 大食材分类**：蔬菜、肉类、海鲜、蛋奶、主食、豆制品、水果、调料、干货、其他；实时计算「现在就能做」与「缺 1~2 样即可做」的菜谱。
- **多单位智能换算**：
  - 通用重量/体积单位（克 / 千克 / 斤 / 毫升 / 升等）自动换算。
  - 非标准计数单位（个 / 根 / 袋 / 块等）支持按具体食材保存专属换算规则（例如 `1 个番茄 = 200 克`），个人与家庭规则独立存储。
  - 扣减保留小数（如 100 克番茄扣减 `0.5 个`），常备调料仅校验有无不扣减数量，库存归零自动清理。
  - 具备乐观锁版本校验：确认做完前若库存或菜单被家人修改，会拦截提交并提示刷新确认。

### 4. 烹饪足迹与下厨笔记
- **下厨统计与热力图**：展示累计下厨次数、做过菜品数、本月次数、连续下厨天数、年度日历热力图、常做菜排行及标签分布。
- **记录管理**：支持按关键词、年份、月份、菜谱筛选记录，支持手动补记与撤销误记；做完时填写的下厨心得会以简洁内联样式展示在记录与「最近做过」中。

### 5. 厨房灵感（AI 助手）
- 顶部一键打开流式对话窗口，根据当前个人/家庭库存动态生成快捷提问卡片。
- 可询问「冰箱里这些菜今晚能做什么」「排骨除了红烧还能怎么炖」等开放问题；助手仅提供建议，不会越权修改你的菜谱或库存。
- 支持 DeepSeek、OpenAI、硅基流动、OpenRouter 及任意 OpenAI 兼容接口，内置常用服务商预设与一键拉取可用模型列表。

### 6. 家庭共享与多用户管理
- **个人 / 家庭双空间**：顶部一键切换，菜谱、库存、今日菜单、换算规则与烹饪足迹完全隔离，并支持将菜谱在个人与家庭之间单道或批量同步。
- **安全账号体系**：`bcrypt` 密码哈希、JWT 会话鉴权、登录注册频控；首个注册账号自动成为管理员，后续默认凭管理员生成的邀请码注册（可控使用次数与随时撤销）。
- **成员管理与备份**：管理员支持 9 人分页查看、批量重置密码、批量删除账号（立即吊销旧 Token），以及一键下载完整 SQLite `.db` 在线热备份；普通成员支持 JSON 导入导出。

---

## 快速开始

### 环境要求
- [Bun](https://bun.sh/) `>= 1.2`（自带 SQLite 运行时，无需额外安装数据库）

### 本地构建并运行

```bash
# 1. 克隆仓库并安装锁定依赖
bun install --frozen-lockfile

# 2. 构建前端并启动服务（默认端口 3000）
bun start
```

打开浏览器访问 `http://localhost:3000`：
1. 注册首个账号（自动成为管理员）。
2. 打开右上角「设置 → AI 配置」填入你的 API Key（支持预设服务商或自定义兼容接口）。
3. 开始录入食材、用 AI 起草菜谱并规划今日菜单。

如需指定端口或自定义数据库路径：

```bash
PORT=3123 KNOWINGRE_DB_PATH=./data.db bun run server.ts
```

### 开发模式

开发时启动两个终端，支持 Vite 热更新：

```bash
# 终端一：启动 Bun 后端 API（默认 3000 端口）
bun run dev:server

# 终端二：启动 Vite 前端（默认 5173 端口，/api 自动代理到 3000）
bun run dev
```

### 常用命令

| 命令 | 说明 |
| --- | --- |
| `bun start` | 构建前端并启动生产服务 |
| `bun run build` | TypeScript 类型检查 + Vite 生产构建 |
| `bun run typecheck` | 仅执行 `tsc --noEmit` 严格类型检查 |
| `bun run format:check` | 检查前端代码格式 |
| `bun run test` | 先构建，再运行全部后端与前端测试（300+ 项） |
| `bun run kb:build` | 从本地 HowToCook 目录重建离线中餐菜谱参考库 |
| `bun run pwa:icons` | 从品牌 SVG 重新生成 4 套 PWA PNG 图标 |

> 测试运行在独立临时数据库中，不会修改项目里的 `data.db`。

---

## 安装为桌面 / 手机应用（PWA）

公开部署配置 **HTTPS** 后（本机开发可直接用 `localhost`），即可将知食分子安装为独立 App：

- **电脑（Chrome / Edge）**：点击地址栏右侧「安装」图标，或在「设置 → 数据与备份」底部点击安装按钮。
- **iPhone / iPad（Safari）**：打开网址后点底部「分享 → 添加到主屏幕」。
- **Android（Chrome）**：点击浏览器菜单「安装应用」，或在「设置 → 数据与备份」底部直接安装。

**隐私与缓存说明**：Service Worker 仅缓存带构建哈希的前端静态资源与公开图标，**所有 `/api/*` 请求（登录态、菜谱、库存、成品照、AI 流式回复）均强制直连网络、绝不缓存**，确保多账号切换安全与数据实时一致；完全断网时会展示友好的中文离线重试页。

---

## 离线菜谱参考库（RAG）

「AI 帮起草」与「厨房灵感」会在服务端本地检索内置菜谱参考库，为大模型提供更靠谱的配料比例与烹饪步骤参考，**无需部署向量数据库或外部检索服务**。

- 默认内置数据源整理自 [HowToCook](https://github.com/Anduin2017/HowToCook)（Unlicense，数据源版本 `58c1b9a`，共 374 道菜谱，已生成在 `backend/data/recipe-kb.json`）。
- 重建知识库：

```bash
bun run kb:build                       # 默认读取 /tmp/howtocook-src/dishes
bun run kb:build /path/to/HowToCook    # 指定本地 HowToCook 目录
```

- 自定义私有菜谱库：将环境变量 `KNOWINGRE_CUSTOM_KB_DIR` 指向你的 Markdown 目录（按「一级菜名标题 + 二级食材/步骤标题」编写），重启服务即可自动加载合并。

---

## 环境变量

| 变量名 | 默认值 | 说明 |
| --- | --- | --- |
| `PORT` | `3000` | HTTP 服务监听端口 |
| `KNOWINGRE_DB_PATH` | `data.db` | SQLite 数据库文件路径 |
| `JWT_SECRET` | 自动生成并持久化于库内 | 生产环境建议配置固定长随机字符串 |
| `OPEN_REGISTRATION` | 未开启 | 设为 `1` 时允许无需邀请码自由注册 |
| `KNOWINGRE_CUSTOM_KB_DIR` | 未开启 | 指向自定义 Markdown 菜谱参考库目录 |
| `ALLOW_INSECURE_AI_URLS` | 未开启 | 设为 `1` 允许非 HTTPS 的 AI 接口地址（公网不建议开启） |
| `ALLOW_LOCAL_AI_URLS` | 未开启 | 设为 `1` 允许访问本机/私网 AI 服务（需配合上一项连接本地模型） |

```bash
JWT_SECRET='请替换为足够长的随机字符串' PORT=3000 bun run server.ts
```

---

## 部署、升级与备份恢复

### 生产升级步骤

数据库迁移全部为非破坏性增量迁移，历史菜谱与库存记录安全保留：

```bash
# 1. 升级前热备份数据库（服务运行中也可执行）
sqlite3 data.db ".backup 'data-before-upgrade.db'"

# 2. 拉取最新代码、安装依赖并构建前端
bun install --frozen-lockfile
bun run build

# 3. 重启 Bun 进程
bun run server.ts
```

- 如使用 **Nginx** 反向代理，升级后务必重启 **Bun 进程**以生效新后端；不要将包含 `data.db` 的项目根目录暴露为公开静态目录。
- 静态资源路由已内置内存缓存与 Brotli / Gzip 压缩（自动监听 `dist/.vite/manifest.json` 变更失效），静态文件默认只按构建清单白名单放行。

### 完整数据库备份与恢复

1. **在线备份**：管理员登录 → **设置 → 数据与备份 → 下载完整数据库（.db）**。后端使用 SQLite `VACUUM INTO` 生成包含 WAL 最新提交的一致快照，下载即为独立 `.db` 文件，无需附带 `.db-wal` / `.db-shm`。
2. **文件恢复**：
   1. 停止 Bun 服务，确认无其他进程占用数据库。
   2. 将旧的 `data.db`、`data.db-wal`、`data.db-shm` 移走归档（勿将旧 WAL 留在新库旁边）。
   3. 将备份的 `.db` 文件放到 `data.db`（或 `KNOWINGRE_DB_PATH` 指定位置）并检查文件读写权限。
   4. 使用原有环境变量重启 Bun（若通过环境变量配置了 `JWT_SECRET`，请保留原值）。

---

## 项目结构

```text
KnowIngre/
├── index.html / login.html         # 主应用与独立登录页入口（含 PWA meta）
├── public/
│   ├── manifest.webmanifest        # PWA 应用清单
│   ├── sw.js                       # Service Worker（静态资源缓存，绕过 /api/*）
│   └── icons/                      # 192 / 512 / maskable / apple-touch-icon PNG
├── docs/screenshots/               # README 示例截图
├── frontend/
│   ├── App.tsx                     # 登录态、导航、范围隔离与按需加载
│   ├── main.tsx / login.tsx        # 主应用与独立登录页入口
│   ├── dialog-loaders.tsx          # 弹窗按需加载
│   ├── types.ts                    # 前端数据类型
│   ├── styles/                     # 主站样式与独立的 login.css
│   ├── state/                      # /api/bootstrap、对话与反馈状态
│   ├── lib/                        # API、PWA、菜谱与备料工具及单测
│   ├── pages/                      # 今日菜单、菜谱库、食材库存、烹饪足迹
│   ├── components/                 # 照片轮播、星级评分、菜肴插画、通用控件
│   └── dialogs/
│       └── settings/              # 五个设置子面板与共享组件
├── server.ts                       # Bun 启动入口、静态资源、CORS 与路由分发
├── backend/
│   ├── auth.ts                     # JWT、账号查询与频率限制
│   ├── database.ts                 # SQLite 建表、索引与增量迁移
│   ├── static.ts                   # 清单白名单、内存缓存与 Brotli/Gzip 压缩
│   ├── http.ts                     # JSON 响应自动压缩与工具函数
│   ├── recipes.ts / recipe-images.ts # 菜谱校验、序列化与图片存储
│   ├── cooking.ts / cook-actions.ts # 库存扣减预览与烹饪事务
│   ├── backup.ts                   # SQLite 完整备份
│   ├── ai-prompts.ts               # 菜谱生成、微调与厨房灵感提示词
│   ├── recipe-kb.ts / recipe-rag.ts # 离线中餐菜谱索引与检索
│   ├── ai-models.ts / ai-settings.ts # AI 连接校验、模型发现与配置读取
│   ├── data/recipe-kb.json         # 内置 374 道中餐菜谱参考库
│   ├── *.test.ts                   # 静态服务、PWA、RAG、数据库迁移与备份测试
│   └── routes/
│       ├── auth.ts / admin.ts / family.ts
│       ├── recipes.ts / recipe-images.ts / recipe-sync.ts
│       ├── workspace.ts / cook.ts / ai.ts / backup.ts
│       ├── ai-models.ts / backup-recipes.ts
│       ├── context.ts / readers.ts / history-reader.ts
│       ├── invite-code.ts / record-id.ts
│       └── *.test.ts / test-helpers.ts # 分域接口测试与临时数据库夹具
├── scripts/
│   ├── build-recipe-kb.ts          # HowToCook 知识库构建脚本
│   ├── build-pwa-icons.ts          # PWA 多规格 PNG 图标生成脚本
│   └── reset-password.ts           # 账号密码重置工具
├── shared/
│   └── unit-conversion.ts / unit-conversion.test.ts
└── package.json / vite.config.ts / tsconfig.json
```

---

## 技术栈

- **前端**：React 19 · TypeScript · Vite · 原生 CSS 设计系统 · PWA
- **后端**：Bun · SQLite（WAL 模式）· JWT · bcrypt
- **AI 与检索**：OpenAI 兼容流式 SSE API · 本地零依赖中餐菜谱 RAG
