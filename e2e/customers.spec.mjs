import { test, expect } from "@playwright/test";

test("F-01c 過期 API 不可顯示空白金額", async ({ page }) => {
  await page.route("**/api/customers", (route) =>
    route.fulfill({
      json: [{ id: 1, name: "Atlas Studio", active: true, order_total: 100 }],
    }),
  );
  await page.goto("/");
  await expect(page.getByRole("alert")).toHaveText("暫時無法載入客戶");
  await expect(page.getByRole("table")).toHaveCount(0);
});

test("F-01a F-01b 名冊、分享網址與搜尋交集", async ({ page }) => {
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => {
    if (m.type() === "error") {
      errors.push(m.location().url + " " + m.text());
    }
  });
  const status = page.getByRole("combobox", { name: "客戶狀態" });
  const search = page.getByRole("searchbox", { name: "搜尋客戶" });
  const rows = page.locator("tbody tr");
  async function check(n, total, label, token) {
    await expect(rows).toHaveCount(n);
    await expect(status.locator("option:checked")).toHaveText(label);
    await expect(page.getByRole("status")).toHaveText(`共 ${n} 筆，合計 ${total} 元`);
    const values = await page.locator("tbody td:last-child").allTextContents();
    expect(values.every((v) => /^\d+$/.test(v))).toBe(true);
    expect(values.reduce((sum, v) => sum + Number(v), 0)).toBe(total);
    if (label !== "全部" && n > 0) {
      await expect(page.locator("tbody td:nth-child(2)")).toHaveText(Array(n).fill(label));
    }
    if (token) {
      expect(new URL(page.url()).searchParams.get("status")).toBe(token);
    }
  }
  await page.goto("/");
  await check(6, 2965, "全部");
  await expect(rows.filter({ hasText: "Moss Lab" }).locator("td")).toHaveText([
    "Moss Lab",
    "停用",
    "0",
  ]);
  await expect(rows.first().locator("td").last()).toHaveText("100");
  await expect(rows.last().locator("td").last()).toHaveText("0");
  await page.goto("/?tag=7&status=active");
  await check(3, 2800, "啟用", "active");
  await page.reload();
  await check(3, 2800, "啟用", "active");
  await search.fill(" atlas ");
  await check(1, 100, "啟用", "active");
  await expect(rows.locator("td")).toHaveText(["Atlas Studio", "啟用", "100"]);
  await status.selectOption({ label: "停用" });
  await check(1, 65, "停用", "inactive");
  await expect(rows.locator("td")).toHaveText(["Atlas Trading", "停用", "65"]);
  expect(new URL(page.url()).searchParams.get("status")).toBe("inactive");
  expect(page.url()).not.toMatch(/atlas/i);
  expect(new URL(page.url()).searchParams.get("tag")).toBe("7");
  await search.fill("zzz");
  await check(0, 0, "停用", "inactive");
  await expect(page.getByText("找不到客戶")).toBeVisible();
  await page.reload();
  await expect(search).toHaveValue("");
  await check(3, 165, "停用", "inactive");
  await search.fill("zzz");
  await search.fill("");
  await check(3, 165, "停用", "inactive");
  await status.selectOption({ label: "全部" });
  await check(6, 2965, "全部");
  expect(new URL(page.url()).searchParams.has("status")).toBe(false);
  expect(new URL(page.url()).searchParams.get("tag")).toBe("7");
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/?status=nothing");
  await check(6, 2965, "全部");
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(
    true,
  );
  expect(errors).toEqual([]);
});

test("空名冊與網路中斷顯示不同結果", async ({ page }) => {
  await page.route("**/api/customers", (route) => route.fulfill({ json: [] }), { times: 1 });
  await page.goto("/");
  await expect(page.getByText("找不到客戶")).toBeVisible();
  await expect(page.getByRole("status")).toHaveText("共 0 筆，合計 0 元");
  await page.route("**/api/customers", (route) => route.abort());
  await page.reload();
  await expect(page.getByRole("alert")).toHaveText("暫時無法載入客戶");
  await expect(page.getByRole("table")).toHaveCount(0);
});

test("異常金額和服務錯誤不呈現為正常名冊", async ({ page }) => {
  const customer = { id: 1, name: "Atlas Studio", active: true, total: 1 };
  for (const reply of [
    { json: [customer, customer] },
    { json: [{ ...customer, total: -1 }] },
    { json: [{ ...customer, total: "100" }] },
    { json: [customer, { ...customer, id: 2, total: Number.MAX_SAFE_INTEGER }] },
    { status: 503, body: "" },
  ]) {
    await page.route("**/api/customers", (route) => route.fulfill(reply), { times: 1 });
    await page.goto("/");
    await expect(page.getByRole("alert")).toBeVisible();
    await expect(page.getByRole("table")).toHaveCount(0);
  }
});
