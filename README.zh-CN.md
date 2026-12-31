# Harbor · 管理系统起始项目

[English](README.md) · **简体中文** · [繁體中文](README.zh-TW.md)

Harbor 用一份只读客户名册串起 Vite、React、Tailwind CSS、Rust Axum、SQLx 和 PostgreSQL。你可以搜索客户名称，通过网址分享状态筛选条件，并查看符合条件的订单总额。

**仅供本地演示。** 请使用示例数据。项目没有登录、用户级授权或持久化存储，请勿对外开放服务或接入真实客户数据。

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

## 试用客户名册

在终端 A 依次运行 `npm run db:up` 和 `npm run api`。等 API 启动后，在终端 B 运行 `npm run dev`，打开[客户名册](http://127.0.0.1:5173/)。

| 操作 | 预期结果 |
| --- | --- |
| 打开名册 | 6 位客户，合计 2,965 元 |
| 选择「啟用」并刷新 | 3 位客户，合计 2,800 元，网址保留 `?status=active` |
| 搜索 `atlas` | Atlas Studio，合计 100 元 |
| 改选「停用」 | Atlas Trading，合计 65 元 |

在两个终端按 Ctrl+C，然后运行 `npm run db:down`。容器停止后数据可能丢失。请勿提交 `.env.harbor`。

## 修改与交付

- 用 `npm test` 检查筛选和 API 响应验证。同一套数据库和 API 已经运行时，执行 `npm run verify`。修改 Rust 后先重启 API。
- 确定要变更契约时，在数据库运行期间执行 `npm run contract:write`，同时核对 [OpenAPI](openapi.json)、[TypeScript 类型](schema.d.ts)、[响应验证](src/api.ts)和[测试](src/customer.test.mjs)。
- 交付前单独运行以下安全扫描。Windows x64 如果已能从 PATH 运行 Gitleaks 和 cargo-audit，可跳过安装命令。

```powershell
pwsh -File tools/install-security.ps1
npm run security
```

Gitleaks 扫描工作目录。npm 会将包名和版本发送到 `registry.npmjs.org`，cargo-audit 会更新 RustSec 公告数据库。退出码 `0` 表示通过，`1` 表示有发现，`2` 表示扫描未完成。扫描范围和 Super-Linter 分工见手册第 09–10 节。

## 许可证

Harbor 采用 [MIT 许可证](LICENSE)。

shadcn Input 组件保留原有的 [MIT 许可声明](shadcn-license.md)。
