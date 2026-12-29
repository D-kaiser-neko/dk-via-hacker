#!/usr/bin/env node
/* M1 无头浏览器验收（手册 §17）：
 * 任意站加规则 A→B 最终渲染变 B（原子替换）；晚注入追平；失败保留原图；
 * 菜单独立不受宿主 CSS 影响；注入/启用/停用右下弹通知；
 * 无宿主 dvh.html 全列表+视觉、宿主模块置灰；resident 早期抢加载；lazy UI 仅调用加载。
 * 用法：node scripts/acceptance.mjs [chromium路径]
 */
import { readFileSync } from "node:fs";
import { join, dirname, extname } from "node:path";
import { fileURLToPath } from "node:url";
import http from "node:http";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const PORT = 8123;
const BASE = `http://127.0.0.1:${PORT}/`;
const CHROME = process.argv[2] || "/opt/playwright-browsers/chromium-1187/chrome-linux/chrome";
const { chromium } = require("/usr/local/lib/node_modules/playwright");

let pass = 0, fail = 0;
function ok(cond, name) {
  if (cond) { pass++; console.log("  ✔ " + name); }
  else { fail++; console.error("  ✘ " + name); }
}
const MIME = {
  ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8", ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml", ".css": "text/css", ".png": "image/png"
};
const server = http.createServer((req, res) => {
  const p = decodeURIComponent(req.url.split("?")[0]);
  const file = join(ROOT, p === "/" ? "dvh.html" : p);
  if (!file.startsWith(ROOT)) { res.writeHead(403); return res.end(); }
  try {
    const data = readFileSync(file);
    res.writeHead(200, { "Content-Type": MIME[extname(file)] || "application/octet-stream", "Access-Control-Allow-Origin": "*" });
    res.end(data);
  } catch { res.writeHead(404); res.end("not found"); }
});
await new Promise((r) => server.listen(PORT, "127.0.0.1", r));

const bootstrap = readFileSync(join(ROOT, "bootstrap.user.js"), "utf8");
const browser = await chromium.launch({ headless: true, executablePath: CHROME, args: ["--no-sandbox", "--disable-dev-shm-usage"] });

async function waitFor(page, fn, timeout = 15000, step = 120) {
  const t0 = Date.now();
  while (Date.now() - t0 < timeout) {
    if (await page.evaluate(fn)) return true;
    await new Promise((r) => setTimeout(r, step));
  }
  return false;
}
function viewFrame(page) {
  return page.frames().find((f) => f.url() === "about:srcdoc");
}

try {
  /* ---------- 场景1：hot 默认（autoInject）+ 反应式换图 ---------- */
  console.log("== 场景1 hot 反应式换图 ==");
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  await ctx.addInitScript((base) => {
    localStorage.setItem("dvh:cfg:kernel", JSON.stringify({ base }));
  }, BASE);
  await ctx.addInitScript(bootstrap);
  const page = await ctx.newPage();
  page.on("pageerror", (e) => console.error("  [pageerror]", String(e).slice(0, 200)));
  await page.goto(BASE + "tests/smoke.html");

  ok(await waitFor(page, () => window.dvh && dvh.registry.defs.has("intercept") && !!dvh.intercept), "内核启动 + intercept autoInject 热注入");
  ok(await page.evaluate(() => !!document.getElementById("DVH_LAUNCHER")), "左下启动钮存在");
  ok(await page.evaluate(() => dvh.env.storeMode === "local" && dvh.env.gmMode === "none"), "GM 缺席→localStorage 降级");

  const ruleText = `${BASE}tests/a.svg to ${BASE}tests/b.svg\n${BASE}tests/c.svg to ${BASE}tests/missing.svg`;
  await page.evaluate((t) => dvh.intercept.setRules(t), ruleText);

  ok(await waitFor(page, () => document.getElementById("target").src.endsWith("b.svg")), "规则 A→B：img 最终渲染变 B");
  ok(await page.evaluate(() => {
    const im = document.getElementById("target");
    return im.complete && im.naturalWidth > 0;
  }), "原子替换：新图已加载（无空白中间态）");
  ok(await waitFor(page, () => getComputedStyle(document.getElementById("bg")).backgroundImage.includes("b.svg")), "行内 background-image 改写");

  await page.evaluate((base) => {
    const im = document.createElement("img");
    im.id = "lateimg"; im.src = base + "tests/a.svg";
    document.getElementById("late").appendChild(im);
  }, BASE);
  ok(await waitFor(page, () => {
    const im = document.getElementById("lateimg");
    return im && im.src.endsWith("b.svg");
  }), "晚注入节点：MO 追平换图");

  await new Promise((r) => setTimeout(r, 2200));
  ok(await page.evaluate(() => document.getElementById("fail").src.endsWith("c.svg")), "失败保留原图（404 目标不回写）");
  ok(await page.evaluate(() => dvh.intercept.state.bad.size > 0), "坏规则已标记");
  ok(await page.evaluate(() => {
    const c = document.getElementById("DVH_NOTIFY");
    return c && c.children.length > 0;
  }), "右下通知容器有卡片");
  ok(await page.evaluate(() => dvh.intercept.map.size > 0 && dvh.store.get("map:intercept", []).length > 0), "原→新映射经 bus/store 暴露");

  /* ---------- 场景2：独立菜单 ---------- */
  console.log("== 场景2 独立菜单（iframe 视图） ==");
  await page.click("#DVH_LAUNCHER");
  ok(await waitFor(page, () => !!document.getElementById("DVH_VIEW")), "启动钮打开 iframe 视图");
  await new Promise((r) => setTimeout(r, 800));
  const vf = viewFrame(page);
  ok(!!vf, "srcdoc 握手成功（未降级）");
  if (vf) {
    ok(await vf.evaluate(() => document.getElementById("dvh-root").classList.contains("open")), "ClickGUI 面板打开");
    ok(await vf.evaluate(() => document.body.textContent.includes("图片拦截替换")), "模块列表含 intercept");
    ok(await vf.evaluate(() => {
      const el = document.querySelector(".dvh-mod");
      return getComputedStyle(el).outlineStyle === "none" && !getComputedStyle(document.body).fontFamily.includes("Comic");
    }), "视图独立：宿主恶意 CSS 不泄漏");
    ok(await page.evaluate(() => document.getElementById("DVH_VIEW").style.pointerEvents === "auto"), "打开时接管指针");
    /* lazy UI：点击模块行才加载 intercept_ui */
    ok(await page.evaluate(() => !dvh.ui._pages.has("intercept")), "lazy：UI 页此前未加载");
    await vf.evaluate(() => {
      const rows = Array.from(document.querySelectorAll(".dvh-mod"));
      const row = rows.find((r) => r.textContent.includes("图片拦截替换"));
      row.click();
    });
    ok(await waitFor(page, () => dvh.ui._pages.has("intercept")), "点击模块页→lazy 加载 intercept_ui");
    await new Promise((r) => setTimeout(r, 400));
    ok(await vf.evaluate(() => !!document.querySelector(".dvh-ta")), "规则编辑 textarea 渲染");
    await vf.evaluate(() => document.querySelector(".dvh-x").click());
    ok(await page.evaluate(() => document.getElementById("DVH_VIEW").style.pointerEvents === "none"), "关闭后 pointer-events:none 不挡宿主");
  }

  /* ---------- 场景3：停用还原 / 启用再换 + 通知 ---------- */
  console.log("== 场景3 启用/停用 + 通知接线 ==");
  await page.evaluate(() => { window.__notes = []; const o = dvh.notify; dvh.notify = (t, op) => { window.__notes.push(t + "|" + (op && op.detail)); return o(t, op); }; });
  await page.evaluate(() => dvh.disable("intercept"));
  await new Promise((r) => setTimeout(r, 400));
  ok(await page.evaluate(() => document.getElementById("target").src.endsWith("a.svg")), "停用：best-effort restore 回原图");
  ok(await page.evaluate(() => window.__notes.some((n) => n.includes("已停用"))), "停用弹右下通知");
  await page.evaluate(() => dvh.enable("intercept"));
  ok(await waitFor(page, () => document.getElementById("target").src.endsWith("b.svg")), "启用：重新换图");
  ok(await page.evaluate(() => window.__notes.some((n) => n.includes("已启用")) && window.__notes.some((n) => n.includes("已注入"))), "启用/注入弹通知");

  /* ---------- 场景4：更新检查（本地线路） ---------- */
  console.log("== 场景4 更新机制 ==");
  await page.evaluate(() => dvh.checkUpdate(true));
  ok(await waitFor(page, () => window.__notes.some((n) => n.includes("更新检查"))), "检查完成通知");
  await ctx.close();

  /* ---------- 场景5：resident 早期抢加载 ---------- */
  console.log("== 场景5 resident opt-in ==");
  const ctx2 = await browser.newContext({ viewport: { width: 390, height: 844 } });
  await ctx2.addInitScript((base) => {
    localStorage.setItem("dvh:cfg:kernel", JSON.stringify({ base }));
    localStorage.setItem("dvh:rules:intercept", JSON.stringify(base + "tests/a.svg to " + base + "tests/b.svg"));
    localStorage.setItem("dvh:mode:intercept", JSON.stringify("resident"));
  }, BASE);
  await ctx2.addInitScript(bootstrap);
  const page2 = await ctx2.newPage();
  await page2.goto(BASE + "tests/smoke.html");
  ok(await waitFor(page2, () => window.dvh && dvh.intercept && dvh.intercept.state.active), "resident：doc-start 缓存优先注入");
  ok(await waitFor(page2, () => document.getElementById("target").src.endsWith("b.svg")), "resident：加载期即换图");
  ok(await page2.evaluate(() => window.__DVH_HOOKS__ && window.__DVH_HOOKS__.installed["intercept:setAttribute"] === true), "opt-in 钩子矩阵已装（幂等注册表）");
  ok(await page2.evaluate(() => {
    const im = document.createElement("img");
    im.src = "http://127.0.0.1:8123/tests/a.svg";
    return im.getAttribute("src").endsWith("b.svg");
  }), "setAttribute 钩子：赋值即改写（零原图流量路径）");
  await ctx2.close();

  /* ---------- 场景6：无宿主 dvh.html ---------- */
  console.log("== 场景6 无宿主主页 ==");
  const ctx3 = await browser.newContext({ viewport: { width: 390, height: 844 } });
  await ctx3.addInitScript((base) => {
    localStorage.setItem("dvh:cfg:kernel", JSON.stringify({ base }));
  }, BASE);
  await ctx3.addInitScript(bootstrap);
  const page3 = await ctx3.newPage();
  await page3.goto(BASE + "dvh.html");
  ok(await waitFor(page3, () => window.dvh && dvh.env.hostless), "识别无宿主模式");
  ok(await waitFor(page3, () => document.querySelectorAll("#list .mod").length > 0), "静态全列表渲染（内嵌索引）");
  ok(await page3.evaluate(() => !!document.querySelector("#list .mod.gray")), "宿主模块置灰");
  await page3.evaluate(() => document.querySelector("#list .mod.gray").click());
  ok(await waitFor(page3, () => {
    const c = document.getElementById("DVH_NOTIFY") || document.getElementById("toast");
    return c && c.textContent.includes("无宿主页面，功能不可用");
  }), "置灰模块点击提示不可用");
  ok(await waitFor(page3, () => !!document.getElementById("DVH_LAUNCHER")), "无宿主也有启动钮");
  await page3.evaluate(() => dvh.openPanel());
  await new Promise((r) => setTimeout(r, 900));
  const vf3 = viewFrame(page3);
  ok(!!vf3 && await vf3.evaluate(() => document.body.textContent.includes("图片拦截替换")), "无宿主完整面板+模块列表");
  ok(!!vf3 && await vf3.evaluate(() => !!document.querySelector(".dvh-mod.gray")), "面板内宿主模块置灰");
  const inj = await page3.evaluate(() => dvh.inject("intercept"));
  ok(inj === null, "无宿主注入被拒（返回 null）");
  await ctx3.close();

  /* ---------- 场景7：渲染器降级链 srcdoc→shadow→inline ---------- */
  console.log("== 场景7 视图降级链 ==");
  const ctx4 = await browser.newContext({ viewport: { width: 390, height: 844 } });
  await ctx4.addInitScript((base) => {
    localStorage.setItem("dvh:cfg:kernel", JSON.stringify({ base }));
  }, BASE);
  await ctx4.addInitScript(bootstrap);
  const page4 = await ctx4.newPage();
  await page4.goto(BASE + "tests/csp.html");
  await waitFor(page4, () => window.dvh && dvh.registry.defs.has("intercept"));
  await page4.evaluate(() => dvh.openPanel());
  ok(await waitFor(page4, () => dvh.ui._impl && dvh.ui._impl.tier === "shadow", 8000), "CSP 拦内联脚本→握手超时→shadow 档");
  ok(await page4.evaluate(() => {
    const h = document.getElementById("DVH_VIEW_SHADOW");
    return h && h.shadowRoot && h.shadowRoot.getElementById("dvh-root").classList.contains("open");
  }), "shadow 面板可用");
  await ctx4.close();

  const ctx5 = await browser.newContext({ viewport: { width: 390, height: 844 } });
  await ctx5.addInitScript((base) => {
    localStorage.setItem("dvh:cfg:kernel", JSON.stringify({ base }));
    Element.prototype.attachShadow = function () { throw new Error("shadow disabled"); };
  }, BASE);
  await ctx5.addInitScript(bootstrap);
  const page5 = await ctx5.newPage();
  await page5.goto(BASE + "tests/csp.html");
  await waitFor(page5, () => window.dvh && dvh.registry.defs.has("intercept"));
  await page5.evaluate(() => dvh.openPanel());
  ok(await waitFor(page5, () => dvh.ui._impl && dvh.ui._impl.tier === "inline", 8000), "shadow 不可用→inline 档");
  ok(await page5.evaluate(() => {
    const h = document.getElementById("DVH_VIEW_INLINE");
    return h && h.querySelector("#dvh-root").classList.contains("open");
  }), "inline 面板可用");
  await ctx5.close();
} catch (e) {
  fail++;
  console.error("验收异常:", e);
} finally {
  await browser.close();
  server.close();
}
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);