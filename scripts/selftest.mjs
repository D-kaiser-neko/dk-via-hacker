#!/usr/bin/env node
/* 逻辑自测（无浏览器）：规则编译/三匹配/跳过 scheme、srcset 分词/选优/改写、css url 改写、钩子幂等。
 * 用法：node scripts/selftest.mjs
 */
import { readFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import vm from "node:vm";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
let pass = 0, fail = 0;
function ok(cond, name) {
  if (cond) { pass++; console.log("  ✔ " + name); }
  else { fail++; console.error("  ✘ " + name); }
}
function eq(a, b, name) { ok(JSON.stringify(a) === JSON.stringify(b), name + (JSON.stringify(a) === JSON.stringify(b) ? "" : ` (got ${JSON.stringify(a)}, want ${JSON.stringify(b)})`)); }

function makeSandbox() {
  const impls = {};
  const sandbox = {
    console, URL, URLSearchParams, Map, Set, WeakMap, WeakSet, Promise,
    setTimeout, clearTimeout, setInterval, clearInterval,
    ArrayBuffer, Blob: class Blob { constructor(p, o) { this.parts = p; this.type = o && o.type; } },
    navigator: { userAgent: "node-selftest" },
    location: { href: "https://example.com/page/", hostname: "example.com" },
    document: {
      createElement: () => ({ style: { setProperty() {} }, setAttribute() {}, appendChild() {} }),
      getElementById: () => null,
      documentElement: { appendChild() {} },
      body: null,
      addEventListener() {},
      querySelectorAll: () => []
    },
    MutationObserver: class { observe() {} disconnect() {} },
    Image: class { set src(v) { this._src = v; } get src() { return this._src; } },
    matchMedia: () => ({ matches: false }),
    requestAnimationFrame: (f) => setTimeout(f, 0),
    performance: { getEntriesByType: () => [] },
    dvh: {
      version: "2.0.0-test", env: { host: "example.com", hostless: false }, CFG: {},
      registry: { register: (id, impl) => { impls[id] = impl; }, defs: new Map(), impls: new Map(), states: new Map(), list: () => [] },
      store: { get: (k, d) => d, set() {}, del() {}, list: () => [] },
      bus: { on() {}, off() {}, emit() {} },
      notify() {}, transport: { mirrors: { gh: [], jsdelivr: [] }, gmText: () => Promise.reject(), fetchText: () => Promise.reject() },
      ui: { registerPage() {}, _pages: new Map() },
      loader: { lib: () => Promise.resolve({}) },
      gm: {}
    }
  };
  sandbox.window = sandbox;
  sandbox.globalThis = sandbox;
  vm.createContext(sandbox);
  return { sandbox, impls };
}
function load(ctx, rel) {
  const code = readFileSync(join(ROOT, rel), "utf8");
  vm.runInContext(code, ctx.sandbox, { filename: rel });
}

console.log("== _lib/links ==");
{
  const ctx = makeSandbox();
  load(ctx, "_lib/links.js");
  const L = ctx.impls._links;
  eq(L.parseSrcset("a.jpg 1x, b.jpg 2x"), [{ url: "a.jpg", desc: "1x" }, { url: "b.jpg", desc: "2x" }], "srcset 分词 1x/2x");
  eq(L.parseSrcset("a.jpg 480w, b.jpg 800w"), [{ url: "a.jpg", desc: "480w" }, { url: "b.jpg", desc: "800w" }], "srcset 分词 w");
  eq(L.bestSrcset("a.jpg 1x, b.jpg 2x"), "b.jpg", "bestSrcset 选 2x");
  eq(L.bestSrcset("a.jpg 480w, b.jpg 800w"), "b.jpg", "bestSrcset 选 800w");
  eq(L.mapSrcset("a.jpg 1x, b.jpg 2x", (u) => u === "a.jpg" ? "x.jpg" : null), "x.jpg 1x, b.jpg 2x", "mapSrcset 改写保留描述符");
  eq(L.mapSrcset("a.jpg 1x", () => null), null, "mapSrcset 无变化返回 null");
  eq(L.absUrl("../img/x.png", "https://example.com/page/"), "https://example.com/img/x.png", "absUrl 相对解析");
  eq(L.absUrl("data:image/png;base64,xx"), "data:image/png;base64,xx", "absUrl 跳过 data:");
}

console.log("== _lib/styles ==");
{
  const ctx = makeSandbox();
  load(ctx, "_lib/links.js");
  load(ctx, "_lib/styles.js");
  const S = ctx.impls._styles;
  const fn = (raw, abs) => abs === "https://example.com/a.png" ? "https://cdn.example.com/b.png" : null;
  eq(S.mapCss("background:url(a.png)", fn, "https://example.com/"), 'background:url("https://cdn.example.com/b.png")', "mapCss 无引号");
  eq(S.mapCss("background:url('a.png')", fn, "https://example.com/"), "background:url('https://cdn.example.com/b.png')", "mapCss 单引号保留");
  eq(S.mapCss('--x:url("a.png");background:var(--x)', fn, "https://example.com/"), '--x:url("https://cdn.example.com/b.png");background:var(--x)', "mapCss CSS 变量");
  eq(S.mapCss("background:url(data:image/png;base64,xx)", fn, "https://example.com/"), "background:url(data:image/png;base64,xx)", "mapCss 跳过 data:");
  eq(S.cssBase("https://example.com/css/main.css"), "https://example.com/css/", "cssBase");
  eq(S.firstUrl("background:url(a.png)"), "a.png", "firstUrl");
}

console.log("== _lib/hooks 幂等 ==");
{
  const ctx = makeSandbox();
  load(ctx, "_lib/hooks.js");
  const H = ctx.impls._hooks;
  let n = 0;
  ok(H.register("t", () => { n++; }) === true, "首次注册 true");
  ok(H.register("t", () => { n++; }) === false, "重复注册 false（幂等）");
  ok(n === 1 && H.isInstalled("t"), "installer 只执行一次");
}

console.log("== intercept 核心 ==");
{
  const ctx = makeSandbox();
  load(ctx, "_lib/links.js");
  load(ctx, "_lib/styles.js");
  load(ctx, "_lib/tools.js");
  load(ctx, "_lib/hooks.js");
  load(ctx, "modules/图片拦截替换/intercept.js");
  const core = ctx.impls.intercept.core;
  const text = [
    "# 注释",
    "",
    "https://a.com/x.png to https://b.com/y.png",
    "*cdn.old.com/* to https://new.com/img.png",
    "/\\.(jpg|png)$/ to https://new.com/fallback.webp",
    "无效行没有分隔符",
    "/([bad/ to https://x.com/a.png"
  ].join("\n");
  const rules = core.compile(core.parseRules(text));
  eq(rules.length, 3, "规则解析：注释/空行/无效行/坏正则跳过");
  eq(rules.map((r) => r.kind), ["exact", "wild", "regex"], "三匹配类型");
  const base = "https://example.com/";
  eq(core.matchUrl("https://a.com/x.png", rules, base), "https://b.com/y.png", "精确匹配");
  eq(core.matchUrl("https://cdn.old.com/p/q.jpg", rules, base), "https://new.com/img.png", "通配匹配");
  eq(core.matchUrl("https://any.com/photo.jpg", rules, base), "https://new.com/fallback.webp", "正则匹配");
  eq(core.matchUrl("https://a.com/other.png", rules, base), "https://new.com/fallback.webp", "正则兜底 png");
  eq(core.matchUrl("data:image/png;base64,xx", rules, base), null, "跳过 data:");
  eq(core.matchUrl("blob:https://a.com/uuid", rules, base), null, "跳过 blob:");
  eq(core.matchUrl("about:blank", rules, base), null, "跳过 about:");
  eq(core.matchUrl("javascript:void(0)", rules, base), null, "跳过 javascript:");
  eq(core.matchUrl("#frag", rules, base), null, "跳过纯片段");
  eq(core.matchUrl("https://nomatch.org/x.gif", rules, base), null, "无命中返回 null");
  /* 相对 URL 归一后精确匹配 */
  const r2 = core.compile(core.parseRules("https://example.com/img/a.png to https://b.com/b.png"));
  eq(core.matchUrl("../img/a.png", r2, "https://example.com/page/"), "https://b.com/b.png", "相对 URL 归一匹配");
}

console.log("== _lib/tools ==");
{
  const ctx = makeSandbox();
  load(ctx, "_lib/tools.js");
  const T = ctx.impls._tools;
  ok(T.isUiNode({ nodeType: 1, id: "DVH_VIEW", parentElement: null, tagName: "IFRAME" }), "UI 根识别 DVH/iframe");
  ok(!T.isUiNode({ nodeType: 1, id: "content", parentElement: null, tagName: "DIV" }), "普通节点不误判");
  eq(T.pad(7, 3), "007", "零填充");
  eq(T.fmtBytes(2048), "2.0K", "字节格式化");
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);