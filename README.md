# Harbor · 管理系統起始專案

**繁體中文** · [简体中文](README.zh-CN.md) · [English](README.en.md)

Harbor 用一份唯讀客戶名冊串起 Vite、React、Tailwind CSS、Rust Axum、SQLx 與 PostgreSQL。你可以搜尋客戶名稱、透過網址分享狀態篩選條件，並查看符合條件的訂單合計。

**僅供本機示範。** 請使用範例資料。專案沒有登入、個別使用者授權或持久化儲存，請勿對外開放服務或接入真實客戶資料。

[緣起](#緣起) · [設計取捨](#設計取捨) · [可執行的約束](#可執行的約束) · [Lint 與格式](#lint-與格式) · [快速驗收](#從乾淨環境驗收) · [開發手冊](docs/guide.md)

圖解　[系統架構](#系統架構) · [開發 Workflow](#開發-workflow) · [自動化驗證流程](#自動化驗證流程)

## 緣起

Harbor 從一個管理後台原型開始。我們想知道，當開發者或 AI Agent 改動一個欄位時，專案能不能在交付前指出哪裡壞了？

實驗中，API 把 `total` 改成 `order_total`，前端仍使用舊的 TypeScript 宣告。型別檢查和建置都通過了，打開名冊，六筆金額卻全是空白。編譯器看到的型別和程式彼此吻合，真正送到瀏覽器的資料已經變了。

這個案例決定了 Harbor 要保留什麼。只做一份名冊，讓一筆訂單從資料庫到畫面都有辦法核對。你可以先跑通範例，再用自己的第一個業務功能替換它。

## 設計取捨

我們用相同的 API、資料與操作情境比較過 Next.js App Router 和 Vite + React。兩輪 Agent 完成任務的速度排名互換，沒有足夠證據判定哪一套開發更快。這份名冊可以在瀏覽器載入資料，選 Vite 後，前端可直接建置成靜態檔，後端只需維護 Axum。若首屏 HTML 必須包含資料，再評估伺服器端渲染。

### 系統架構

讀取名冊時，Vite 把瀏覽器的 `GET /api/customers` 轉送給 Axum。實線追蹤資料如何回到畫面，虛線追蹤 Rust 如何提供編譯時型別。

```mermaid
flowchart TD
    accTitle: 系統架構
    accDescr: Axum 透過 SQLx 讀取 PostgreSQL。React 只顯示通過驗證的資料，否則顯示錯誤。Rust 另透過 OpenAPI 產生 TypeScript 型別。
    DB[("PostgreSQL<br/>customers + orders")] -->|SQLx · 唯讀查詢| API["Axum · Rust Customer"]
    API -->|JSON| Guard{"src/api.ts<br/>資料有效？"}
    Guard -->|否| Error["顯示錯誤，隱藏表格"]
    Guard -->|是| View["React · 篩選與加總"]
    API -.->|utoipa| Spec["openapi.json"]
    Spec -.->|openapi-typescript| Types["schema.d.ts"]
    Types -.->|Customer| View
    class API,View primary
    class Spec,Types artifact
    class Error caution
    classDef primary fill:#115e59,stroke:#2dd4bf,color:#fff
    classDef artifact fill:#1e3a5f,stroke:#60a5fa,color:#fff
    classDef caution fill:#883914,stroke:#fb923c,color:#fff
```

| 追蹤一筆訂單 | 設計決定與理由 |
| --- | --- |
| 1. PostgreSQL 加總 | [SQLx 查詢](api/src/main.rs)用 `LEFT JOIN` 保留沒有訂單的客戶，`COALESCE` 把空值轉成 0。編譯時核對 SQL，測試再確認第 6 位客戶仍在名冊。 |
| 2. Axum 回傳資料 | `GET /api/customers` 回傳 Rust 的 `Customer`。utoipa 產生 [OpenAPI](openapi.json)，openapi-typescript 產生 [TypeScript 宣告](schema.d.ts)，前後端共用一份欄位定義。 |
| 3. 瀏覽器接收 JSON | [API 入口](src/api.ts)用 openapi-fetch 發送請求，驗證實際欄位、單筆金額與總和的安全整數範圍，再把資料交給畫面。 |
| 4. React 顯示名冊 | [篩選函式](src/filters.ts)先取狀態與名稱搜尋的交集，只加總可見列。[畫面](src/screen.tsx)用 Tailwind CSS 和 shadcn Input，網址只保存狀態篩選。 |

這個做法假設瀏覽器取得完整名冊。若日後分頁，先定義「合計」是當頁小計還是所有符合條件的總額。直接在 SQL 加 `LIMIT` 會改變數字的意義。

## 可執行的約束

Harbor 借鏡 Lauren Tan（土豆姐，[@poteto](https://github.com/poteto)）在 [pstack](https://github.com/cursor/plugins/blob/main/harness/pstack/claude-code/skills/poteto-mode/SKILL.md) 裡把經驗寫進程式結構的做法。這裡把它稱為**可執行的約束**。遇到真實錯誤，先重現，再選一個能準確辨認它的檢查。修好後用同一個案例證明錯例被攔住、合法資料照常通過。下次換人或換 Agent，執行同一個指令就能驗證。

怎麼選檢查？能用型別表達的欄位關係交給編譯器。反覆出現、能從程式碼辨認的寫法交給 lint。外部資料在入口驗證，只有使用者操作才看得出的錯誤就補瀏覽器測試。

回到那六筆空白金額，Harbor 分三處檢查。

1. **提交的契約是否過期？** `npm run contract:check` 從 Rust 重新產生規格與型別，在記憶體中比對兩份檔案。發現差異就失敗，保留原檔供審查。
2. **執行中的 API 送了什麼？** [回應測試](src/customer.test.mjs)逐一移除必填欄位、替換錯誤型別，並測試合法的 0 元和超出範圍的金額。
3. **使用者會看到什麼？** [Playwright 回歸測試](e2e/customers.spec.mjs)讓 API 只回傳 `order_total` 作為金額欄位，確認畫面顯示「暫時無法載入客戶」並隱藏表格。

同樣的原則也用在[唯讀權限](api/src/security.rs)。API 啟動前檢查資料庫角色。測試實際送出一條不會命中資料的 `UPDATE`，確認 PostgreSQL 拒絕寫入。要讓不同使用者共用系統，還需另行實作身分驗證與資料存取授權。

### 開發 Workflow

先用一個正常例和一個邊界例描述預期行為。修 Bug 時，先讓檢查因原本的缺陷失敗，再動手修正。

```mermaid
flowchart TD
    accTitle: 開發 Workflow
    accDescr: 修復先重現，新功能先定義結果。修改後重跑正反例，失敗就修正，通過後做完整驗收與掃描，再審查差異。
    Base["記錄現況與驗收條件"]
    Base -->|修復| Bug["重現錯誤<br/>補回歸測試或 lint"]
    Base -->|新功能| Feature["定義畫面或 API 的<br/>預期結果"]
    Bug --> Edit["只改必要的程式與契約"]
    Feature --> Edit
    Edit --> Test{"正反例通過？"}
    Test -->|否| Edit
    Test -->|是| Check["重跑原情境<br/>完整驗收與資安掃描"]
    Check -->|通過| Review["檢視差異，附上結果"]
    class Base,Review primary
    class Bug,Feature artifact
    classDef primary fill:#115e59,stroke:#2dd4bf,color:#fff
    classDef artifact fill:#1e3a5f,stroke:#60a5fa,color:#fff
```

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

### 自動化驗證流程

兩種入口共用同一套驗收，任一步失敗就停止。只有 `verify:all` 會清理自己啟動的服務，測試失敗時也會清理。`npm run security` 需在交付前另行執行。

```mermaid
flowchart TD
    accTitle: 自動化驗證流程
    accDescr: 暫存服務和現有服務都依序驗證 Rust、契約、前端品質、測試、建置和瀏覽器行為。另跑機密與依賴掃描，兩項都通過後才審查交付。
    Cold["npm run verify:all<br/>檢查連接埠<br/>啟動暫存 DB 與 API"]
    Cold -->|就緒| Verify["npm run verify"]
    Live["已有運作中的 DB 與 API"] --> Verify
    Verify --> Rust["api:test<br/>rustfmt → Clippy<br/>→ cargo test"]
    Rust --> Contract["contract:check<br/>OpenAPI + TypeScript"]
    Contract --> Lint["lint → fmt → npm test<br/>Oxlint → Oxfmt → Node"]
    Lint --> Browser["build → e2e<br/>tsc → Vite → Playwright"]
    Scan["npm run security"] --> Secrets["Gitleaks"]
    Secrets --> Deps["npm audit → cargo-audit"]
    Browser -->|驗收通過| Done["交付前審查"]
    Deps -->|掃描通過| Done
    class Verify,Scan primary
    class Done artifact
    classDef primary fill:#115e59,stroke:#2dd4bf,color:#fff
    classDef artifact fill:#1e3a5f,stroke:#60a5fa,color:#fff
```

## 操作客戶名冊

在終端 A 依序執行 `npm run db:up` 和 `npm run api`。等 API 啟動後，在終端 B 執行 `npm run dev`，開啟[客戶名冊](http://127.0.0.1:5173/)。

| 操作 | 預期結果 |
| --- | --- |
| 開啟名冊 | 6 位客戶，合計 2,965 元 |
| 選「啟用」再重新整理 | 3 位客戶，合計 2,800 元，網址保留 `?status=active` |
| 搜尋 `atlas` | Atlas Studio，合計 100 元 |
| 改選「停用」 | Atlas Trading，合計 65 元 |

在兩個終端按 Ctrl+C，再執行 `npm run db:down`。容器停止即可能遺失資料。請勿提交 `.env.harbor`。

## Lint 與格式

本機需要兩個 linter。**Oxlint** 檢查 JS／TS，**Clippy** 檢查 Rust。`npm ci` 會按鎖檔安裝前端工具。在 WSL 使用 rustup 的開發者可用 `rustup component add clippy rustfmt` 補齊 Rust 工具。專案不依賴全域 AI 技能。

| 用途 | 工具與設定 | 執行方式 |
| --- | --- | --- |
| JS／TS lint | [Oxlint](oxlint.config.ts) 繼承 `@cloudflare/oxlint-config`，另開下方兩條錯誤規則 | `npm run lint` |
| 前端格式 | [Oxfmt](.oxfmtrc.json) 只檢查格式，保留匯入順序 | `npm run fmt` |
| Rust 格式與 lint | rustfmt 檢查格式，Clippy 檢查所有目標並將警告視為錯誤，接著跑 Rust 測試 | `npm run api:test`，需已啟動範例資料庫 |
| 型別與契約 | `tsc --noEmit` 檢查前端，SQLx 在 Rust 編譯時核對查詢，契約檢查核對生成檔 | `npm run check`、`npm run contract:check`，後者需資料庫 |

兩條加強規則保留程式已經知道的型別資訊。

- `quality/no-known-value-widening` 會攔下 `const sample: unknown = { total: 100 }`。讓 TypeScript 推斷已知值，將 `unknown` 留給需要驗證的外部輸入。
- `quality/no-object-parameters` 會攔下 `row: object` 這種過寬的參數。名冊內部可直接使用 `row: Customer`，讓編譯器檢查欄位。

Lint 與格式檢查涵蓋 `src`、`tools`、`e2e`、根目錄的 `*.mjs` 與 Oxlint 設定檔。無須再加 ESLint、Biome 或 Prettier。Super-Linter 是選配，只有同階段已有同版本、同範圍的 Gitleaks 證據時，才用 `npm run security -- --deps-only` 略過重複掃描。

## 修改與交付

日常開發先跑與改動最相關的測試，再做完整驗收。[npm scripts](package.json) 定義檢查順序，[desk.mjs](tools/desk.mjs) 負責服務啟停與契約比對。

- 用 `npm test` 檢查篩選與 API 回應驗證。同一份資料庫和 API 已啟動時，執行 `npm run verify`。修改 Rust 後先重啟 API。
- 想看空白金額的回歸案例，可在資料庫與 API 運作時先跑 `npm run build`，再跑 `npm run e2e -- -g 過期`。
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
