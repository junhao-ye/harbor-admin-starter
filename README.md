# Harbor · 管理系統起始專案

**繁體中文** · [简体中文](README.zh-CN.md) · [English](README.en.md)

**Harbor 是給開發者和 AI Agent 共用的管理系統起始專案。每次改動後，接手的人都能重跑相同案例，核對使用者看到的結果。**

一份唯讀客戶名冊串起 Vite、React、Tailwind CSS、Rust Axum、SQLx 與 PostgreSQL。你可以搜尋客戶名稱、透過網址分享狀態篩選條件，並查看符合條件的訂單合計。

**僅供本機示範。** 請使用範例資料。專案沒有登入、個別使用者授權或持久化儲存，請勿對外開放服務或接入真實客戶資料。

[緣起](#緣起) · [設計取捨](#設計取捨) · [可執行的約束](#可執行的約束) · [Lint 與格式](#lint-與格式) · [快速驗收](#從乾淨環境驗收) · [開發手冊](docs/guide.md)

圖解　[三層工程體系](#三層工程體系) · [產品需求探索](#產品需求探索) · [系統架構](#系統架構) · [開發 Workflow](#開發-workflow) · [自動化驗證流程](#自動化驗證流程)

## 緣起

原型實驗中，我們把 API 的 `total` 改成 `order_total`。型別檢查和建置都通過，名冊上六筆金額卻全是空白。前端仍拿舊宣告檢查程式，這些檢查沒有涵蓋瀏覽器收到的資料。

我們只做一份名冊，讓你沿著一筆訂單從資料庫查到畫面。新專案可換掉名冊，沿用契約生成、驗證指令和安全檢查。

### 三層工程體系

人決定業務目標、可接受的風險與是否交付。中間三層分別回答「要做什麼」「改哪裡」「怎麼證明」。

```mermaid
flowchart TD
    accTitle: 三層工程體系
    accDescr: 人決定目標，Agent 依工作規範釐清案例，在 Harbor 實作，再由可執行的約束驗證。失敗就追查原因，通過後交由人審查。
    Goal["人決定目標與範圍"] --> Work["1 · Agent 工作規範<br/>釐清規則與驗收案例"]
    Work --> App["2 · Harbor 工程架構<br/>實作資料、契約與畫面"]
    App --> Check["3 · 可執行的約束<br/>型別、Lint、測試與掃描"]
    Check -->|失敗| Trace["定位原因與受影響的規則"]
    Trace --> Work
    Check -->|通過| Review["人核對證據與風險<br/>決定是否交付"]
    class Goal,Review primary
    class Work,App,Check artifact
    class Trace caution
    classDef primary fill:#115e59,stroke:#2dd4bf,color:#fff
    classDef artifact fill:#1e3a5f,stroke:#60a5fa,color:#fff
    classDef caution fill:#883914,stroke:#fb923c,color:#fff
```

| 常見問題 | Harbor 的做法 |
| --- | --- |
| 需求含糊，實作後才發現名單選錯 | 先用[零元訂單](#產品需求探索)區分兩種規則，請業務負責人決定。 |
| 新專案重做基礎建設，又提前加入不需要的服務 | 沿用[一條完整資料路徑](#系統架構)，等第二個功能確實需要共用時再抽取。 |
| 跨層修改破壞畫面，換人後又犯同樣的錯 | 把曾經漏掉的輸入保留為[回歸案例](#可執行的約束)，隨日常驗收重跑。 |
| 只知道「已完成」，不清楚測了哪一版、哪些權限 | [驗收與掃描](#自動化驗證流程)分開記錄，附上唯讀角色拒絕寫入的測試結果與未測範圍。 |

使用 Agent 時，可由 `AGENTS.md` 指引工作方式。專案本身可直接執行，無須安裝全域技能。

## 產品需求探索

「幫我找出有訂單的客戶」聽起來像一個篩選器。先問營運人員上次為何要找這群人。若要通知所有下過單的人，一筆零元訂單也可能算數。若要找有消費金額的人，名單就不同。

規劃 MVP 或規則有歧義時，從最近的事件、現行做法和決策紀錄找證據。可用 `product-requirements-discovery` 協助訪談，也可直接用下表。只改明確的文案可直接核對差異。

```mermaid
flowchart TD
    accTitle: 產品需求探索
    accDescr: 從使用者目標與現況找出本期範圍。用具體反例釐清分歧，只有確認的規則才轉成驗收案例。
    Goal["誰在什麼情境下<br/>要得到什麼結果？"] --> Scope["走一次現有流程<br/>劃定本期範圍"]
    Scope --> Rule{"規則已確認？"}
    Rule -->|否| Pending["F-02 · 待決<br/>零元訂單算嗎？"]
    Pending -->|取得決議| Scope
    Rule -->|是| Ready["記錄規則與依據<br/>如 F-01 可見列合計"]
    Ready --> Cases["連結來源與驗收案例<br/>正常、邊界、拒絕"]
    class Goal,Cases primary
    class Ready artifact
    class Pending caution
    classDef primary fill:#115e59,stroke:#2dd4bf,color:#fff
    classDef artifact fill:#1e3a5f,stroke:#60a5fa,color:#fff
    classDef caution fill:#883914,stroke:#fb923c,color:#fff
```

| 功能與依據 | 可觀察結果 | 下一步 |
| --- | --- | --- |
| F-01 已實作 · [名冊範例](api/seed.sql) | 狀態與名稱取交集，合計只算可見列。 | 用 [Node](src/filters.test.mjs) 核對交集，用 [Edge](e2e/customers.spec.mjs) 逐列核對[客戶名稱、狀態與金額](#操作客戶名冊)。 |
| F-02 待決草案 · [查詢](api/src/main.rs) | 無訂單和一筆零元訂單的 `total` 都是 0。 | 請業務負責人決定誰應入選，再決定是否需要新增欄位。尚未提供此篩選。 |

## 設計取捨

我們用相同的 API、資料與操作情境比較過 Next.js App Router 和 Vite + React。兩輪 Agent 完成任務的速度排名互換，沒有足夠證據判定哪一套開發更快。這份名冊可以在瀏覽器載入資料，選 Vite 後，前端可直接建置成靜態檔，後端只需維護 Axum。若首屏 HTML 必須包含資料，再評估伺服器端渲染。

### 系統架構

讀取名冊時，Vite 把瀏覽器的 `GET /api/customers` 轉送給 Axum。實線追蹤資料如何回到畫面，虛線表示生成的型別，粗箭頭指向驗收畫面的測試。

```mermaid
flowchart TD
    accTitle: 系統架構
    accDescr: Axum 透過 SQLx 讀取 PostgreSQL。React 只顯示通過驗證的資料，否則顯示錯誤。Rust 另透過 OpenAPI 產生 TypeScript 型別。 Edge 核對 F-01 的畫面。
    DB[("PostgreSQL<br/>customers + orders")] -->|SQLx · 唯讀查詢| API["Axum · Rust Customer"]
    API -->|JSON| Guard{"src/api.ts<br/>欄位與金額有效<br/>且 ID 唯一？"}
    Guard -->|否| Error["顯示錯誤，隱藏表格"]
    Guard -->|是| View["React · 篩選與加總"]
    API -.->|utoipa| Spec["openapi.json"]
    Spec -.->|openapi-typescript| Types["schema.d.ts"]
    Types -.->|Customer| View
    View ==>|F-01 · 畫面驗收| Proof["Playwright · Edge<br/>Atlas Studio · 100<br/>Atlas Trading · 65"]
    class API,View primary
    class Spec,Types,Proof artifact
    class Error caution
    classDef primary fill:#115e59,stroke:#2dd4bf,color:#fff
    classDef artifact fill:#1e3a5f,stroke:#60a5fa,color:#fff
    classDef caution fill:#883914,stroke:#fb923c,color:#fff
```

| 追蹤一筆訂單 | 設計決定與理由 |
| --- | --- |
| 1. PostgreSQL 加總 | [SQLx 查詢](api/src/main.rs)用 `LEFT JOIN` 保留沒有訂單的客戶，`COALESCE` 把空值轉成 0。編譯時核對 SQL，測試再確認第 6 位客戶仍在名冊。 |
| 2. Axum 回傳資料 | `GET /api/customers` 回傳 Rust 的 `Customer`。utoipa 產生 [OpenAPI](openapi.json)，openapi-typescript 產生 [TypeScript 宣告](schema.d.ts)，前後端共用一份欄位定義。 |
| 3. 瀏覽器接收 JSON | [API 入口](src/api.ts)用 openapi-fetch 發送請求，核對欄位與 ID 唯一性，確認每筆金額與合計都是非負安全整數，再把資料交給畫面。 |
| 4. React 顯示名冊 | [篩選函式](src/filters.ts)先取狀態與名稱搜尋的交集，只加總可見列。[畫面](src/screen.tsx)用 Tailwind CSS 和 shadcn Input，網址只保存狀態篩選。 |

這個做法假設瀏覽器取得完整名冊。若日後分頁，先定義「合計」是當頁小計還是所有符合條件的總額。直接在 SQL 加 `LIMIT` 會改變數字的意義。

## 可執行的約束

Harbor 借鏡 Lauren Tan（土豆姐，[@poteto](https://github.com/poteto)）在 [pstack](https://github.com/cursor/plugins/blob/main/harness/pstack/claude-code/skills/poteto-mode/SKILL.md) 中把經驗寫進程式結構的做法。**如何判斷有沒有持續改善？看同樣的錯誤再發生時，哪個檢查會失敗。** 先用原案例證明檢查能辨認缺陷，再確認修復後錯誤輸入被攔下、合法資料仍通過。

怎麼選檢查？能用型別表達的欄位關係交給編譯器。反覆出現、能從程式碼辨認的寫法交給 lint。外部資料在入口驗證，只有使用者操作才看得出的錯誤就補瀏覽器測試。

回到那六筆空白金額，Harbor 分三處檢查。

1. **提交的契約是否過期？** `npm run contract:check` 從 Rust 重新產生規格與型別，在記憶體中比對兩份檔案。發現差異就失敗，保留原檔供審查。
2. **執行中的 API 送了什麼？** [回應測試](src/customer.test.mjs)逐一移除必填欄位、替換錯誤型別，並測試合法的 0 元和超出範圍的金額。
3. **使用者會看到什麼？** [Playwright 回歸測試](e2e/customers.spec.mjs)讓 API 只回傳 `order_total` 作為金額欄位，確認畫面顯示「暫時無法載入客戶」並隱藏表格。

同樣的原則也用在[唯讀權限](api/src/security.rs)。API 啟動前檢查資料庫角色。測試實際送出一條不會命中資料的 `UPDATE`，確認 PostgreSQL 拒絕寫入。要讓不同使用者共用系統，還需另行實作身分驗證與資料存取授權。

### 開發 Workflow

只改 F-01 的[篩選函式](src/filters.ts)時，API 契約應維持不變。[手冊第 05 節](docs/guide.md#discovery)列出驗收案例。名冊特有的規則留在本專案。若其他專案也會遇到同類錯誤，先核對既有工具的覆蓋範圍，再把驗證有效的共通檢查回饋給模板。

```mermaid
flowchart TD
    accTitle: 開發 Workflow
    accDescr: 新功能先確認案例，修復先重現。把能辨認缺陷的檢查納入日常驗收，原路復驗並掃描後交由人審查。
    Feature["新功能<br/>以 F-01 連結驗收案例"] --> Rule["選擇可執行的約束<br/>型別、資料限制或測試"]
    Bug["修復<br/>重現錯誤並保留錯例"] --> Rule
    Rule --> Keep["沿用或補上檢查<br/>納入日常驗收"]
    Keep --> Edit["只改相關程式<br/>契約變更先比對差異"]
    Edit --> Test{"正反例符合預期？"}
    Test -->|否| Edit
    Test -->|是| Check["原路復驗<br/>完整驗收與資安掃描"]
    Check -->|通過| Review["核對變更與驗收證據"]
    class Rule,Review primary
    class Bug,Feature,Keep artifact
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

兩種入口共用同一套驗收，任一步失敗就停止。只有 `verify:all` 會清理自己啟動的服務，測試失敗時也會清理。`npm run security` 需在程式交付前另行執行。

```mermaid
flowchart TD
    accTitle: 自動化驗證流程
    accDescr: 暫存服務和現有服務都依序驗證 Rust、契約、前端品質、測試、建置和瀏覽器行為。另跑機密與依賴掃描，交付者核對兩組結果是否涵蓋最終版本，缺漏時重跑。
    Cold["npm run verify:all<br/>記錄來源摘要並查埠<br/>啟動暫存 DB 與 API"]
    Cold -->|就緒| Verify["npm run verify"]
    Live["已有運作中的 DB 與 API"] --> Verify
    Verify --> Rust["api:test<br/>rustfmt → Clippy<br/>→ cargo test"]
    Rust --> Contract["contract:check<br/>OpenAPI + TypeScript"]
    Contract --> Lint["lint → fmt → npm test<br/>Oxlint → Oxfmt → Node"]
    Lint --> Browser["build → e2e<br/>tsc → Vite → Playwright"]
    Scan["npm run security"] --> Secrets["Gitleaks"]
    Secrets --> Deps["npm audit → cargo-audit"]
    Browser -->|冷啟動通過| Scope["verify:all 清理服務後<br/>比對前後來源摘要"]
    Scope -->|摘要一致| Evidence{"涵蓋最終變更？"}
    Browser -->|沿用既有服務| Evidence
    Scope -->|不同| Stop["驗收失敗，重跑"]
    Deps -->|掃描通過| Evidence
    Evidence -->|否| Again["重跑受影響的檢查"]
    Again --> Evidence
    Evidence -->|是| Done["附證據供審查"]
    class Verify,Scan primary
    class Done artifact
    class Again,Stop caution
    classDef caution fill:#883914,stroke:#fb923c,color:#fff
    classDef primary fill:#115e59,stroke:#2dd4bf,color:#fff
    classDef artifact fill:#1e3a5f,stroke:#60a5fa,color:#fff
```

改動 Rust、SQL 或契約後，以及交付程式前，優先跑 `npm run verify:all`。它會比對驗收前後的[來源摘要](tools/checks.mjs)，不一致就失敗。之後可用 `node tools/desk.mjs confirm <摘要>` 重新核對。摘要不涵蓋文件、環境、建置產物或獨立掃描。交付時另記提交、驗證範圍及缺口。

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

本機需要兩個 linter。**Oxlint** 檢查 JS／TS，**Clippy** 檢查 Rust。`npm ci` 會按鎖檔安裝前端工具。在 WSL 使用 rustup 的開發者可用 `rustup component add clippy rustfmt` 補齊 Rust 工具。

| 用途 | 工具與設定 | 執行方式 |
| --- | --- | --- |
| JS／TS lint | [Oxlint](oxlint.config.ts) 繼承 `@cloudflare/oxlint-config`，另開下方兩條錯誤規則 | `npm run lint` |
| 前端格式 | [Oxfmt](.oxfmtrc.json) 只檢查格式，保留匯入順序 | `npm run fmt` |
| Rust 格式與 lint | rustfmt 檢查格式，Clippy 檢查所有目標並將警告視為錯誤，接著跑 Rust 測試 | `npm run api:test`，需已啟動範例資料庫 |
| 型別與契約 | `tsc --noEmit` 檢查前端，SQLx 在 Rust 編譯時核對查詢，契約檢查核對生成檔 | `npm run check`、`npm run contract:check`，後者需資料庫 |

兩條加強規則保留程式已經知道的型別資訊。

- `quality/no-known-value-widening` 會攔下 `const sample: unknown = { total: 100 }`。讓 TypeScript 推斷已知值，將 `unknown` 留給需要驗證的外部輸入。
- `quality/no-object-parameters` 會攔下 `row: object` 這種過寬的參數。名冊內部可直接使用 `row: Customer`，讓編譯器檢查欄位。

Lint 與格式檢查涵蓋 `src`、`tools`、`e2e`、根目錄的 `*.mjs` 與 Oxlint 設定檔。無須再加 ESLint、Biome 或 Prettier。Super-Linter 是選配，只有同階段已有同版本、同範圍的 Gitleaks 證據時，才用 `npm.cmd run security -- --deps-only` 略過重複掃描。

## 修改與交付

日常開發先跑與改動最相關的測試，再做完整驗收。[npm scripts](package.json) 定義檢查順序，[desk.mjs](tools/desk.mjs) 負責服務啟停與契約比對。

- 用 `npm test` 檢查篩選與 API 回應驗證。同一份資料庫和 API 已啟動時，執行 `npm run verify`。修改 Rust 後先重啟 API。
- 在 PowerShell 用 `npm.cmd run e2e -- --list -g F-01` 列出兩個案例。資料庫與 API 就緒後先跑 `npm run build`，再跑 `npm.cmd run e2e -- -g F-01`。F-01a／b 核對姓名與金額配對，F-01c 攔截過期回應。
- 確定要變更契約時，在資料庫運作期間執行 `npm run contract:write`，一併核對 [OpenAPI](openapi.json)、[TypeScript 型別](schema.d.ts)、[回應驗證](src/api.ts)和[測試](src/customer.test.mjs)。
- 程式交付前另執行下列資安掃描。Windows x64 若已能從 PATH 執行 Gitleaks 與 cargo-audit，可略過安裝指令。

```powershell
pwsh -File tools/install-security.ps1
npm run security
```

Gitleaks 掃描工作目錄。npm 會將套件名稱與版本送至 `registry.npmjs.org`，cargo-audit 會更新 RustSec 公告資料庫。結束碼 `0` 表示通過，`1` 表示有發現，`2` 表示掃描未完成。掃描範圍與 Super-Linter 分工見手冊第 09–10 節。

## 授權

Harbor 採用 [MIT 授權條款](LICENSE)。

shadcn Input 元件保留原有的 [MIT 授權聲明](shadcn-license.md)。
