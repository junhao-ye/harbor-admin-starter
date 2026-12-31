# Harbor · Admin starter

[繁體中文](README.md) · [简体中文](README.zh-CN.md) · **English**

Harbor is a small, read-only customer directory. Search by name, share a status filter in the URL, and see order totals update with the visible rows. The example connects Vite, React and Tailwind CSS to a Rust API built with Axum, SQLx and PostgreSQL.

**Local demo only.** Use the sample data. There is no sign-in, per-user authorization or persistent storage. Keep the services on your machine.

[Origins](#origins) · [Design choices](#design-choices) · [Executable constraints](#executable-constraints) · [Lint and formatting](#lint-and-formatting) · [Quick start](#verify-a-fresh-checkout) · [Development guide](docs/guide.md)

Diagrams　[System architecture](#system-architecture) · [Development workflow](#development-workflow) · [Automated verification](#automated-verification)

## Origins

Harbor started with a question about an admin dashboard. When a developer or an AI agent changes one field, can the project tell us what broke before we ship?

In a prototype, we renamed `total` to `order_total` in the API and left the old TypeScript declarations in place. Type checking and the build passed. All six amounts disappeared from the directory. The code agreed with its local types, but the browser received different data.

That experiment set the scope of Harbor. A single directory lets you trace an order all the way to the screen. Run the example first, then replace it with your first business feature.

## Design choices

We compared Next.js App Router and Vite + React with the same API, data and user tasks. The faster framework for the agent task changed between rounds, so the experiment gave us no clear winner on development speed. This directory can load data in the browser. Vite lets us ship static frontend files and run just the Axum backend. Revisit server rendering if the initial HTML must contain data.

### System architecture

Vite proxies the browser’s `GET /api/customers` request to Axum. Solid arrows trace the data back to the screen. Dotted arrows show how Rust supplies types at compile time.

```mermaid
flowchart TD
    accTitle: System architecture
    accDescr: Axum reads PostgreSQL via SQLx. React shows validated rows or an error. Rust also supplies TypeScript types through OpenAPI.
    DB[("PostgreSQL<br/>customers + orders")] -->|SQLx · read only| API["Axum · Rust Customer"]
    API -->|JSON| Guard{"src/api.ts<br/>Valid response?"}
    Guard -->|No| Error["Show error, hide table"]
    Guard -->|Yes| View["React · filter and sum"]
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

| Follow an order | What happens and why |
| --- | --- |
| 1. PostgreSQL computes totals | The [SQLx query](api/src/main.rs) uses `LEFT JOIN` to keep customers without orders and `COALESCE` to return zero. SQLx checks the query at compile time. A test checks that customer 6 still appears. |
| 2. Axum returns rows | `GET /api/customers` returns Rust `Customer` values. utoipa generates [OpenAPI](openapi.json) and openapi-typescript generates [TypeScript declarations](schema.d.ts) from that contract. |
| 3. The browser receives JSON | The [API client](src/api.ts) uses openapi-fetch, checks the fields in the response and ensures each amount and the sum fit within JavaScript’s safe integer range. |
| 4. React renders the directory | The [filter function](src/filters.ts) combines status and name search, then sums the visible rows. The [screen](src/screen.tsx) uses Tailwind CSS and a shadcn Input. Only the status filter goes into the URL. |

The browser needs the entire directory for this calculation. Before adding pagination, decide whether the total covers the current page or all matching rows. Adding a SQL `LIMIT` alone would change what the total means.

## Executable constraints

Harbor draws on Lauren Tan ([@poteto](https://github.com/poteto)) and the [pstack](https://github.com/cursor/plugins/blob/main/harness/pstack/claude-code/skills/poteto-mode/SKILL.md) principle of encoding lessons in the structure of a project. We call the result an **executable constraint**. Reproduce a real failure, choose a check that catches it for the right reason, then prove the fix against both the failing case and a valid input. The next developer or agent can run the same check.

How do you choose a check? Use types for field relationships and lint for recurring patterns the tool can recognize in source code. Validate external data on arrival. Add a browser test when the failure only shows up through user interaction.

Three checks address the missing amounts at different points.

1. **Are the committed files current?** `npm run contract:check` regenerates the spec and types from Rust in memory. It reports differences and leaves both files untouched for review.
2. **Can the client handle the actual response?** [Response tests](src/customer.test.mjs) remove required fields one at a time, substitute wrong types and exercise zero and out-of-range amounts.
3. **What does the user see?** A [Playwright regression test](e2e/customers.spec.mjs) returns only `order_total` for the amount. It checks that the UI displays the error “暫時無法載入客戶” and hides the table.

The same principle applies to [read-only access](api/src/security.rs). The API checks the database role at startup. A test issues an `UPDATE` that matches no rows and verifies that PostgreSQL rejects it. Sharing the app with other users still requires authentication and data access controls.

### Development workflow

Describe one normal case and one boundary case. For a bug, make the check fail on the original defect before changing the implementation.

```mermaid
flowchart TD
    accTitle: Development workflow
    accDescr: Reproduce bugs or specify new behavior. Repeat targeted checks until they pass, then run full verification and security scans before review.
    Base["Record baseline and goals"]
    Base -->|Bug| Bug["Reproduce the bug<br/>Add a test or lint rule"]
    Base -->|Feature| Feature["Define the expected<br/>UI or API result"]
    Bug --> Edit["Update affected code<br/>and contracts"]
    Feature --> Edit
    Edit --> Test{"Checks pass?"}
    Test -->|No| Edit
    Test -->|Yes| Check["Replay the scenario<br/>Verify and scan"]
    Check -->|Pass| Review["Review diff and results"]
    class Base,Review primary
    class Bug,Feature artifact
    classDef primary fill:#115e59,stroke:#2dd4bf,color:#fff
    classDef artifact fill:#1e3a5f,stroke:#60a5fa,color:#fff
```

## Verify a fresh checkout

Use PowerShell 7 on Windows with Node.js 24, Docker Desktop with Compose, Microsoft Edge and WSL running Ubuntu-24.04. Install Rust, Clippy, rustfmt and a C linker in WSL. Windows and WSL must be able to reach each other over loopback. Set `HARBOR_WSL` if your distribution has a different name.

```powershell
git clone https://github.com/junhao-ye/harbor-admin-starter.git
cd harbor-admin-starter
npm ci
npm run verify:all
```

Leave ports `55483`, `39171` and `4173` free. The command starts a temporary database and API, checks SQL and the OpenAPI contract, runs lint, formatting and tests, then builds the UI and exercises it in Edge. It shuts down its own services on success or test failure. Exit code `0` means the checks passed.

The npm lockfile uses `registry.npmmirror.com`. See section 02 of the [development guide](docs/guide.md) for the Cargo cache fallback when WSL cannot reach crates.io. The guide and sample UI use Traditional Chinese.

### Automated verification

Both entry points run the same checks and stop at the first failure. Only `verify:all` cleans up the services it starts, even on test failure. Run `npm run security` separately before delivery.

```mermaid
flowchart TD
    accTitle: Automated verification
    accDescr: Temporary and existing services use the same Rust, contract, frontend, build and browser checks. Review delivery once both verification and the independent security scans pass.
    Cold["npm run verify:all<br/>Check ports and start<br/>temporary DB and API"]
    Cold -->|Ready| Verify["npm run verify"]
    Live["DB and API running"] --> Verify
    Verify --> Rust["api:test<br/>rustfmt → Clippy<br/>→ cargo test"]
    Rust --> Contract["contract:check<br/>OpenAPI + TypeScript"]
    Contract --> Lint["lint → fmt → npm test<br/>Oxlint → Oxfmt → Node"]
    Lint --> Browser["build → e2e<br/>tsc → Vite → Playwright"]
    Scan["npm run security"] --> Secrets["Gitleaks"]
    Secrets --> Deps["npm audit → cargo-audit"]
    Browser -->|Tests pass| Done["Review for delivery"]
    Deps -->|Scans pass| Done
    class Verify,Scan primary
    class Done artifact
    classDef primary fill:#115e59,stroke:#2dd4bf,color:#fff
    classDef artifact fill:#1e3a5f,stroke:#60a5fa,color:#fff
```

## Try the directory

In one terminal, run `npm run db:up` and then `npm run api`. Once the API starts, run `npm run dev` in a second terminal. Open the [directory](http://127.0.0.1:5173/).

| Action | Expected result |
| --- | --- |
| Open the directory | 6 customers, total 2,965 |
| Select 啟用 (active) and reload | 3 customers, total 2,800. The URL keeps `?status=active` |
| Search for `atlas` | Atlas Studio, total 100 |
| Switch to 停用 (inactive) | Atlas Trading, total 65 |

Stop both terminals with Ctrl+C, then run `npm run db:down`. The database is disposable. Keep `.env.harbor` out of Git.

## Lint and formatting

Harbor uses two linters. **Oxlint** checks JavaScript and TypeScript. **Clippy** checks Rust. `npm ci` installs the frontend tools from the lockfile. If you use rustup in WSL, run `rustup component add clippy rustfmt` there to install missing components. No global AI skills are required.

| Purpose | Tool and configuration | Command |
| --- | --- | --- |
| JS and TS lint | [Oxlint](oxlint.config.ts) extends `@cloudflare/oxlint-config` and enables the two rules below as errors | `npm run lint` |
| Frontend formatting | [Oxfmt](.oxfmtrc.json) checks formatting and keeps import order | `npm run fmt` |
| Rust formatting and lint | rustfmt checks formatting, Clippy treats warnings as errors across all targets, then Cargo runs tests | `npm run api:test` with the sample database running |
| Types and contract | `tsc --noEmit` checks the frontend. SQLx checks queries during Rust compilation. The contract check compares generated files. | `npm run check` and `npm run contract:check`. The latter needs the database. |

The two extra rules keep type information that the code already has.

- `quality/no-known-value-widening` flags `const sample: unknown = { total: 100 }`. Let TypeScript infer the known value and reserve `unknown` for external input that needs validation.
- `quality/no-object-parameters` flags a parameter such as `row: object`. Inside the directory, use `row: Customer` so the compiler can check field access.

The lint and format commands cover `src`, `tools`, `e2e`, root `*.mjs` files and the Oxlint config. You can skip ESLint, Biome and Prettier. Super-Linter is optional. Use `npm run security -- --deps-only` only when the same stage already has Super-Linter results for the same Gitleaks version and scope.

## Make a change

Start with the test closest to your change, then run the full suite. The [npm scripts](package.json) define the order. [desk.mjs](tools/desk.mjs) manages the services and compares the contract.

- Run `npm test` for filtering and API response validation. With the same database and API already running, use `npm run verify`. Restart the API after Rust changes.
- To run the missing-amounts regression test, keep the database and API running. Run `npm run build`, then `npm run e2e -- -g 過期`. The last argument matches the Traditional Chinese test title.
- For an intentional contract change, run `npm run contract:write` against the running database. Review [OpenAPI](openapi.json), [TypeScript types](schema.d.ts), the [response validator](src/api.ts) and [tests](src/customer.test.mjs) together.
- Before delivery, run the separate security checks below. On Windows x64, skip the installer if Gitleaks and cargo-audit are on your PATH.

```powershell
pwsh -File tools/install-security.ps1
npm run security
```

Gitleaks scans the working directory. npm sends package names and versions to `registry.npmjs.org` and cargo-audit updates the RustSec advisory database. Exit codes are `0` for a pass, `1` for findings and `2` for an incomplete scan. See sections 09–10 of the guide for coverage and Super-Linter integration.

## License

Harbor is released under the [MIT License](LICENSE).

The shadcn Input component retains its [MIT notice](shadcn-license.md).
