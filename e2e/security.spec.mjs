import { test, expect } from "@playwright/test";

test("預覽頁與 API 的安全標頭", async ({ request }) => {
  for (const path of ["/", "/api/customers"]) {
    const response = await request.get(path);
    expect(response.status()).toBe(200);
    const headers = response.headers();
    expect(headers["x-content-type-options"]).toBe("nosniff");
    expect(headers["referrer-policy"]).toBe("no-referrer");
    expect(headers["content-security-policy"]).toContain("frame-ancestors 'none'");
    if (path.startsWith("/api")) {
      expect(headers["cache-control"]).toBe("no-store");
    }
  }
});
