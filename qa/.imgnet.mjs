import { chromium } from "playwright-core";
const EXE = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const BASE = process.env.QA_BASE || "http://localhost:3200";
const browser = await chromium.launch({ executablePath: EXE });
const ctx = await browser.newContext({ viewport: { width: 1512, height: 982 } });
const page = await ctx.newPage();
const reqs = new Map();
page.on("request", (r) => { if (r.url().includes("/_next/image")) reqs.set(r.url(), { t: Date.now(), status: "pending" }); });
page.on("response", (r) => { const e = reqs.get(r.url()); if (e) { e.status = r.status(); e.ms = Date.now() - e.t; } });
page.on("requestfailed", (r) => { const e = reqs.get(r.url()); if (e) { e.status = "FAILED " + (r.failure()?.errorText ?? ""); e.ms = Date.now() - e.t; } });
await page.goto(BASE + (process.env.URL || "/no-such-page-at-all"), { waitUntil: "domcontentloaded", timeout: 60000 });
await page.waitForTimeout(18000);
for (const [u, e] of reqs) {
  console.log(`${String(e.status).padEnd(16)} ${String(e.ms ?? "-").padStart(6)}ms  ${decodeURIComponent(u.split("?")[1] || "").slice(0, 70)}`);
}
await browser.close();
