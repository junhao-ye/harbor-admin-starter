import { useState } from "react";
import { Input } from "./input";
import { filterCustomers, parseStatus } from "./filters";
import type { Customer } from "./api";

export function Screen({ rows }: { rows: Array<Customer> }) {
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState(() =>
    parseStatus(new URLSearchParams(window.location.search).get("status")),
  );
  const { visible, total } = filterCustomers(rows, query, status);

  function changeStatus(value: string) {
    const next = parseStatus(value);
    const url = new URL(window.location.href);
    if (next === "") {
      url.searchParams.delete("status");
    } else {
      url.searchParams.set("status", next);
    }
    window.history.replaceState(window.history.state, "", url);
    setStatus(next);
  }

  return (
    <main className="mx-auto max-w-5xl px-5 py-9 md:py-16">
      <p className="flex items-center gap-3 font-semibold tracking-wide">
        <span className="rounded-lg bg-teal-900 px-2 py-1 text-white">H.</span>Harbor &nbsp; /
        &nbsp; 客戶管理
      </p>
      <div className="mt-12 mb-6 flex flex-wrap items-center justify-between gap-5">
        <h1 className="text-3xl font-semibold tracking-tight">客戶名冊</h1>
        <div className="flex min-w-0 items-center gap-3">
          <Input
            type="search"
            aria-label="搜尋客戶"
            placeholder="搜尋客戶名稱"
            className="h-10 max-w-64 bg-white"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
          />
          <select
            aria-label="客戶狀態"
            className="h-10 rounded-md border border-input bg-white px-3 shadow-xs focus-visible:outline-ring md:text-sm"
            value={status}
            onChange={(event) => changeStatus(event.target.value)}
          >
            <option value="">全部</option>
            <option value="active">啟用</option>
            <option value="inactive">停用</option>
          </select>
        </div>
      </div>
      <section className="overflow-x-auto rounded-xl border border-stone-200 bg-white shadow-xs">
        <table className="w-full text-left text-sm">
          <thead className="bg-stone-100 text-stone-600">
            <tr>
              <th>客戶名稱</th>
              <th>狀態</th>
              <th className="text-right">訂單合計（元）</th>
            </tr>
          </thead>
          <tbody>
            {visible.map((row) => (
              <tr key={row.id} className="border-t border-stone-100">
                <td className="font-medium">{row.name}</td>
                <td>
                  <span className={row.active ? "text-teal-800" : "text-stone-500"}>
                    {row.active ? "啟用" : "停用"}
                  </span>
                </td>
                <td className="text-right tabular-nums">{row.total}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {visible.length === 0 && <p className="p-10 text-center">找不到客戶</p>}
      </section>
      <p role="status" className="mt-4 text-right text-sm tabular-nums">
        共 {visible.length} 筆，合計 {total} 元
      </p>
    </main>
  );
}
