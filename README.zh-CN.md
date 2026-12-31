# Harbor · 管理系统起始项目

[繁體中文](README.md) · **简体中文** · [English](README.en.md)

**Harbor 是供开发者和 AI Agent 共用的管理系统起始项目。每次改动后，接手的人都能重跑相同案例，核对用户看到的结果。**

一份只读客户名册串起 Vite、React、Tailwind CSS、Rust Axum、SQLx 和 PostgreSQL。你可以搜索客户名称，通过网址分享状态筛选条件，并查看符合条件的订单总额。

**仅供本地演示。** 请使用示例数据。项目没有登录、用户级授权或持久化存储，请勿对外开放服务或接入真实客户数据。

[缘起](#缘起) · [设计取舍](#设计取舍) · [可执行的约束](#可执行的约束) · [Lint 与格式](#lint-与格式) · [快速验收](#在全新环境中验收) · [开发手册](docs/guide.md)

图解　[三层工程体系](#三层工程体系) · [产品需求探索](#产品需求探索) · [系统架构](#系统架构) · [开发 Workflow](#开发-workflow) · [自动化验证流程](#自动化验证流程)

## 缘起

原型实验中，我们把 API 的 `total` 改成 `order_total`。类型检查和构建都通过，名册上六笔金额却全是空白。前端仍用旧声明检查代码，这些检查没有覆盖浏览器收到的数据。

我们只做一份名册，让你沿着一笔订单从数据库查到界面。新项目可以替换名册，沿用契约生成、验证命令和安全检查。

### 三层工程体系

人决定业务目标、可接受的风险和是否交付。中间三层分别回答“要做什么”“改哪里”“怎么证明”。

```mermaid
flowchart TD
    accTitle: 三层工程体系
    accDescr: 人决定目标，Agent 按工作规范明确案例，在 Harbor 实现，再由可执行的约束验证。失败就追查原因，通过后交给人审核。
    Goal["人决定目标和范围"] --> Work["1 · Agent 工作规范<br/>明确规则和验收案例"]
    Work --> App["2 · Harbor 工程架构<br/>实现数据、契约和界面"]
    App --> Check["3 · 可执行的约束<br/>类型、Lint、测试和扫描"]
    Check -->|失败| Trace["定位原因和受影响的规则"]
    Trace --> Work
    Check -->|通过| Review["人核对证据和风险<br/>决定是否交付"]
    class Goal,Review primary
    class Work,App,Check artifact
    class Trace caution
    classDef primary fill:#115e59,stroke:#2dd4bf,color:#fff
    classDef artifact fill:#1e3a5f,stroke:#60a5fa,color:#fff
    classDef caution fill:#883914,stroke:#fb923c,color:#fff
```

| 常见问题 | Harbor 的做法 |
| --- | --- |
| 需求含糊，实现后才发现名单选错 | 先用[零元订单](#产品需求探索)区分两种规则，请业务负责人决定。 |
| 新项目重复搭建基础设施，又提前加入不需要的服务 | 沿用[一条完整数据路径](#系统架构)，等第二个功能确实需要共享时再抽取。 |
| 跨层修改破坏界面，换人后又犯同样的错 | 把曾经遗漏的输入保留为[回归案例](#可执行的约束)，在日常验收时重跑。 |
| 只知道“已完成”，不清楚测了哪个版本、哪些权限 | [验收与扫描](#自动化验证流程)分开记录，附上只读角色拒绝写入的测试结果和未测范围。 |

使用 Agent 时，可由 `AGENTS.md` 指导工作方式。项目本身可直接运行，无须安装全局技能。

## 产品需求探索

“帮我找出有订单的客户”听起来像一个筛选器。先问运营人员上次为什么要找这些人。如果要通知所有下过单的人，一笔零元订单也可能算数。如果要找有消费金额的人，名单就不同。

规划 MVP 或规则有歧义时，从最近的事件、现行做法和决策记录找证据。可以用 `product-requirements-discovery` 辅助访谈，也可以直接用下表。只改明确的文案可直接核对差异。

```mermaid
flowchart TD
    accTitle: 产品需求探索
    accDescr: 从用户目标和现状找出本期范围。用具体反例澄清分歧，只有确认的规则才转成验收案例。
    Goal["谁在什么场景下<br/>要得到什么结果？"] --> Scope["走一遍现有流程<br/>划定本期范围"]
    Scope --> Rule{"规则已确认？"}
    Rule -->|否| Pending["F-02 · 待定<br/>零元订单算吗？"]
    Pending -->|取得决议| Scope
    Rule -->|是| Ready["记录规则和依据<br/>如 F-01 可见行合计"]
    Ready --> Cases["关联来源和验收案例<br/>正常、边界、拒绝"]
    class Goal,Cases primary
    class Ready artifact
    class Pending caution
    classDef primary fill:#115e59,stroke:#2dd4bf,color:#fff
    classDef artifact fill:#1e3a5f,stroke:#60a5fa,color:#fff
    classDef caution fill:#883914,stroke:#fb923c,color:#fff
```

| 功能和依据 | 可观察结果 | 下一步 |
| --- | --- | --- |
| F-01 已实现 · [名册示例](api/seed.sql) | 状态和名称取交集，总额只计算可见行。 | 用 [Node](src/filters.test.mjs) 核对交集，用 [Edge](e2e/customers.spec.mjs) 逐行核对[客户名称、状态和金额](#试用客户名册)。 |
| F-02 待定草案 · [查询](api/src/main.rs) | 无订单和一笔零元订单的 `total` 都是 0。 | 请业务负责人决定谁应入选，再决定是否需要新增字段。尚未提供此筛选。 |

## 设计取舍

我们用相同的 API、数据和操作场景比较过 Next.js App Router 和 Vite + React。两轮 Agent 完成任务的速度排名互换，没有足够证据判定哪一套开发更快。这份名册可以在浏览器中加载数据，选 Vite 后，前端可以直接构建为静态文件，后端只需维护 Axum。如果首屏 HTML 必须包含数据，再评估服务端渲染。

### 系统架构

读取名册时，Vite 把浏览器的 `GET /api/customers` 转发给 Axum。实线跟踪数据如何返回界面，虚线表示生成的类型，粗箭头指向验收界面的测试。

```mermaid
flowchart TD
    accTitle: 系统架构
    accDescr: Axum 通过 SQLx 读取 PostgreSQL。React 只显示通过验证的数据，否则显示错误。Rust 另通过 OpenAPI 生成 TypeScript 类型。 Edge 核对 F-01 的界面。
    DB[("PostgreSQL<br/>customers + orders")] -->|SQLx · 只读查询| API["Axum · Rust Customer"]
    API -->|JSON| Guard{"src/api.ts<br/>字段和金额有效<br/>且 ID 唯一？"}
    Guard -->|否| Error["显示错误，隐藏表格"]
    Guard -->|是| View["React · 筛选和汇总"]
    API -.->|utoipa| Spec["openapi.json"]
    Spec -.->|openapi-typescript| Types["schema.d.ts"]
    Types -.->|Customer| View
    View ==>|F-01 · 界面验收| Proof["Playwright · Edge<br/>Atlas Studio · 100<br/>Atlas Trading · 65"]
    class API,View primary
    class Spec,Types,Proof artifact
    class Error caution
    classDef primary fill:#115e59,stroke:#2dd4bf,color:#fff
    classDef artifact fill:#1e3a5f,stroke:#60a5fa,color:#fff
    classDef caution fill:#883914,stroke:#fb923c,color:#fff
```

| 跟踪一笔订单 | 设计决定和理由 |
| --- | --- |
| 1. PostgreSQL 汇总 | [SQLx 查询](api/src/main.rs)用 `LEFT JOIN` 保留没有订单的客户，`COALESCE` 把空值转成 0。编译时核对 SQL，测试再确认第 6 位客户仍在名册中。 |
| 2. Axum 返回数据 | `GET /api/customers` 返回 Rust 的 `Customer`。utoipa 生成 [OpenAPI](openapi.json)，openapi-typescript 生成 [TypeScript 声明](schema.d.ts)，前后端共用一份字段定义。 |
| 3. 浏览器接收 JSON | [API 入口](src/api.ts)用 openapi-fetch 发送请求，核对字段和 ID 唯一性，确认每笔金额和总额都是非负安全整数，再把数据交给界面。 |
| 4. React 显示名册 | [筛选函数](src/filters.ts)先取状态和名称搜索的交集，只汇总可见行。[界面](src/screen.tsx)使用 Tailwind CSS 和 shadcn Input，网址只保存状态筛选。 |

这个做法假设浏览器拿到完整名册。如果以后分页，先定义“合计”是当前页小计还是所有符合条件的总额。直接在 SQL 中加 `LIMIT` 会改变数字的含义。

## 可执行的约束

Harbor 借鉴 Lauren Tan（土豆姐，[@poteto](https://github.com/poteto)）在 [pstack](https://github.com/cursor/plugins/blob/main/harness/pstack/claude-code/skills/poteto-mode/SKILL.md) 中把经验写进程序结构的做法。**持续改进可以用一个问题来检验。如果同样的错误再次出现，哪项检查会失败？** 先用原案例证明检查能识别缺陷，再确认修复后错误输入被拦截、合法数据仍能通过。

怎么选检查？能用类型表达的字段关系交给编译器。反复出现、能从代码识别的写法交给 lint。外部数据在入口验证，只有用户操作才能看出的错误就补浏览器测试。

回到那六笔空白金额，Harbor 分三处检查。

1. **提交的契约是否过期？** `npm run contract:check` 从 Rust 重新生成规范和类型，在内存中比对两份文件。发现差异就失败，保留原文件供审查。
2. **运行中的 API 发来了什么？** [响应测试](src/customer.test.mjs)逐一移除必填字段、替换错误类型，并测试合法的 0 元和超出范围的金额。
3. **用户会看到什么？** [Playwright 回归测试](e2e/customers.spec.mjs)让 API 只返回 `order_total` 作为金额字段，确认界面显示「暫時無法載入客戶」并隐藏表格。

同样的原则也用在[只读权限](api/src/security.rs)。API 启动前检查数据库角色。测试实际发出一条不会命中数据的 `UPDATE`，确认 PostgreSQL 拒绝写入。要让不同用户共用系统，还需另外实现身份验证和数据访问授权。

### 开发 Workflow

只改 F-01 的[筛选函数](src/filters.ts)时，API 契约应保持不变。[手册第 05 节](docs/guide.md#discovery)列出验收案例。名册特有的规则留在本项目。如果其他项目也会遇到同类错误，先核对现有工具的覆盖范围，再把验证有效的通用检查反馈给模板。

```mermaid
flowchart TD
    accTitle: 开发 Workflow
    accDescr: 新功能先确认案例，修复先复现。把能识别缺陷的检查纳入日常验收，原路复验并扫描后交给人审核。
    Feature["新功能<br/>用 F-01 关联验收案例"] --> Rule["选择可执行的约束<br/>类型、数据限制或测试"]
    Bug["修复<br/>复现错误并保留错例"] --> Rule
    Rule --> Keep["复用或补充检查<br/>纳入日常验收"]
    Keep --> Edit["只改相关代码<br/>契约变更先比对差异"]
    Edit --> Test{"正反例符合预期？"}
    Test -->|否| Edit
    Test -->|是| Check["原路复验<br/>完整验收和安全扫描"]
    Check -->|通过| Review["核对变更和验收证据"]
    class Rule,Review primary
    class Bug,Feature,Keep artifact
    classDef primary fill:#115e59,stroke:#2dd4bf,color:#fff
    classDef artifact fill:#1e3a5f,stroke:#60a5fa,color:#fff
```

## 在全新环境中验收

在 Windows 上使用 PowerShell 7、Node.js 24、Docker Desktop 和 Compose、Microsoft Edge 及 WSL Ubuntu-24.04。在 WSL 中安装 Rust、Clippy、rustfmt 和 C 链接器。Windows 和 WSL 需要能通过本地回环地址互通。如果发行版名称不同，请设置 `HARBOR_WSL`。

```powershell
git clone https://github.com/junhao-ye/harbor-admin-starter.git
cd harbor-admin-starter
npm ci
npm run verify:all
```

请确保端口 `55483`、`39171` 和 `4173` 空闲。验收命令会启动临时数据库和 API，检查 SQL、OpenAPI 契约、代码质量和格式，运行测试，再构建前端并用 Edge 操作。验收成功和测试失败时都会清理本次启动的服务。退出码 `0` 表示通过。

npm 锁文件使用 `registry.npmmirror.com`。如果 WSL 无法连接 crates.io，请参阅[开发规范与 Workflow](docs/guide.md) 第 02 节的 Cargo 缓存方案。手册和示例界面均使用繁体中文。

### 自动化验证流程

两种入口共用同一套验收，任一步失败就停止。只有 `verify:all` 会清理自己启动的服务，测试失败时也会清理。`npm run security` 需要在代码交付前单独运行。

```mermaid
flowchart TD
    accTitle: 自动化验证流程
    accDescr: 临时服务和现有服务都依次验证 Rust、契约、前端质量、测试、构建和浏览器行为。单独运行机密和依赖扫描，交付者核对两组结果是否覆盖最终版本，缺漏时重跑。
    Cold["npm run verify:all<br/>记录源码摘要并检查端口<br/>启动临时 DB 和 API"]
    Cold -->|就绪| Verify["npm run verify"]
    Live["已有运行中的 DB 和 API"] --> Verify
    Verify --> Rust["api:test<br/>rustfmt → Clippy<br/>→ cargo test"]
    Rust --> Contract["contract:check<br/>OpenAPI + TypeScript"]
    Contract --> Lint["lint → fmt → npm test<br/>Oxlint → Oxfmt → Node"]
    Lint --> Browser["build → e2e<br/>tsc → Vite → Playwright"]
    Scan["npm run security"] --> Secrets["Gitleaks"]
    Secrets --> Deps["npm audit → cargo-audit"]
    Browser -->|冷启动通过| Scope["verify:all 清理服务后<br/>比对前后源码摘要"]
    Scope -->|摘要一致| Evidence{"覆盖最终变更？"}
    Browser -->|沿用已有服务| Evidence
    Scope -->|不同| Stop["验收失败，重跑"]
    Deps -->|扫描通过| Evidence
    Evidence -->|否| Again["重跑受影响的检查"]
    Again --> Evidence
    Evidence -->|是| Done["附证据供审查"]
    class Verify,Scan primary
    class Done artifact
    class Again,Stop caution
    classDef caution fill:#883914,stroke:#fb923c,color:#fff
    classDef primary fill:#115e59,stroke:#2dd4bf,color:#fff
    classDef artifact fill:#1e3a5f,stroke:#60a5fa,color:#fff
```

修改 Rust、SQL 或契约后，以及交付代码前，优先运行 `npm run verify:all`。它会比对验收前后的[源码摘要](tools/checks.mjs)，不一致就失败。之后可用 `node tools/desk.mjs confirm <摘要>` 重新核对。摘要不涵盖文档、环境、构建产物或独立扫描。交付时另记提交、验证范围和缺口。

## 试用客户名册

在终端 A 依次运行 `npm run db:up` 和 `npm run api`。等 API 启动后，在终端 B 运行 `npm run dev`，打开[客户名册](http://127.0.0.1:5173/)。

| 操作 | 预期结果 |
| --- | --- |
| 打开名册 | 6 位客户，合计 2,965 元 |
| 选择「啟用」并刷新 | 3 位客户，合计 2,800 元，网址保留 `?status=active` |
| 搜索 `atlas` | Atlas Studio，合计 100 元 |
| 改选「停用」 | Atlas Trading，合计 65 元 |

在两个终端按 Ctrl+C，然后运行 `npm run db:down`。容器停止后数据可能丢失。请勿提交 `.env.harbor`。

## Lint 与格式

本地需要两个 linter。**Oxlint** 检查 JS／TS，**Clippy** 检查 Rust。`npm ci` 会按锁文件安装前端工具。在 WSL 使用 rustup 的开发者可用 `rustup component add clippy rustfmt` 补齐 Rust 工具。

| 用途 | 工具和配置 | 运行方式 |
| --- | --- | --- |
| JS／TS lint | [Oxlint](oxlint.config.ts) 继承 `@cloudflare/oxlint-config`，额外启用下方两条错误规则 | `npm run lint` |
| 前端格式 | [Oxfmt](.oxfmtrc.json) 只检查格式，保留导入顺序 | `npm run fmt` |
| Rust 格式和 lint | rustfmt 检查格式，Clippy 检查所有目标并将警告视为错误，随后运行 Rust 测试 | `npm run api:test`，需要已启动的示例数据库 |
| 类型和契约 | `tsc --noEmit` 检查前端，SQLx 在 Rust 编译时核对查询，契约检查核对生成文件 | `npm run check`、`npm run contract:check`，后者需要数据库 |

两条加强规则保留代码已经知道的类型信息。

- `quality/no-known-value-widening` 会拦下 `const sample: unknown = { total: 100 }`。让 TypeScript 推断已知值，把 `unknown` 留给需要验证的外部输入。
- `quality/no-object-parameters` 会拦下 `row: object` 这种过宽的参数。名册内部可直接使用 `row: Customer`，让编译器检查字段。

Lint 和格式检查覆盖 `src`、`tools`、`e2e`、根目录的 `*.mjs` 和 Oxlint 配置文件。无须再安装 ESLint、Biome 或 Prettier。Super-Linter 是可选项，只有同一阶段已有相同版本、相同范围的 Gitleaks 证据时，才用 `npm.cmd run security -- --deps-only` 跳过重复扫描。

## 修改与交付

日常开发先运行与改动最相关的测试，再做完整验收。[npm scripts](package.json) 定义检查顺序，[desk.mjs](tools/desk.mjs) 负责服务启停和契约比对。

- 用 `npm test` 检查筛选和 API 响应验证。同一套数据库和 API 已经运行时，执行 `npm run verify`。修改 Rust 后先重启 API。
- 在 PowerShell 用 `npm.cmd run e2e -- --list -g F-01` 列出两个案例。数据库和 API 就绪后先运行 `npm run build`，再运行 `npm.cmd run e2e -- -g F-01`。F-01a／b 核对姓名和金额的对应关系，F-01c 拦截过期响应。
- 确定要变更契约时，在数据库运行期间执行 `npm run contract:write`，同时核对 [OpenAPI](openapi.json)、[TypeScript 类型](schema.d.ts)、[响应验证](src/api.ts)和[测试](src/customer.test.mjs)。
- 代码交付前单独运行以下安全扫描。Windows x64 如果已能从 PATH 运行 Gitleaks 和 cargo-audit，可跳过安装命令。

```powershell
pwsh -File tools/install-security.ps1
npm run security
```

Gitleaks 扫描工作目录。npm 会将包名和版本发送到 `registry.npmjs.org`，cargo-audit 会更新 RustSec 公告数据库。退出码 `0` 表示通过，`1` 表示有发现，`2` 表示扫描未完成。扫描范围和 Super-Linter 分工见手册第 09–10 节。

## 许可证

Harbor 采用 [MIT 许可证](LICENSE)。

shadcn Input 组件保留原有的 [MIT 许可声明](shadcn-license.md)。
