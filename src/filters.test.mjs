import assert from "node:assert/strict";
import { test } from "node:test";
import { filterCustomers, parseStatus } from "./filters.ts";

test("客戶狀態與名稱搜尋取交集，只加總可見訂單", () => {
  const active = { id: 1, name: "Alice", active: true, total: 120 };
  const inactive = { id: 2, name: "ALAN", active: false, total: 80 };
  const rows = [active, inactive, { id: 3, name: "Bo", active: true, total: 90 }];
  for (const status of [null, "", "other"]) {
    assert.deepEqual(filterCustomers(rows, "", parseStatus(status)), { visible: rows, total: 290 });
  }
  assert.deepEqual(filterCustomers(rows, " AL ", parseStatus("active")), {
    visible: [active],
    total: 120,
  });
  assert.deepEqual(filterCustomers(rows, "al", parseStatus("inactive")), {
    visible: [inactive],
    total: 80,
  });
  assert.deepEqual(filterCustomers(rows, "bo", "inactive"), { visible: [], total: 0 });
});
