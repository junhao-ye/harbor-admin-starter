# Harbor｜Vite 管理系統開發規範與工作流程

## 01　從客戶名冊開始

**改完程式，下一位接手的人要怎麼確認使用者仍能完成工作？** Harbor 用一份名冊走完資料庫到畫面的路徑。先跑通範例，再換成自己的業務模型，沿用契約生成、服務管理和驗證指令。

> 初次啟動讀 02–03。規劃產品先讀 05。修改程式看 04、06–07。驗收看 08，資安看 09–10，排錯與交付看 11–12。

### 第一個驗收情境

1. 開啟 `http://127.0.0.1:5173/`。確認名冊有 6 位客戶、合計 2965 元。
2. 選「啟用」後只剩 3 位、2800 元。網址出現 `?status=active`，重新整理後仍保留篩選。
3. 搜尋 `atlas`。畫面只留下 Atlas Studio、100 元。改選「停用」應切換成 Atlas Trading、65 元。

### 使用範圍

此版本提供唯讀名冊、搜尋、狀態篩選、可分享網址、訂單加總及錯誤提示。適合先驗證內部管理流程。資料只供示範，沒有登入、個別使用者授權、寫入或持久化。使用前請確認不會接入真實客戶資料。

### 三層工程體系如何分工

假設有人提議將名冊分頁。使用者看到的合計要跟著頁面變動嗎？這個例子說明三層各自要交出什麼結果。分頁仍是提案。

| 層次 | 要解決的問題 | 可以核對的成果 |
|---|---|---|
| 1 · Agent 工作規範 | 需求有兩種解讀。依既有工作指引找出決策人，用具體資料問清楚。 | 假設兩頁各有一筆，分別為 100、65 元。第一頁要顯示 100 還是 165？記錄決議與依據（第 05 節）。 |
| 2 · Harbor 工程架構 | 若只拿到當頁資料，瀏覽器無法算出全部符合條件的總額。 | 當頁小計可沿用可見列加總。要跨頁總額就檢查後端查詢、回應契約與使用端（第 04、06 節）。 |
| 3 · 可執行的約束 | 建置通過仍可能算錯，換人維護時也可能改回舊行為。 | 依決議測兩頁、切換篩選和零筆結果。核對 API 與畫面，再記錄受測版本、結果和未測範圍（第 07–12 節）。 |

人負責決定範圍、可接受的風險與是否交付。Agent 可依 `AGENTS.md` 協助釐清、實作與復驗。Harbor 的指令可獨立執行，不需要特定 Agent 或全域設定。

### 持續改善如何落實

借鏡 Lauren Tan（@poteto）把經驗寫進程式結構的思路。遇到真實缺陷，先問「如果明天又發生，哪個檢查會失敗？」第 07 節以缺少金額為例，說明一次修復如何成為下一次的驗收條件。

優先沿用能準確辨認問題的檢查。欄位關係用型別，資料限制用資料庫約束，重複的程式寫法用 Lint。跨系統先驗實際輸入，畫面行為再用瀏覽器驗收。

> 名冊如何加總由業務決定，留在專案測試。契約比對等共通做法，先在另一個專案驗證能攔下同類錯誤、放行合法輸入，並確認沒有既有工具涵蓋，再考慮回饋模板。

## 02　準備本機環境

**在含 package.json 的專案根目錄操作。** 以下以 Windows PowerShell 7 為主。Node、Docker CLI 與瀏覽器在 Windows 執行，專案腳本會在 WSL 內呼叫 Cargo。

| 項目 | 本次使用的組合 | 確認方式 |
|---|---|---|
| 前端 | Node 24.13、npm 11.13 | `node -v`、`npm -v` |
| 資料庫 | Docker Desktop、Compose v5、PostgreSQL 17 Alpine | `docker info`、`docker compose version` |
| API | WSL Ubuntu-24.04、Rust 1.101、C 連結器 | 先跑下列指令 |
| UI 測試 | Playwright 由 npm 安裝，使用 Windows Edge | 確認本機可開啟 Edge |

```powershell
wsl -l -q
wsl -d Ubuntu-24.04 --exec /bin/bash -lc 'cargo -V && cargo clippy -V && rustfmt -V && cc --version'
npm ci
```

若發行版名稱不同，在使用的終端設定 `$env:HARBOR_WSL = "實際名稱"`。WSL 須能經由 127.0.0.1 連到 Windows 發布的資料庫，Windows 也須能連回 WSL API。請在可以互通的本機環境使用。

### WSL 無法下載 Rust 依賴時

本機曾發生 crates.io 連線逾時。若 Windows 的 Cargo 已快取相同鎖檔依賴，可在首次啟動 API 前於專案根目錄執行一次。若 Windows 能連網但快取不全，移除 `--offline` 後重試。沒有此問題可直接到第 03 節。

```powershell
Push-Location api
try {
  if (Test-Path .cargo/config.toml) { throw "Review existing config" }
  $cfg = cargo vendor --locked --offline ../.vendor
  if ($LASTEXITCODE) { throw "Cargo cache incomplete" }
  New-Item -ItemType Directory -Force .cargo | Out-Null
  $cfg | Set-Content -Encoding utf8NoBOM .cargo/config.toml
} finally { Pop-Location }
```

這段只在本專案建立 `.vendor/` 與 `api/.cargo/config.toml`，兩者均不交付。更新 Cargo.lock 後須同步更新本機依賴來源。npm 鎖檔沿用原型的 registry.npmmirror.com，離線使用須已有完整快取。

## 03　啟動、驗收與關閉

### 交付驗收 · 一個終端

完成第 02 節後，從沒有啟動服務的狀態執行。交付前另跑第 10 節掃描。

```powershell
npm run verify:all
```

先確認連接埠空閒，再建立隨機命名的 Compose 專案與臨時密碼。資料庫健康、Rust API 綁定成功且客戶端點回應成功後，執行第 08 節整套驗證。Playwright 會啟動建置後的預覽。檢查完成或測試失敗，都會關閉本次 API 並清理該 Compose 專案。查看最終退出碼，0 才是成功。

### 互動開發 · 兩個終端

終端 A 依序執行以下兩行。首次 db:up 會建立本機 `.env.harbor`，請勿提交。資料庫健康後才啟動 API。

```powershell
npm run db:up
npm run api
```

等 API 啟動，在終端 B 確認回應，再啟動開發畫面。

```powershell
Invoke-RestMethod http://127.0.0.1:39171/api/customers
npm run dev
```

開啟 `http://127.0.0.1:5173/` 並完成第 01 節操作。修改 Rust 後重啟 API。同一專案已有資料庫與 API 時，執行 `npm run verify` 即可保留開發服務。

| 埠 | 用途 | 使用模式 |
|---|---|---|
| 55483 | PostgreSQL | 一鍵驗收與開發 |
| 39171 | Axum API | 一鍵驗收與開發 |
| 4173 | Playwright 預覽 | 兩種驗收指令 |
| 5173 | Vite 即時更新 | 互動開發 |

> 開發結束時先在 B、A 按 Ctrl+C，再執行 `npm run db:down`。資料庫使用 tmpfs，容器停止即可能遺失資料。請勿套用至共用環境。

## 04　架構與檔案分工

**先從使用者的動作找入口。** 重新載入會讀一次 API。名稱搜尋、狀態切換與合計都在瀏覽器內完成。只有狀態寫回網址，搜尋字串留在記憶體。

```text
瀏覽器 → Vite /api 代理 → Axum GET /api/customers → SQLx → PostgreSQL
畫面   ← 篩選與加總     ← 回應檢查 ← JSON 客戶清單

Rust 路由與 Customer → utoipa → openapi.json → schema.d.ts → openapi-fetch
```

| 變更意圖 | 主要入口 | 必須同步核對 |
|---|---|---|
| 初始載入與失敗 | `src/main.tsx`、`src/api.ts` | 載入、錯誤、空清單的區別 |
| 可見列、合計 | `src/filters.ts` | `src/filters.test.mjs`、`src/customer.test.mjs` |
| 互動、網址與版面 | `src/screen.tsx` | `e2e/customers.spec.mjs` |
| 視覺基礎 | `src/style.css`、`input.tsx`、`cn.ts` | Tailwind 4、shadcn Input 授權 |
| HTTP、SQL、回傳型別 | `api/src/main.rs` | Rust 測試及兩份契約產物 |
| 表結構、測試資料 | `api/migrations/`、`api/seed.sql` | `api/init.sh` 與資料庫重建 |
| 權限、請求與錯誤 | `api/src/security.rs`、`api/reader.sql` | Rust 測試與 `e2e/security.spec.mjs` |
| 機密與依賴 | `tools/security.mjs` | `.gitleaks.toml` 與兩份鎖檔 |
| 本機執行與驗證 | `package.json`、`tools/desk.mjs` | Compose、Vite、Playwright 設定 |

### 保持可替換

React 元件只持有介面狀態。資料請求集中在 API 邊界，純計算保持可單獨測試。後端目前只有一個查詢，路由、資料型別和測試可以放在同檔。第二個模組出現並確實需要共用時再抽取。

Vite 在開發和預覽時都把 `/api` 代理到 39171。交付 `dist/` 不會帶走代理或 Rust 服務。上線前要另外設計相同路徑的轉送與存取控制。

<a name="discovery"></a>

## 05　從需求到可交付變更

**先分辨要做決策，還是已有規則可驗證。** 新產品、MVP 或規則有歧義時，先找一次真實事件和當事人的做法。可以用 `product-requirements-discovery` 協助訪談，Harbor 本身不需要安裝這項技能。若只是改清楚的標題，直接核對文字與對應介面即可。

### 產品探索如何收斂

以「只看有訂單的客戶」為例。以下是討論草案，沒有把未經訪談的假設當成營運事實。

| 層次 | 要問的問題 | F-02 草案 |
|---|---|---|
| 目標 | 上一次為什麼需要這份名單？ | 通知下過單的人，還是查詢有消費金額的人？兩者會選出不同名單。 |
| 場景 | 誰在何時使用，現有流程卡在哪裡？ | 請營運人員用去識別的例子示範，記下資料來源與決策人。 |
| 流程 | 哪一步會因新功能改變？ | 假設先選狀態、搜尋名稱，再依訂單篩選，最後核對可見列和金額。 |
| 邊界 | 本期投入多少，哪些可以延後？ | 候選範圍只含唯讀篩選。匯出、寄信與寫入另議。工期與優先級待確認。 |
| 驗收 | 哪筆資料能區分兩種規則？ | 以無訂單、零元訂單和正金額訂單三位客戶核對名單。 |

### 哪些結論可以交給工程

把需求編號連到來源、已決規則與驗收案例。編號在這份手冊中用來對照示例，現有測試可直接引用名稱。若已有需求系統，沿用原編號即可。

- **F-01 已實作。** 狀態和名稱取交集，合計只算可見列。依據是第 01 節、`api/seed.sql` 與名冊測試。是否改善工作仍需向使用者確認。
- **F-02 待決。** 請業務負責人確認零元訂單是否入選，補上決議日期、來源及受影響情境。這會影響查詢、契約與畫面，所以先保留兩套驗收草案。其他已確認的功能可獨立進行。

> 高風險假設可先用少量合成資料隔離試作。若兩種解讀得出不同名單，將差異帶回確認。原型能揭示差異，無法替使用者決定哪一種正確。

### 從驗收案例到可執行的約束

先按第 04 節找到程式入口，記下目前行為。以下用「前提、操作、可觀察結果」對照已存在的檢查。修復時先確認錯例因原缺陷失敗，合法例仍通過。

| 案例 | 前提與操作 | 預期結果與檢查位置 |
|---|---|---|
| F-01a 正常 | 載入六位客戶，選啟用並搜尋 `atlas`。 | 只有 Atlas Studio，合計 100 元。`e2e/customers.spec.mjs` 逐列核對姓名、狀態和金額。 |
| F-01b 邊界 | 保留搜尋，改選停用，再改搜 `zzz`。 | 先見 Atlas Trading、65 元，接著 0 筆、0 元。`src/filters.test.mjs` 另用小型樣本核對交集。 |
| F-01c 異常 | API 把金額欄位改成 `order_total`，缺少 `total`。 | `src/api.ts` 拒絕資料。Edge 應見「暫時無法載入客戶」，表格隱藏。 |

PowerShell 用 `npm.cmd run e2e -- --list -g F-01` 列出兩個案例。F-01a、b 共用同一段操作，F-01c 單獨測過期回應。按第 08 節執行。只核對筆數與合計會漏掉兩位 Atlas 客戶姓名對調。

### F-02 的兩套驗收草案

| 合成情境 | 至少一筆訂單 | 消費總額大於零 |
|---|---|---|
| Moss Lab，沒有訂單 | 排除 | 排除 |
| 另建一位客戶，只有一筆零元訂單 | 納入 | 排除 |
| Atlas Studio，兩筆合計 100 元 | 納入 | 納入 |

1. 現行 `LEFT JOIN` 搭配 `COALESCE` 讓前兩個情境都回傳 0。若只需正金額，現有 `total` 已足夠。若看訂單存在性，可試用 `COUNT(o.id)`，驗證零筆與一筆的差別。不要用會計入外連接空列的 `COUNT(*)`。
2. 確定要改 API 才按第 06 節處理 SQLx、契約和使用端。用獨立資料補測，保留原有六筆基準。確認新條件和狀態、搜尋取交集，清除條件後恢復原結果。
3. 依第 08 節做完整驗收，依第 09–10 節核對風險及掃描，最後按第 12 節交付。F-02 尚未實作，現有測試通過不代表該需求已完成。

## 06　資料庫、Rust 與契約變更

### 結構與資料分開管理

`api/init.sh` 依檔名逐一套用 `api/migrations/*.sql`。請沿用四位數前綴，例如 `0002_customer_email.sql`，之後建立 `api/reader.sql` 定義的唯讀角色，最後載入 `api/seed.sql`。已經使用的遷移保留原樣。新檔需用一份新建資料庫驗證，現有容器執行 db:up 不會自動套用新檔。

- `seeded_customers` 確認 Atlas Studio 有兩筆訂單、Moss Lab 沒有訂單。即使合計不變，合併訂單或新增零元訂單都會破壞測試前提。
- SQL 用具名欄位、明確型別與參數綁定。訂單金額由資料庫檢查非負。保留 `LEFT JOIN` 與 `COALESCE`，使沒有訂單的客戶仍有一列且金額為 0。
- `sqlx::query_as!` 在編譯查詢時檢查欄位和型別。OpenAPI 限制單筆 `total` 為 0 到 9,007,199,254,740,991。查詢失敗、單筆超界或合計超出安全範圍時，API 回傳 503。仍要核對各列與總額。
- 查詢文字改動後，在新結構的本機資料庫上跑 `npm run sqlx:write`。它設定 `SQLX_OFFLINE_DIR` 並執行 cargo check。檢視 `api/.sqlx/` 的新增與過期檔案。此指令不會清除舊快取，也不等同於完整的離線快取一致性檢查。

### 有意變更 API 時

1. 先從 Rust 路由與 `Customer` 追到 `src/api.ts`、畫面及其他使用端，確認相容性需求。按需更新 SQL、型別、utoipa 註解、路由註冊與案例。若輸出不變，契約應維持原狀。
2. 先跑 `npm run contract:check` 確認差異。決定是否需過渡欄位或 API 版本，確保舊客戶端可繼續使用。
3. 確認後才執行下列指令。比對兩份產物，同步調整 `src/api.ts` 的執行期檢查、使用端及測試。重啟 API 後跑完整驗證。

```powershell
npm run contract:write
npm run contract:check
npm run check
```

> 生成方向固定為 Rust → OpenAPI → TypeScript。請勿直接編輯兩份產物來消除失敗。單獨執行契約或 SQLx 指令前先 db:up。一鍵驗收會自備資料庫。

## 07　前端規範與錯誤處理

### 將資料檢查放在入口

`src/api.ts` 透過 openapi-fetch 呼叫 `GET /api/customers`。`Customer` 取自生成型別。網路回應仍需要在執行時檢查，尤其是後端與畫面分批部署時。

| 資料 | 這個專案的約定 | 異常時的結果 |
|---|---|---|
| 整體 | HTTP 成功且資料是陣列 | 顯示錯誤提示，隱藏表格 |
| id、name、active | 唯一的 int32 ID、字串、布林值 | 同名可接受，重複 ID 拒絕整份回應 |
| total | 單位為元，非負安全整數，加總也要安全 | 不補零、不顯示部分金額 |
| 空陣列或搜尋無結果 | 顯示找不到客戶與零合計 | 保留可操作的篩選欄 |
| status | active、inactive 或全部 | 無效值按全部顯示 |

`src/customer.test.mjs` 比對 Customer 必填鍵、基本型別與整數格式。透過客戶查詢入口送入合法、缺欄、錯型和越界回應。修改必填欄位時，同步更新合法樣本與入口檢查。這些測試只涵蓋目前的客戶契約。

### 互動與可讀性

- 搜尋名稱先去頭尾空白，再做不分大小寫的比對。先取得可見列，再計算合計。狀態切換只改 `status`，保留其他查詢參數。選「全部」才移除該參數。
- 優先使用原生表格、搜尋框、下拉選單及可存取名稱。等待、錯誤與結果使用明確的文字和狀態角色。保留鍵盤焦點樣式，窄螢幕檢查頁面溢位。
- 使用現有 Tailwind 主題與 shadcn Input。`cn` 合併有條件的樣式。只有出現重複元件需求時才擴充共用層。不要在瀏覽器程式或 Vite 公開變數中放資料庫密碼。

### 回歸案例 · 金額欄位改名

原型把 `total` 改成 `order_total`，前端仍使用舊宣告。建置通過，六筆金額卻全空白。第 05 節的 F-01c 保留了這個輸入。下圖說明如何驗證修復是否可靠。

```mermaid
flowchart TD
    accTitle: 從空白金額到回歸測試
    accDescr: 先讓舊版重現錯誤。修復後驗證過期回應被拒絕、合法資料照常顯示，兩種情境都納入日常驗收。
    Input["重現原始回應<br/>只有 order_total，缺少 total"] --> Red{"測試能抓到舊版的<br/>空白金額嗎？"}
    Red -->|否| Cause["核對回應與失敗原因<br/>修正測試或環境"]
    Cause --> Input
    Red -->|是| Fix["修正資料入口與錯誤處理"]
    Fix --> Bad["過期回應<br/>顯示錯誤並隱藏表格"]
    Fix --> Good["合法回應<br/>驗姓名、狀態與合計"]
    Bad --> Suite["保留在 Node 與 Edge 測試<br/>隨 npm run verify 重跑"]
    Good --> Suite
    class Input,Suite primary
    class Fix artifact
    class Cause caution
    classDef primary fill:#115e59,stroke:#2dd4bf,color:#fff
    classDef artifact fill:#1e3a5f,stroke:#60a5fa,color:#fff
    classDef caution fill:#883914,stroke:#fb923c,color:#fff
```

`src/customer.test.mjs` 逐一移除必填欄位。`e2e/customers.spec.mjs` 攔截過期回應，另走真實資料庫核對合法金額。兩者已納入第 08 節的驗收流程。重跑時沿用第 05 節指令，不必撤回修復。

## 08　驗證命令與攔截範圍

**改動 Rust、SQL、契約或交付程式時優先用 `npm run verify:all`。** 日常開發可用 `npm run verify` 沿用已啟動的服務，改過 Rust 先重啟 API。 兩者共用下列流程，遇到第一個失敗就停止。單獨 build 只查型別與打包。

| 指令 | 驗證內容 | 不能取代的檢查 |
|---|---|---|
| `npm run api:test` | rustfmt、Clippy 全目標且警告視為錯誤、cargo test 連 PostgreSQL | HTTP 與畫面 |
| `npm run contract:check` | 從 Rust 重新生成比對 JSON、型別檔，不覆寫 | 已啟動服務實際回應 |
| `npm run lint` | Cloudflare Oxlint 與兩條強化規則 | TS 型別、業務邏輯 |
| `npm run fmt` | Oxfmt 唯讀檢查 | 行為、資料正確性 |
| `npm test` | 契約、唯一性、篩選、合計、摘要與掃描判讀 | 介面事件與代理 |
| `npm run build` | `npm run check` 後由 Vite 輸出 dist | 後端及完整回歸 |
| `npm run e2e` | preview 讀取剛建置的檔案，Edge 操作真實名冊與攔截錯例 | 正式部署與完整無障礙稽核 |

### 先做定向檢查，再完整驗收

以 4 位客戶的 16 種啟停排列配合 5 個查詢，驗證啟停分組互斥且完整、追加搜尋不會擴大集合、合計等於可見金額，另查空集合。下例假設開發服務已就緒。

```powershell
npm test
npm run build
npm.cmd run e2e -- -g F-01
npm run verify
```

Lint 與格式檢查涵蓋 src、tools、e2e、根目錄 mjs 及 Oxlint 設定。TypeScript 嚴格檢查以 src 與生成型別為主。生成檔由契約命令管理。Oxlint 額外啟用 `quality/no-known-value-widening` 和 `quality/no-object-parameters`，Oxfmt 不自動排序匯入。

若改動權限或錯誤處理，先重跑第 09 節對應的允許與拒絕案例。重複驗收沿用 `tools/desk.mjs` 的服務管理，保留失敗退出和清理。

只格式化改過的檔案，例如 `npx --no-install oxfmt --write src/api.ts`。同一批檔案只配置一套格式化工具。此範例不需要額外的 Linter 或付費服務。

## 09　本機資安基線

**每次 verify 都會執行。** Rust 直接驗證角色、資源限制與錯誤處理，Playwright 透過預覽入口核對標頭。這些測試不依賴外部漏洞公告。

### 資料庫邊界

初始化使用獨立的高權限密碼。API、SQLx 編譯與測試使用 `harbor_reader`，只授予 customers、orders 的查詢權。啟動前核對角色、建表與暫存表權限、兩張表的讀寫授權和 SQL 時限。設定不符時不開放 API。測試另執行不命中資料的 UPDATE，預期 PostgreSQL 拒絕並回傳 SQLSTATE 42501。

首次從舊版升級，請先停止舊 API。確認容器只有可丟棄的範例資料，再執行 `npm run db:down`、`npm run db:up`。既有容器不會自動重建。請透過 npm 腳本建立資料庫，以產生獨立的初始化密碼。

### 目前的資源上限

| 約束 | 本機預設與結果 |
|---|---|
| 請求主體 | 最多 16 KiB。超限回 413 |
| 同時處理 | 每個 API 程序 16 個請求，無空位時回 503 |
| 處理時限 | 讀取主體與等待處理器共 5 秒，超時回 504 |
| SQL 連線 | 最多 8 條，取得連線最多等 2 秒。角色預設單句 3 秒 |
| HTTP 錯誤 | 5xx 清除回應內容，保留狀態碼，不傳出內部錯誤細節 |

### 瀏覽器與部署邊界

API 設定 no-store、nosniff、no-referrer 和限制嵌入的 CSP。Vite 預覽頁只載入同源資源，禁止被嵌入。開發頁保留熱更新需要的行為，未套用預覽頁的完整 CSP。部署 dist 時需由正式主機另設標頭與 HTTPS。

> 這些值是小型示範的起點。未限制整體連線數、每位使用者的速率或名冊總筆數。唯讀角色仍能查閱全部名冊，尚無登入或逐筆授權。

## 10　機密與依賴掃描

**完整交付另執行 `npm run security`。** 安裝與公告更新需要網路。Windows x64 可用下列安裝指令，已有相容工具時可直接使用 PATH。安裝腳本核對官方 ZIP 的固定 SHA-256 後，只解出兩個程式到專案 .tools，不變更全域 PATH。

```powershell
pwsh -File tools/install-security.ps1
npm run security
```

| 工具 | 範圍與資料流 |
|---|---|
| Gitleaks 8.30.1 | 掃描目前目錄，遮蔽內容。規則沿用內建清單，排除本機工具、依賴、產物及自動建立的 .env.harbor。未掃 Git 歷史 |
| npm audit | 依 package-lock.json 查詢 npm 官方公告，含開發依賴。套件名稱和版本會送往 registry.npmjs.org。加入未公開套件前先確認組織政策並調整來源 |
| cargo-audit 0.23.0 | 讀取 api/Cargo.lock，更新 RustSec 公告資料庫。需有可寫入的 Cargo 快取與網路 |

### 如何判讀

- `0 PASS` 表示本次執行範圍未回報已知漏洞或機密。RustSec 額外提示需檢閱。
- `1 FINDINGS` 表示有發現。先檢視套件、公告或機密位置。若是真實機密，先撤銷或輪替，再清理來源並重跑。避免在報告貼出原值。
- `2 INCOMPLETE` 表示至少一項沒有完成，例如缺少工具、公告服務不可達或程序逾時。保留其他結果，處理原因後再跑。不可標成全數通過。

### 與 Super-Linter 分工

本機預設跑三項。只有同一階段已由 Super-Linter 提供同版、同範圍的 Gitleaks 證據時，才使用 `npm.cmd run security -- --deps-only`。此模式會明列 Gitleaks 未執行，交付附上另一份證據。其餘 lint、格式和既有 CI 不變。

`.env.harbor` 只供本機使用。不要將它和 .tools、容器環境或未遮蔽日誌放入版本控制或交付包。保護 Docker 管理權限，開發密碼仍可被有權檢視程序或容器的人員讀取。

## 11　故障診斷與復驗

**從最靠近故障的邊界查起。** 先看第一個失敗的指令，再檢查該層的輸入。以下操作都以本機隔離專案為限。

| 症狀 | 優先檢查與處理 |
|---|---|
| npm ci 失敗 | 確認版本、鎖檔與套件來源可達。快取齊全可用 `npm ci --offline`。保留鎖檔以便重現。 |
| db:up 失敗 | 檢查 Docker Desktop、55483 及下方資料庫日誌。若初始化失敗，先修 SQL，再重建範例容器。 |
| WSL 找不到 cargo 或編譯逾時 | 核對發行版、登入 shell 的 PATH 與連結器。若是 registry 連線問題，使用第 02 節快取流程。 |
| API 拒絕連線 | 等編譯完成。檢查 WSL 與 Windows 的 localhost 互通、39171 是否被其他副本占用。 |
| API 回 503 | 先檢查資料庫與表結構，再看 Rust 測試。`.env.harbor` 要與建立容器時一致。 |
| 契約不同 | 核對意圖及變更方向。還原意外修改，或依第 06 節正式更新。 |
| 型別正確但畫面失敗 | 檢查實際 JSON、執行中的 API 版本及 Vite 代理。重啟後跑 build 和 e2e。 |
| Playwright 啟動失敗 | 確認 Edge 存在、4173 空閒、dist 為最新建置。測試失敗的截圖在 test-results。 |

### 一鍵驗收中斷

如遇埠占用，先確認服務歸屬。若屬於本專案，選用 verify。強制終止程序或 Docker 故障可能導致清理未完成。用 `docker compose ls` 對照日誌中的隨機專案名稱，確認歸屬後才清理。切勿批次停止其他服務。

### 開發模式診斷指令

```powershell
docker compose --env-file .env.harbor ps
docker compose --env-file .env.harbor logs --tail 30 db
Invoke-RestMethod http://127.0.0.1:39171/api/customers
Invoke-RestMethod http://127.0.0.1:5173/api/customers
```

最後一行需要 dev 正在執行。兩次回應應有相同的 6 筆資料。若 API 正常但 5173 失敗，先檢查 proxy。分享日誌前移除連線字串、機密與真實資料。

## 12　交付與上線邊界

### 程式交付的驗收基準

| 核對項目 | 這一版可以重跑的基準 |
|---|---|
| 正常資料 | 全部 6 筆／2965 元，啟用 3 筆／2800 元，停用 3 筆／165 元 |
| 業務邊界 | Moss Lab 沒有訂單仍為 0 元。無結果時 0 筆／0 元 |
| 操作 | 刷新保留狀態，搜尋與狀態取交集，其他網址參數保留，390 px 無整頁橫向溢位 |
| 失敗處理 | 過期欄位、重複 ID、負數、字串金額、合計超界、斷線或 HTTP 503 皆報錯。空名冊顯示零筆 |
| 工具 | 驗收退出 0，Rust 6、Node 6、Edge 5。分開記錄掃描結果與缺口 |

### 從驗證結果追到交付版本

- **程式變更**　記錄需求或缺陷、重現步驟、修改範圍、生成檔差異及相容性。列出定向、完整驗收、畫面與獨立掃描的結果，附未測範圍、風險與回復方式。
- **最終核對**　記下受測提交與未提交差異。`verify:all` 比對驗收前後的來源摘要，變動就失敗。以 `Verification inputs` 後的值取代 `<摘要>`，執行 `node tools/desk.mjs confirm <摘要>`。不符時重跑。修復或精簡後仍需同環境完整回歸與行為對照。
- **純文件**　核對命令、路徑、章節連結與相關範例。若修改三語 README 或 Mermaid，核對三語流程、實際渲染及導覽。文件核對結果只代表本次文件範圍。
- **透過 PR 交付**　確認目標分支、檔案差異與已驗證的提交相符，檢查既有審查及 CI 結果。公開前排除機密、個資和本機產物，保留第三方聲明。合併後核對遠端內容。

> `tools/checks.mjs` 列出選檔，包含原始碼、測試、契約、鎖檔及主要設定。摘要不涵蓋文件、環境、`dist`、服務或獨立掃描。`verify` 不產生摘要。過期或未測項目須明列。

### 從範例進入實際產品

1. 需要長期保存資料時，先規劃持久化、版本化遷移、備份及還原演練。停用示範資料，按正式用途重審角色與機密管理。
2. 接入真實資料前，補上身分驗證、伺服器端授權與資料隔離測試。首次寫入前先設計輸入限制、交易、併發處理與稽核。
3. 部署時分別供應靜態 dist 與 API，配置 HTTPS、同源路由、機密管理、日誌與回復流程。資料量擴大時量測查詢與傳輸，再決定分頁與伺服器端加總。

> 目前驗收只涵蓋本機 Windows、WSL、Docker 與 Edge。正式主機、持久化升級、其他作業系統和瀏覽器仍需各自驗收。
