# Harbor · Admin starter

[繁體中文](README.md) · [简体中文](README.zh-CN.md) · **English**

**Harbor is an admin starter for developers and AI agents. After a change, the next person can replay the same cases and check what users see.**

Try the read-only customer directory. Search by name, share a status filter in the URL, and see order totals update with the visible rows. The example connects Vite, React and Tailwind CSS to a Rust API built with Axum, SQLx and PostgreSQL.

**Local demo only.** Use the sample data. There is no sign-in, per-user authorization or persistent storage. Keep the services on your machine.

[Origins](#origins) · [Design choices](#design-choices) · [Executable constraints](#executable-constraints) · [Lint and formatting](#lint-and-formatting) · [Quick start](#verify-a-fresh-checkout) · [Development guide](docs/guide.md)

Diagrams　[Three engineering layers](#three-engineering-layers) · [Product discovery](#product-discovery) · [System architecture](#system-architecture) · [Development workflow](#development-workflow) · [Automated verification](#automated-verification)

## Origins

We renamed `total` to `order_total` in a prototype API. Type checking and the build passed, but all six amounts disappeared from the directory. The frontend still checked its code against old declarations. Those checks never saw the response that reached the browser.

One directory is enough to trace an order from the database to the screen. Replace it with your first feature and keep the contract generation, test commands and security checks.

### Three engineering layers

People set the goal, decide which risks are acceptable and approve delivery. The three layers connect that decision to an implementation and evidence a reviewer can check.

```mermaid
flowchart TD
    accTitle: Three engineering layers
    accDescr: People set the goal. An agent translates it into cases, implements the change in Harbor and runs the checks. Failures trigger investigation. People review the results.
    Goal["People set the goal and scope"] --> Work["1 · Agent instructions<br/>Clarify rules and acceptance cases"]
    Work --> App["2 · Harbor architecture<br/>Implement data, contract and UI"]
    App --> Check["3 · Executable constraints<br/>Types, lint, tests and scans"]
    Check -->|Fail| Trace["Identify the cause and affected rule"]
    Trace --> Work
    Check -->|Pass| Review["People review evidence and risk<br/>and decide whether to ship"]
    class Goal,Review primary
    class Work,App,Check artifact
    class Trace caution
    classDef primary fill:#115e59,stroke:#2dd4bf,color:#fff
    classDef artifact fill:#1e3a5f,stroke:#60a5fa,color:#fff
    classDef caution fill:#883914,stroke:#fb923c,color:#fff
```

| What can go wrong | How Harbor addresses it |
| --- | --- |
| The requested filter returns the wrong customers. | Ask the product owner which rule applies to a [zero-value order](#product-discovery) before coding. |
| Every project repeats setup and adds services too early. | Reuse [one working data path](#system-architecture). Extract shared code when a second feature needs it. |
| An API change breaks the UI and the next maintainer repeats the mistake. | Keep the input that exposed the bug as a [regression case](#executable-constraints) in the regular checks. |
| “Done” leaves the revision and permissions tested unclear. | Record [verification and scans](#automated-verification) separately. Include the denied write test for the read-only role and any gaps. |

An `AGENTS.md` file can guide an agent’s work. Harbor runs without global agent skills.

## Product discovery

“Show customers with orders” sounds like a filter. Ask the operator what they needed the list for last time. A customer with a zero-value order may need an order notice but would fall outside a list of customers with positive spending.

For an MVP or an ambiguous rule, start with a recent incident, the current process and any recorded decisions. The optional `product-requirements-discovery` skill can guide an interview. The table below also works on its own. For a wording fix, check the diff directly.

```mermaid
flowchart TD
    accTitle: Product discovery
    accDescr: Identify the user, goal, workflow and scope. Resolve conflicting rules with a concrete example before writing acceptance cases.
    Goal["Who needs what result<br/>and when?"] --> Scope["Walk the current process<br/>Set the MVP scope"]
    Scope --> Rule{"Rule agreed?"}
    Rule -->|No| Pending["F-02 · Open question<br/>Does a free order count?"]
    Pending -->|Decision recorded| Scope
    Rule -->|Yes| Ready["Record rule and source<br/>e.g. F-01 visible total"]
    Ready --> Cases["Link evidence to cases<br/>Success, limits, rejection"]
    class Goal,Cases primary
    class Ready artifact
    class Pending caution
    classDef primary fill:#115e59,stroke:#2dd4bf,color:#fff
    classDef artifact fill:#1e3a5f,stroke:#60a5fa,color:#fff
    classDef caution fill:#883914,stroke:#fb923c,color:#fff
```

| Feature and evidence | Observable outcome | Next step |
| --- | --- | --- |
| F-01 Shipped · [sample data](api/seed.sql) | Only rows matching both status and name count toward the total. | Check the intersection in [Node](src/filters.test.mjs) and the [name, status and amount on each row](#try-the-directory) in [Edge](e2e/customers.spec.mjs). |
| F-02 Open proposal · [query](api/src/main.rs) | No orders and one zero-value order both produce `total` of 0. | Ask the product owner who qualifies before deciding whether to add a field. This filter is not available yet. |

## Design choices

We compared Next.js App Router and Vite + React with the same API, data and user tasks. The faster framework for the agent task changed between rounds, so the experiment gave us no clear winner on development speed. This directory can load data in the browser. Vite lets us ship static frontend files and run just the Axum backend. Revisit server rendering if the initial HTML must contain data.

### System architecture

Vite proxies the browser’s `GET /api/customers` request to Axum. Solid arrows trace the data back to the screen. Dotted arrows show type generation. The thick arrow points to the browser check.

```mermaid
flowchart TD
    accTitle: System architecture
    accDescr: Axum reads PostgreSQL via SQLx. React shows validated rows or an error. Rust also supplies TypeScript types through OpenAPI. Edge checks F-01 on screen.
    DB[("PostgreSQL<br/>customers + orders")] -->|SQLx · read only| API["Axum · Rust Customer"]
    API -->|JSON| Guard{"src/api.ts<br/>Valid fields and totals<br/>with distinct IDs?"}
    Guard -->|No| Error["Show error, hide table"]
    Guard -->|Yes| View["React · filter and sum"]
    API -.->|utoipa| Spec["openapi.json"]
    Spec -.->|openapi-typescript| Types["schema.d.ts"]
    Types -.->|Customer| View
    View ==>|F-01 · UI check| Proof["Playwright · Edge<br/>Atlas Studio · 100<br/>Atlas Trading · 65"]
    class API,View primary
    class Spec,Types,Proof artifact
    class Error caution
    classDef primary fill:#115e59,stroke:#2dd4bf,color:#fff
    classDef artifact fill:#1e3a5f,stroke:#60a5fa,color:#fff
    classDef caution fill:#883914,stroke:#fb923c,color:#fff
```

| Follow an order | What happens and why |
| --- | --- |
| 1. PostgreSQL computes totals | The [SQLx query](api/src/main.rs) uses `LEFT JOIN` to keep customers without orders and `COALESCE` to return zero. SQLx checks the query at compile time. A test checks that customer 6 still appears. |
| 2. Axum returns rows | `GET /api/customers` returns Rust `Customer` values. utoipa generates [OpenAPI](openapi.json) and openapi-typescript generates [TypeScript declarations](schema.d.ts) from that contract. |
| 3. The browser receives JSON | The [API client](src/api.ts) uses openapi-fetch, checks fields and unique IDs, and verifies that each amount and the sum are nonnegative safe integers. |
| 4. React renders the directory | The [filter function](src/filters.ts) combines status and name search, then sums the visible rows. The [screen](src/screen.tsx) uses Tailwind CSS and a shadcn Input. Only the status filter goes into the URL. |

The browser needs the entire directory for this calculation. Before adding pagination, decide whether the total covers the current page or all matching rows. Adding a SQL `LIMIT` alone would change what the total means.

## Executable constraints

Harbor draws on Lauren Tan ([@poteto](https://github.com/poteto)) and the [pstack](https://github.com/cursor/plugins/blob/main/harness/pstack/claude-code/skills/poteto-mode/SKILL.md) practice of encoding lessons in the structure of the project. **If this bug came back tomorrow, which check would fail?** First show that the check fails for the original reason. After the fix, verify that it rejects the bad input and still accepts valid data.

How do you choose a check? Use types for field relationships and lint for recurring patterns the tool can recognize in source code. Validate external data on arrival. Add a browser test when the failure only shows up through user interaction.

Three checks address the missing amounts at different points.

1. **Are the committed files current?** `npm run contract:check` regenerates the spec and types from Rust in memory. It reports differences and leaves both files untouched for review.
2. **Can the client handle the actual response?** [Response tests](src/customer.test.mjs) remove required fields one at a time, substitute wrong types and exercise zero and out-of-range amounts.
3. **What does the user see?** A [Playwright regression test](e2e/customers.spec.mjs) returns only `order_total` for the amount. It checks that the UI displays the error “暫時無法載入客戶” and hides the table.

The same principle applies to [read-only access](api/src/security.rs). The API checks the database role at startup. A test issues an `UPDATE` that matches no rows and verifies that PostgreSQL rejects it. Sharing the app with other users still requires authentication and data access controls.

### Development workflow

A change to the F-01 [filter function](src/filters.ts) alone should leave the API contract intact. See [section 05 of the guide (Traditional Chinese)](docs/guide.md#discovery) for acceptance cases. Keep directory rules local. If the same failure can affect other projects, check for gaps in existing tools before sharing a proven check in the starter.

```mermaid
flowchart TD
    accTitle: Development workflow
    accDescr: Agree on feature cases or reproduce the bug. Keep a check that detects the failure in the regular suite. Replay the case, run verification and scan before review.
    Feature["Feature<br/>Link cases to F-01"] --> Rule["Encode the rule<br/>Types, constraints or tests"]
    Bug["Bug fix<br/>Keep a failing example"] --> Rule
    Rule --> Keep["Reuse or add a check<br/>Keep it in the suite"]
    Keep --> Edit["Edit affected code<br/>Inspect contract changes"]
    Edit --> Test{"Cases pass?"}
    Test -->|No| Edit
    Test -->|Yes| Check["Replay the scenario<br/>Verify and scan"]
    Check -->|Pass| Review["Review diff and results"]
    class Rule,Review primary
    class Bug,Feature,Keep artifact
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

Both entry points run the same checks and stop at the first failure. Only `verify:all` cleans up the services it starts, even on test failure. Run `npm run security` separately before shipping code.

```mermaid
flowchart TD
    accTitle: Automated verification
    accDescr: Temporary and existing services use the same Rust, contract, frontend, build and browser checks. Review both sets of results against the final revision and rerun affected checks if needed.
    Cold["npm run verify:all<br/>Hash inputs and check ports<br/>Start temporary DB and API"]
    Cold -->|Ready| Verify["npm run verify"]
    Live["DB and API running"] --> Verify
    Verify --> Rust["api:test<br/>rustfmt → Clippy<br/>→ cargo test"]
    Rust --> Contract["contract:check<br/>OpenAPI + TypeScript"]
    Contract --> Lint["lint → fmt → npm test<br/>Oxlint → Oxfmt → Node"]
    Lint --> Browser["build → e2e<br/>tsc → Vite → Playwright"]
    Scan["npm run security"] --> Secrets["Gitleaks"]
    Secrets --> Deps["npm audit → cargo-audit"]
    Browser -->|Fresh run passed| Scope["verify:all cleans up<br/>and compares input hashes"]
    Scope -->|Match| Evidence{"Current results?"}
    Browser -->|Live run passed| Evidence
    Scope -->|Mismatch| Stop["Fail and rerun"]
    Deps -->|Scans pass| Evidence
    Evidence -->|No| Again["Rerun affected checks"]
    Again --> Evidence
    Evidence -->|Yes| Done["Attach results for review"]
    class Verify,Scan primary
    class Done artifact
    class Again,Stop caution
    classDef caution fill:#883914,stroke:#fb923c,color:#fff
    classDef primary fill:#115e59,stroke:#2dd4bf,color:#fff
    classDef artifact fill:#1e3a5f,stroke:#60a5fa,color:#fff
```

Prefer `npm run verify:all` after changing Rust, SQL or the contract and before shipping code. It fails if the [input digest](tools/checks.mjs) changes during verification. Run `node tools/desk.mjs confirm <digest>` with the recorded value to recheck later. The digest excludes docs, environment, build output and separate scans. Record the revision, scope and gaps at handoff.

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

Harbor uses two linters. **Oxlint** checks JavaScript and TypeScript. **Clippy** checks Rust. `npm ci` installs the frontend tools from the lockfile. If you use rustup in WSL, run `rustup component add clippy rustfmt` there to install missing components.

| Purpose | Tool and configuration | Command |
| --- | --- | --- |
| JS and TS lint | [Oxlint](oxlint.config.ts) extends `@cloudflare/oxlint-config` and enables the two rules below as errors | `npm run lint` |
| Frontend formatting | [Oxfmt](.oxfmtrc.json) checks formatting and keeps import order | `npm run fmt` |
| Rust formatting and lint | rustfmt checks formatting, Clippy treats warnings as errors across all targets, then Cargo runs tests | `npm run api:test` with the sample database running |
| Types and contract | `tsc --noEmit` checks the frontend. SQLx checks queries during Rust compilation. The contract check compares generated files. | `npm run check` and `npm run contract:check`. The latter needs the database. |

The two extra rules keep type information that the code already has.

- `quality/no-known-value-widening` flags `const sample: unknown = { total: 100 }`. Let TypeScript infer the known value and reserve `unknown` for external input that needs validation.
- `quality/no-object-parameters` flags a parameter such as `row: object`. Inside the directory, use `row: Customer` so the compiler can check field access.

The lint and format commands cover `src`, `tools`, `e2e`, root `*.mjs` files and the Oxlint config. You can skip ESLint, Biome and Prettier. Super-Linter is optional. Use `npm.cmd run security -- --deps-only` only when the same stage already has Super-Linter results for the same Gitleaks version and scope.

## Make a change

Start with the test closest to your change, then run the full suite. The [npm scripts](package.json) define the order. [desk.mjs](tools/desk.mjs) manages the services and compares the contract.

- Run `npm test` for filtering and API response validation. With the same database and API already running, use `npm run verify`. Restart the API after Rust changes.
- In PowerShell, list the two cases with `npm.cmd run e2e -- --list -g F-01`. With the database and API running, run `npm run build` followed by `npm.cmd run e2e -- -g F-01`. F-01a/b check the name and amount together. F-01c covers a stale response.
- For an intentional contract change, run `npm run contract:write` against the running database. Review [OpenAPI](openapi.json), [TypeScript types](schema.d.ts), the [response validator](src/api.ts) and [tests](src/customer.test.mjs) together.
- Run the separate security checks below before shipping code. On Windows x64, skip the installer if Gitleaks and cargo-audit are on your PATH.

```powershell
pwsh -File tools/install-security.ps1
npm run security
```

Gitleaks scans the working directory. npm sends package names and versions to `registry.npmjs.org` and cargo-audit updates the RustSec advisory database. Exit codes are `0` for a pass, `1` for findings and `2` for an incomplete scan. See sections 09–10 of the guide for coverage and Super-Linter integration.

## License

Harbor is released under the [MIT License](LICENSE).

The shadcn Input component retains its [MIT notice](shadcn-license.md).
