#!/usr/bin/env node
/* CI 构建（手册 §4 层2）：扫描 modules/<dir>/module.json + _lib/lib.json
 * → index.json（稳定契约）+ index.js（JSONP 兜底）
 * → 注入 dvh.html 内嵌索引副本
 * → main/update/version.json（镜像线路/总闸/stable 钉 tag）
 * 用法：node scripts/build-index.mjs [--owner NAME] [--ref main] [--channel stable] [--pin v2.0.0]
 */
import { readFileSync, writeFileSync, readdirSync, existsSync, mkdirSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { createHash } from "node:crypto";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const args = process.argv.slice(2);
function arg(name, dflt) {
  const i = args.indexOf("--" + name);
  return i >= 0 && args[i + 1] ? args[i + 1] : dflt;
}
const OWNER = arg("owner", process.env.DVH_OWNER || "OWNER");
const REPO = arg("repo", process.env.DVH_REPO || "dk-via-hacker");
const REF = arg("ref", process.env.DVH_REF || "main");
const CHANNEL = arg("channel", "stable");
const PIN = arg("pin", "");

const bootstrapSrc = readFileSync(join(ROOT, "bootstrap.user.js"), "utf8");
const bv = /@version\s+([\d.]+)/.exec(bootstrapSrc);
if (!bv) throw new Error("bootstrap.user.js 缺少 @version");
const bootstrapVersion = bv[1];
const rawBase = `https://raw.githubusercontent.com/${OWNER}/${REPO}/${REF}/`;

const modules = {};
const aliasIndex = {};
function addAlias(alias, id) {
  if (aliasIndex[alias] && aliasIndex[alias] !== id)
    throw new Error(`alias 冲突: "${alias}" 同时属于 ${aliasIndex[alias]} 与 ${id}（须全局唯一）`);
  aliasIndex[alias] = id;
}
function sha256(path) {
  try { return createHash("sha256").update(readFileSync(join(ROOT, path))).digest("hex"); }
  catch { return undefined; }
}

/* modules/<dir>/module.json：扁平 map，目录可中文，id ASCII，index 记 path */
const modRoot = join(ROOT, "modules");
if (existsSync(modRoot)) {
  for (const dir of readdirSync(modRoot)) {
    const mj = join(modRoot, dir, "module.json");
    if (!existsSync(mj)) continue;
    const map = JSON.parse(readFileSync(mj, "utf8"));
    for (const [id, m] of Object.entries(map)) {
      if (!/^[a-z0-9_-]+$/i.test(id)) throw new Error(`模块 id 必须 ASCII: ${id}`);
      if (modules[id]) throw new Error(`模块 id 重复: ${id}`);
      const path = `modules/${dir}/${m.entry}`;
      if (!existsSync(join(ROOT, path))) throw new Error(`entry 不存在: ${path}`);
      const entry = { ...m, path };
      if (m.ui) {
        const uiPath = `modules/${dir}/${m.ui}`;
        if (!existsSync(join(ROOT, uiPath))) throw new Error(`ui 不存在: ${uiPath}`);
        entry.uiPath = uiPath;
        entry.uiHash = sha256(uiPath);
      }
      entry.hash = sha256(path);
      modules[id] = entry;
      (m.aliases || []).forEach((a) => addAlias(a, id));
    }
  }
}

/* _lib/lib.json：内部库（_ 前缀，不可 run/开关） */
const libManifest = join(ROOT, "_lib", "lib.json");
if (existsSync(libManifest)) {
  const libs = JSON.parse(readFileSync(libManifest, "utf8"));
  for (const [id, m] of Object.entries(libs)) {
    if (id.charAt(0) !== "_") throw new Error(`内部库 id 须 _ 前缀: ${id}`);
    const path = `_lib/${m.entry}`;
    if (!existsSync(join(ROOT, path))) throw new Error(`lib entry 不存在: ${path}`);
    modules[id] = { ...m, path, hash: sha256(path) };
  }
}

const index = {
  generated_at: new Date().toISOString(),
  channel: CHANNEL,
  modules,
  alias_index: aliasIndex,
  bootstrap: { version: bootstrapVersion, url: rawBase + "bootstrap.user.js" }
};

writeFileSync(join(ROOT, "index.json"), JSON.stringify(index, null, 2) + "\n");
writeFileSync(join(ROOT, "index.js"), "window.__DVH_INDEX__=" + JSON.stringify(index) + ";\n");

/* dvh.html 内嵌索引副本（无宿主版） */
const dvhHtmlPath = join(ROOT, "dvh.html");
if (existsSync(dvhHtmlPath)) {
  let html = readFileSync(dvhHtmlPath, "utf8");
  const START = "<!--DVH:INDEX_START-->", END = "<!--DVH:INDEX_END-->";
  const s = html.indexOf(START), e = html.indexOf(END);
  if (s >= 0 && e > s) {
    const inject = START + "\n<script>window.__DVH_INDEX__=" + JSON.stringify(index) + ";</script>\n" + END;
    html = html.slice(0, s) + inject + html.slice(e + END.length);
    writeFileSync(dvhHtmlPath, html);
  } else {
    console.warn("dvh.html 缺少 INDEX 标记，跳过内嵌");
  }
}

/* main/update/version.json：镜像线路 + 总闸 + stable 钉 tag（可选哈希） */
const versionJson = {
  generated_at: index.generated_at,
  channel: CHANNEL,
  kill: false,
  pin: PIN ? { ref: PIN } : null,
  bootstrap: {
    version: bootstrapVersion,
    url: rawBase + "bootstrap.user.js",
    hash: sha256("bootstrap.user.js")
  },
  mirrors: {
    gh: [
      "https://gh-proxy.com/",
      "https://ghfast.top/",
      "https://ghproxy.net/",
      "https://mirror.ghproxy.com/"
    ],
    jsdelivr: [
      "https://fastly.jsdelivr.net/",
      "https://gcore.jsdelivr.net/",
      "https://cdn.jsdelivr.net/",
      "https://testingcf.jsdelivr.net/"
    ],
    raw: "https://raw.githubusercontent.com/"
  }
};
mkdirSync(join(ROOT, "main", "update"), { recursive: true });
writeFileSync(join(ROOT, "main", "update", "version.json"), JSON.stringify(versionJson, null, 2) + "\n");

const nMods = Object.values(modules).filter((m) => m.type !== "lib").length;
const nLibs = Object.values(modules).filter((m) => m.type === "lib").length;
console.log(`index: ${nMods} modules + ${nLibs} libs, bootstrap v${bootstrapVersion}, channel=${CHANNEL}`);