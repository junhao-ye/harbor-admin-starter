# Harbor · Admin starter

**English** · [简体中文](README.zh-CN.md) · [繁體中文](README.zh-TW.md)

Harbor is a small, read-only customer directory. Search by name, share a status filter in the URL, and see order totals update with the visible rows. The example connects Vite, React and Tailwind CSS to a Rust API built with Axum, SQLx and PostgreSQL.

**Local demo only.** Use the sample data. There is no sign-in, per-user authorization or persistent storage. Keep the services on your machine.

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

## Try the directory

In one terminal, run `npm run db:up` and then `npm run api`. Once the API starts, run `npm run dev` in a second terminal. Open the [directory](http://127.0.0.1:5173/).

| Action | Expected result |
| --- | --- |
| Open the directory | 6 customers, total 2,965 |
| Select 啟用 (active) and reload | 3 customers, total 2,800. The URL keeps `?status=active` |
| Search for `atlas` | Atlas Studio, total 100 |
| Switch to 停用 (inactive) | Atlas Trading, total 65 |

Stop both terminals with Ctrl+C, then run `npm run db:down`. The database is disposable. Keep `.env.harbor` out of Git.

## Make a change

- Run `npm test` for filtering and API response validation. With the same database and API already running, use `npm run verify`. Restart the API after Rust changes.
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
