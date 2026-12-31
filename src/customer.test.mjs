import assert from "node:assert/strict";
import { test } from "node:test";
import spec from "../openapi.json" with { type: "json" };
import { customers } from "./api.ts";
import { filterCustomers } from "./filters.ts";

test("客戶回應符合 OpenAPI 必填欄位、型別與數值邊界", async (t) => {
  const { required, properties } = spec.components.schemas.Customer;
  const valid = { id: 1, name: "Atlas", active: true, total: 0 };
  let payload = [];
  t.mock.method(globalThis, "fetch", () => Promise.resolve(Response.json(payload)));
  function read(row) {
    payload = [row];
    return customers("http://localhost");
  }
  assert.deepEqual(Object.keys(valid).sort(), required.toSorted());
  for (const key of required) {
    const value = valid[key];
    assert.equal(properties[key].type, Number.isInteger(value) ? "integer" : typeof value, key);
    await assert.rejects(read({ ...valid, [key]: undefined }), /Invalid customer response/, key);
    await assert.rejects(
      read({ ...valid, [key]: typeof value === "string" ? 42 : "false" }),
      /Invalid customer response/,
      key,
    );
  }
  assert.equal(properties.id.format, "int32");
  assert.equal(properties.total.format, "int64");
  assert.equal(properties.total.minimum, 0);
  assert.equal(properties.total.maximum, Number.MAX_SAFE_INTEGER);
  for (const id of [-2_147_483_648, 2_147_483_647]) {
    const row = { ...valid, id, total: Number.MAX_SAFE_INTEGER };
    assert.deepEqual(await read(row), [row]);
  }
  for (const id of [-2_147_483_649, 2_147_483_648, 1.5]) {
    await assert.rejects(read({ ...valid, id }), /Invalid customer response/, String(id));
  }
  for (const total of [-1, 0.5, Number.MAX_SAFE_INTEGER + 1]) {
    await assert.rejects(read({ ...valid, total }), /Invalid customer response/, String(total));
  }
});

test("同名客戶可以並存，但重複 ID 不可重複計入名冊", async (t) => {
  const first = { id: 1, name: "Atlas", active: true, total: 100 };
  let rows = [first, { ...first, id: 2 }];
  t.mock.method(globalThis, "fetch", () => Promise.resolve(Response.json(rows)));
  assert.deepEqual(await customers("http://localhost"), rows);
  for (const total of [100, 65]) {
    rows = [first, { ...first, total }];
    await assert.rejects(customers("http://localhost"), /Invalid customer response/);
  }
});

test("各狀態互斥且完整，追加搜尋只縮小集合，合計等於可見列", () => {
  const rows = ["Atlas", "atlas II", "Birch", "Moss"].map((name, i) => ({
    id: i,
    name,
    active: false,
    total: i * i,
  }));
  for (let mask = 0; mask < 16; mask++) {
    const sample = rows.map((row) => ({ ...row, active: Boolean(mask & (1 << row.id)) }));
    for (const [query, expected] of [
      ["", [0, 1, 2, 3]],
      [" AT ", [0, 1]],
      ["atlas", [0, 1]],
      ["moss", [3]],
      ["zz", []],
    ]) {
      const all = filterCustomers(sample, query, "");
      assert.deepEqual(
        all.visible.map((row) => row.id),
        expected,
      );
      const active = filterCustomers(sample, query, "active");
      const inactive = filterCustomers(sample, query, "inactive");
      assert.deepEqual(
        active.visible,
        all.visible.filter((row) => row.active),
      );
      assert.deepEqual(
        inactive.visible,
        all.visible.filter((row) => !row.active),
      );
      assert.equal(active.total + inactive.total, all.total);
      for (const result of [all, active, inactive]) {
        assert.equal(
          result.total,
          result.visible.reduce((sum, row) => sum + row.total, 0),
        );
      }
      const narrowed = filterCustomers(sample, query.trim() + "l", "");
      assert.ok(narrowed.visible.every((row) => all.visible.includes(row)));
    }
  }
  assert.deepEqual(filterCustomers([], "", ""), { visible: [], total: 0 });
});
