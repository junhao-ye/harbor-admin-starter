import assert from "node:assert/strict";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { auditResult, inputDigest } from "./checks.mjs";

await test("驗收摘要反映內容、選檔與移除，不受日誌影響", (t) => {
  const root = mkdtempSync(join(tmpdir(), "harbor-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const file = join(root, "schema.d.ts");
  const initial = inputDigest(root);
  writeFileSync(file, "v1");
  const first = inputDigest(root);
  assert.notEqual(first, initial);
  writeFileSync(join(root, "run.log"), "output");
  assert.equal(inputDigest(root), first);
  writeFileSync(file, "v2");
  assert.notEqual(inputDigest(root), first);
  rmSync(file);
  assert.equal(inputDigest(root), initial);
});

function npmStatus(status, total, vulnerabilities) {
  const stdout = JSON.stringify({ metadata: { vulnerabilities: { total } }, vulnerabilities });
  return auditResult("npm audit", { status, stdout }).code;
}

await test("掃描無法完成、發現問題與通過使用不同退出碼", () => {
  assert.equal(npmStatus(0, 0, {}), 0);
  assert.equal(npmStatus(1, 1, { sample: {} }), 1);
  assert.equal(npmStatus(0, 1, { sample: {} }), 1);
  assert.equal(npmStatus(1, 0, {}), 2);
  assert.equal(npmStatus(1, 1, undefined), 2);
  assert.equal(auditResult("npm audit", { status: 0, stdout: "invalid" }).code, 2);
  assert.equal(auditResult("cargo-audit", { error: new Error("ENOENT") }).code, 2);
  const stdout = JSON.stringify({
    vulnerabilities: { count: 1, list: [{ advisory: { id: "sample" } }] },
  });
  assert.equal(auditResult("cargo-audit", { status: 1, stdout }).code, 1);
});
