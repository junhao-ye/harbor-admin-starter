# Harbor · 管理系統起始專案

[English](README.md) · [简体中文](README.zh-CN.md) · **繁體中文**

Harbor 用一份唯讀客戶名冊串起 Vite、React、Tailwind CSS、Rust Axum、SQLx 與 PostgreSQL。你可以搜尋客戶名稱、透過網址分享狀態篩選條件，並查看符合條件的訂單合計。

**僅供本機示範。** 請使用範例資料。專案沒有登入、個別使用者授權或持久化儲存，請勿對外開放服務或接入真實客戶資料。

## 從乾淨環境驗收

在 Windows 使用 PowerShell 7、Node.js 24、Docker Desktop 與 Compose、Microsoft Edge 及 WSL Ubuntu-24.04。在 WSL 安裝 Rust、Clippy、rustfmt 和 C 連結器。Windows 和 WSL 須能透過本機回環位址互通。發行版名稱不同時，請設定 `HARBOR_WSL`。

```powershell
git clone https://github.com/junhao-ye/harbor-admin-starter.git
cd harbor-admin-starter
npm ci
npm run verify:all
```

請保留 `55483`、`39171` 和 `4173` 三個連接埠空閒。驗收指令會啟動暫存資料庫與 API，檢查 SQL、OpenAPI 契約、程式碼品質與格式，執行測試，再建置前端並以 Edge 操作。驗收成功與測試失敗都會清理本次啟動的服務。結束碼 `0` 表示通過。

npm 鎖檔使用 `registry.npmmirror.com`。WSL 無法連線 crates.io 時，請參閱[開發規範與 Workflow](docs/guide.md) 第 02 節的 Cargo 快取做法。手冊與範例介面均使用繁體中文。

## 操作客戶名冊

在終端 A 依序執行 `npm run db:up` 和 `npm run api`。等 API 啟動後，在終端 B 執行 `npm run dev`，開啟[客戶名冊](http://127.0.0.1:5173/)。

| 操作 | 預期結果 |
| --- | --- |
| 開啟名冊 | 6 位客戶，合計 2,965 元 |
| 選「啟用」再重新整理 | 3 位客戶，合計 2,800 元，網址保留 `?status=active` |
| 搜尋 `atlas` | Atlas Studio，合計 100 元 |
| 改選「停用」 | Atlas Trading，合計 65 元 |

在兩個終端按 Ctrl+C，再執行 `npm run db:down`。容器停止即可能遺失資料。請勿提交 `.env.harbor`。

## 修改與交付

- 用 `npm test` 檢查篩選與 API 回應驗證。同一份資料庫和 API 已啟動時，執行 `npm run verify`。修改 Rust 後先重啟 API。
- 確定要變更契約時，在資料庫運作期間執行 `npm run contract:write`，一併核對 [OpenAPI](openapi.json)、[TypeScript 型別](schema.d.ts)、[回應驗證](src/api.ts)和[測試](src/customer.test.mjs)。
- 交付前另執行下列資安掃描。Windows x64 若已能從 PATH 執行 Gitleaks 與 cargo-audit，可略過安裝指令。

```powershell
pwsh -File tools/install-security.ps1
npm run security
```

Gitleaks 掃描工作目錄。npm 會將套件名稱與版本送至 `registry.npmjs.org`，cargo-audit 會更新 RustSec 公告資料庫。結束碼 `0` 表示通過，`1` 表示有發現，`2` 表示掃描未完成。掃描範圍與 Super-Linter 分工見手冊第 09–10 節。

## 授權

Harbor 採用 [MIT 授權條款](LICENSE)。

shadcn Input 元件保留原有的 [MIT 授權聲明](shadcn-license.md)。
