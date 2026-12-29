// ==UserScript==
// @name         DK-Via-Hacker (dvh)
// @namespace    https://github.com/dk-via-hacker
// @version      2.0.0
// @description  通用 hacker-client 式 Via 模块客户端内核：调度/存储/总线/加载器/传输加固/热注入/独立视图/右下通知。业务全在模块。
// @author       dk
// @match        *://*/*
// @run-at       document-start
// @grant        GM_getValue
// @grant        GM_setValue
// @grant        GM_deleteValue
// @grant        GM_listValues
// @grant        GM_xmlhttpRequest
// @grant        GM_addElement
// @grant        GM_addStyle
// @grant        GM_setClipboard
// @grant        GM_download
// @grant        GM_registerMenuCommand
// @grant        GM_unregisterMenuCommand
// @grant        GM_info
// @connect      *
// @downloadURL  https://raw.githubusercontent.com/OWNER/dk-via-hacker/main/bootstrap.user.js
// @updateURL    https://raw.githubusercontent.com/OWNER/dk-via-hacker/main/bootstrap.user.js
// ==/UserScript==
/*
 * dvh 内核（手册 v2 §5）。唯一装进 Via 的脚本。
 * 部署前把 CFG.owner（以及上方 @downloadURL/@updateURL 的 OWNER）改成你的 GitHub 用户名；
 * 也可以不改文件：GM 存储键 dvh:cfg:kernel 写 {"owner":"...","repo":"...","ref":"main"} 覆盖。
 * 本地/自托管调试：cfg:kernel 写 {"base":"http://127.0.0.1:8000/"} 直连基址（绕过镜像）。
 */
(function () {
  "use strict";
  if (window.top !== window.self) return;
  if (window.__DVH_BOOTED__) return;
  window.__DVH_BOOTED__ = true;

  var VERSION = "2.0.0";
  var CFG = {
    owner: "OWNER",
    repo: "dk-via-hacker",
    ref: "main",
    channel: "stable",
    xhrTimeout: 8000,
    fetchTimeout: 8000,
    handshake: 1500,
    updateDelay: 4000
  };

  /* ---------- GM 捕获：window + 作用域 eval（§5 传输加固①） ---------- */
  var GMf = {};
  ["GM_getValue", "GM_setValue", "GM_deleteValue", "GM_listValues",
   "GM_xmlhttpRequest", "GM_addElement", "GM_addStyle", "GM_setClipboard",
   "GM_download", "GM_registerMenuCommand", "GM_unregisterMenuCommand", "GM_info"
  ].forEach(function (n) {
    var v = null;
    try { if (typeof window[n] === "function") v = window[n]; } catch (e) {}
    if (!v) { try { v = eval("typeof " + n + " === 'function' ? " + n + " : null"); } catch (e) { v = null; } }
    GMf[n] = v;
  });
  var GMobj = null;
  try { GMobj = (typeof window.GM === "object" && window.GM) ? window.GM : null; } catch (e) {}
  if (!GMobj) { try { GMobj = eval("typeof GM === 'object' ? GM : null"); } catch (e) {} }

  /* ---------- 存储适配：GM → localStorage → memory（§15） ---------- */
  function makeStore() {
    var P = "dvh:";
    var mem = {};
    var mode = "memory";
    var ready = Promise.resolve();
    if (GMf.GM_getValue && GMf.GM_setValue) mode = "gm";
    else if (GMobj && GMobj.getValue && GMobj.setValue) mode = "gm4";
    else {
      try { localStorage.setItem(P + "__t", "1"); localStorage.removeItem(P + "__t"); mode = "local"; } catch (e) {}
    }
    function parse(v, d) {
      if (v === undefined || v === null) return d;
      if (typeof v !== "string") return v;
      try { return JSON.parse(v); } catch (e) { return v; }
    }
    var S = {
      mode: mode,
      ready: ready,
      get: function (k, d) {
        try {
          if (mode === "gm") return parse(GMf.GM_getValue(P + k), d);
          if (mode === "gm4") return (P + k in mem) ? parse(mem[P + k], d) : d;
          if (mode === "local") { var v = localStorage.getItem(P + k); return v === null ? d : parse(v, d); }
        } catch (e) {}
        return (P + k in mem) ? parse(mem[P + k], d) : d;
      },
      set: function (k, v) {
        var s = JSON.stringify(v);
        mem[P + k] = s;
        try {
          if (mode === "gm") GMf.GM_setValue(P + k, s);
          else if (mode === "gm4") GMobj.setValue(P + k, s);
          else if (mode === "local") localStorage.setItem(P + k, s);
        } catch (e) {}
      },
      del: function (k) {
        delete mem[P + k];
        try {
          if (mode === "gm" && GMf.GM_deleteValue) GMf.GM_deleteValue(P + k);
          else if (mode === "gm4") GMobj.deleteValue(P + k);
          else if (mode === "local") localStorage.removeItem(P + k);
        } catch (e) {}
      },
      list: function () {
        var ks = [];
        try {
          if (mode === "gm" && GMf.GM_listValues) ks = GMf.GM_listValues() || [];
          else if (mode === "gm4") ks = Object.keys(mem);
          else if (mode === "local") for (var i = 0; i < localStorage.length; i++) ks.push(localStorage.key(i));
        } catch (e) {}
        return ks.filter(function (k) { return k && k.indexOf(P) === 0; }).map(function (k) { return k.slice(P.length); });
      }
    };
    if (mode === "gm4" && GMobj.listValues) {
      S.ready = Promise.resolve(GMobj.listValues()).then(function (ks) {
        return Promise.all((ks || []).filter(function (k) { return k.indexOf(P) === 0; }).map(function (k) {
          return Promise.resolve(GMobj.getValue(k)).then(function (v) { if (v !== undefined) mem[k] = v; }).catch(function () {});
        }));
      }).catch(function () {});
    }
    return S;
  }
  var store = makeStore();

  /* cfg:kernel 覆盖仓库坐标 / 直连基址 */
  var kcfg = store.get("cfg:kernel", {}) || {};
  if (kcfg.owner) CFG.owner = kcfg.owner;
  if (kcfg.repo) CFG.repo = kcfg.repo;
  if (kcfg.ref) CFG.ref = kcfg.ref;
  if (kcfg.channel) CFG.channel = kcfg.channel;
  if (kcfg.base) CFG.base = String(kcfg.base).replace(/\/+$/, "") + "/";

  /* ---------- 总线 ---------- */
  var bus = {
    _m: {},
    on: function (ev, fn) { (this._m[ev] = this._m[ev] || []).push(fn); return fn; },
    off: function (ev, fn) { var a = this._m[ev]; if (a) { var i = a.indexOf(fn); if (i >= 0) a.splice(i, 1); } },
    emit: function (ev, data) {
      (this._m[ev] || []).slice().forEach(function (fn) { try { fn(data); } catch (e) {} });
      (this._m["*"] || []).slice().forEach(function (fn) { try { fn(ev, data); } catch (e) {} });
    }
  };

  /* ---------- 注册表 ---------- */
  var registry = {
    defs: new Map(),
    impls: new Map(),
    states: new Map(),
    aliases: {},
    define: function (id, meta) {
      this.defs.set(id, Object.assign({}, meta, { id: id }));
      var self = this;
      (meta.aliases || []).forEach(function (a) { self.aliases[a] = id; });
    },
    register: function (id, impl) { this.impls.set(id, impl); bus.emit("registry:register", { id: id }); },
    resolve: function (nameOrId) { return this.defs.has(nameOrId) ? nameOrId : (this.aliases[nameOrId] || null); },
    list: function () { return Array.from(this.defs.values()).filter(function (m) { return m.type !== "lib"; }); }
  };

  /* ---------- 传输加固（§5②③④⑤ / §12） ---------- */
  var GH_PROXY = [
    "https://gh-proxy.com/",
    "https://ghfast.top/",
    "https://ghproxy.net/",
    "https://mirror.ghproxy.com/"
  ];
  var JSDELIVR = [
    "https://fastly.jsdelivr.net/",
    "https://gcore.jsdelivr.net/",
    "https://cdn.jsdelivr.net/",
    "https://testingcf.jsdelivr.net/"
  ];
  function rawUrl(path) {
    return "https://raw.githubusercontent.com/" + CFG.owner + "/" + CFG.repo + "/" + CFG.ref + "/" + path;
  }
  function baseUrlList(path) {
    if (CFG.base) return [CFG.base + path];
    var raw = rawUrl(path);
    var list = GH_PROXY.map(function (m) { return m + raw; });
    JSDELIVR.forEach(function (m) { list.push(m + "gh/" + CFG.owner + "/" + CFG.repo + "@" + CFG.ref + "/" + path); });
    list.push(raw);
    return list;
  }
  function candidates(path) {
    var list = baseUrlList(path);
    var good = store.get("mirror:good");
    if (typeof good === "number" && good > 0 && good < list.length) {
      var g = list.splice(good, 1)[0];
      list.unshift(g);
    }
    return list;
  }
  function gmText(url, timeout) {
    return new Promise(function (res, rej) {
      if (!GMf.GM_xmlhttpRequest) return rej(new Error("no GM_xhr"));
      var done = false, handle = null;
      var wd = setTimeout(function () {
        if (done) return; done = true;
        try { handle && handle.abort && handle.abort(); } catch (e) {}
        rej(new Error("GM_xhr watchdog"));
      }, timeout);
      function fin(fn, arg) { if (done) return; done = true; clearTimeout(wd); fn(arg); }
      try {
        handle = GMf.GM_xmlhttpRequest({
          method: "GET", url: url, timeout: timeout,
          headers: { "Accept": "*/*" },
          onload: function (r) {
            if (r.status >= 200 && r.status < 400 && typeof r.responseText === "string") fin(res, r.responseText);
            else fin(rej, new Error("HTTP " + r.status));
          },
          onerror: function () { fin(rej, new Error("GM_xhr error")); },
          ontimeout: function () { fin(rej, new Error("GM_xhr timeout")); }
        });
      } catch (e) { fin(rej, e); }
    });
  }
  function fetchText(url, timeout) {
    return new Promise(function (res, rej) {
      var ctl = (typeof AbortController !== "undefined") ? new AbortController() : null;
      var to = setTimeout(function () { try { ctl && ctl.abort(); } catch (e) {} rej(new Error("fetch timeout")); }, timeout);
      fetch(url, { mode: "cors", credentials: "omit", cache: "no-cache", signal: ctl ? ctl.signal : undefined })
        .then(function (r) { if (!r.ok) throw new Error("HTTP " + r.status); return r.text(); })
        .then(function (t) { clearTimeout(to); res(t); })
        .catch(function (e) { clearTimeout(to); rej(e); });
    });
  }
  function scriptExec(url, check, timeout) {
    timeout = timeout || 5000;
    return new Promise(function (res, rej) {
      if (check()) return res();
      var el = null;
      try { if (GMf.GM_addElement) el = GMf.GM_addElement("script", { src: url }); } catch (e) {}
      if (!el || !el.tagName) {
        el = document.createElement("script");
        el.src = url;
        (document.head || document.documentElement).appendChild(el);
      }
      var iv = setInterval(function () { if (check()) { clearInterval(iv); clearTimeout(to); res(); } }, 80);
      var to = setTimeout(function () { clearInterval(iv); rej(new Error("script 兜底超时: " + url)); }, timeout);
    });
  }
  var transport = {
    mirrors: { gh: GH_PROXY, jsdelivr: JSDELIVR },
    url: function (path) { return candidates(path)[0]; },
    setRef: function (ref) { if (ref && ref !== CFG.ref) CFG.ref = ref; },
    text: function (path) {
      var base = baseUrlList(path);
      var list = candidates(path);
      var lastErr = null;
      var i = 0;
      function next() {
        if (i >= list.length) return Promise.reject(lastErr || new Error("全部线路失败: " + path));
        var u = list[i++];
        return gmText(u, CFG.xhrTimeout)
          .catch(function () { return fetchText(u, CFG.fetchTimeout); })
          .then(function (t) {
            var idx = base.indexOf(u);
            if (idx >= 0) store.set("mirror:good", idx);
            return t;
          })
          .catch(function (e) { lastErr = e; return next(); });
      }
      return next();
    },
    json: function (path) { return this.text(path).then(function (t) { return JSON.parse(t); }); },
    scriptExec: scriptExec,
    gmText: gmText,
    fetchText: fetchText
  };

  /* ---------- 通知兜底（_lib/通知 加载后替换；§15） ---------- */
  function naiveNotify(text, opts) {
    opts = opts || {};
    try {
      var host = document.body || document.documentElement;
      if (!host) return;
      var c = document.getElementById("DVH_NOTIFY");
      if (!c) {
        c = document.createElement("div");
        c.id = "DVH_NOTIFY";
        c.style.cssText = "position:fixed;right:0;bottom:12px;display:flex;flex-direction:column;align-items:flex-end;gap:6px;pointer-events:none;z-index:2147483647;";
        host.appendChild(c);
      }
      var ok = opts.ok !== false;
      var card = document.createElement("div");
      card.style.cssText = "background:#101117ee;color:#e8ecf4;border-left:3px solid " + (ok ? "#55FF55" : "#FF5555") +
        ";border-radius:6px 0 0 6px;padding:8px 12px;font:12.5px/1.5 ui-monospace,Menlo,Consolas,monospace;max-width:280px;box-shadow:0 0 12px rgba(85,255,85,.12);";
      card.textContent = (ok ? "✔ " : "✘ ") + text + (opts.detail ? " · " + opts.detail : "");
      c.appendChild(card);
      setTimeout(function () { try { c.removeChild(card); } catch (e) {} }, opts.hold || 2600);
    } catch (e) {}
  }

  /* ---------- 环境 / 命名空间 ---------- */
  var env = {
    gm: !!GMf.GM_setValue || !!(GMobj && GMobj.setValue),
    gmMode: GMf.GM_setValue ? "gm" : (GMobj && GMobj.setValue ? "gm4" : "none"),
    storeMode: store.mode,
    host: location.hostname || "local",
    hostless: /\/dvh\.html$/i.test(location.pathname) || !!window.__DVH_HOSTLESS__,
    via: /Via/i.test(navigator.userAgent)
  };
  var dvh = {
    version: VERSION, env: env, CFG: CFG, gm: GMf,
    bus: bus, store: store, registry: registry, transport: transport,
    notify: naiveNotify,
    hooks: null, tools: null, links: null, styles: null,
    viewport: null, net: null, copyexport: null, storage: null,
    lib: function (name) { return loader.lib(name); }
  };
  window.dvh = dvh;

  function isHostDep(meta) {
    return meta.host === true || ["intercept", "grab", "probe"].indexOf(meta.id) >= 0;
  }
  function isEnabled(id) {
    var m = registry.defs.get(id);
    return !!store.get("enabled:" + id, !!(m && m.autoInject === true));
  }
  function effectiveMode(id) {
    var m = registry.defs.get(id);
    return store.get("mode:" + id) || (m && m.mode) || "hot";
  }
  dvh.isEnabled = isEnabled;
  dvh.effectiveMode = effectiveMode;
  dvh.isHostDep = isHostDep;

  /* ---------- 加载器（缓存优先；eval→script→GM_addElement；崩溃隔离） ---------- */
  function evalCode(code, id) {
    (0, eval)(code + "\n//# sourceURL=dvh/" + id + ".js");
  }
  function makeCtx(id, meta) {
    return {
      id: id, meta: meta, dvh: dvh, bus: bus,
      notify: function (t, o) { return dvh.notify(t, o); },
      lib: function (n) { return loader.lib(n); },
      ui: dvh.ui,
      cfg: {
        get: function (k, d) { var c = store.get("cfg:" + id, {}) || {}; return (k in c) ? c[k] : d; },
        set: function (k, v) { var c = store.get("cfg:" + id, {}) || {}; c[k] = v; store.set("cfg:" + id, c); },
        all: function () { return store.get("cfg:" + id, {}) || {}; }
      }
    };
  }
  var loader = {
    _pending: new Map(),
    load: function (id) {
      id = registry.resolve(id) || id;
      var impl = registry.impls.get(id);
      if (impl && impl.__dvhInited) {
        var meta = registry.defs.get(id);
        if (meta && meta.type !== "lib") bus.emit("module:loaded", { id: id });
        return Promise.resolve(impl);
      }
      if (this._pending.has(id)) return this._pending.get(id);
      var self = this;
      var p = self._load(id).finally(function () { self._pending.delete(id); });
      this._pending.set(id, p);
      return p;
    },
    _load: function (id) {
      var meta = registry.defs.get(id);
      if (!meta) return Promise.reject(new Error("索引未定义: " + id));
      var deps = meta.depends || [];
      var self = this;
      var chain = Promise.resolve();
      deps.forEach(function (d) { chain = chain.then(function () { return self.load(d); }); });
      return chain.then(function () { return self._loadCode(id, meta, meta.path, "code:" + id + "@" + meta.version); })
        .then(function (impl) {
          if (!impl.__dvhInited) {
            impl.__dvhInited = true;
            return Promise.resolve()
              .then(function () { return impl.init && impl.init(makeCtx(id, meta)); })
              .then(function () { return impl; })
              .catch(function (e) {
                impl.__dvhInited = false;
                registry.states.set(id, "error");
                bus.emit("module:error", { id: id, error: String((e && e.message) || e) });
                throw e;
              });
          }
          return impl;
        })
        .then(function (impl) {
          registry.states.set(id, "ready");
          store.set("last:" + id, meta.version);
          if (meta.type !== "lib") bus.emit("module:loaded", { id: id });
          return impl;
        });
    },
    _loadCode: function (id, meta, path, key) {
      var impl = registry.impls.get(id);
      if (impl) return Promise.resolve(impl);
      var cached = store.get(key);
      var fromCache = !!cached;
      var p = cached ? Promise.resolve(cached) : transport.text(path).catch(function () { return null; });
      return p.then(function (code) {
        if (code) { try { evalCode(code, id); } catch (e) { /* 落到 script 兜底 */ } }
        if (registry.impls.has(id)) {
          if (!fromCache && code) store.set(key, code);
          return registry.impls.get(id);
        }
        return scriptExec(transport.url(path), function () { return registry.impls.has(id); }, 6000)
          .then(function () {
            if (code) store.set(key, code);
            return registry.impls.get(id);
          });
      }).then(function (impl) {
        if (!impl) throw new Error("代码未注册: " + id);
        return impl;
      });
    },
    loadUi: function (id) {
      var meta = registry.defs.get(id);
      if (!meta || !meta.uiPath) return Promise.resolve(null);
      var key = "code:" + id + ":ui@" + meta.version;
      var self = this;
      var cached = store.get(key);
      var p = cached ? Promise.resolve(cached) : transport.text(meta.uiPath).catch(function () { return null; });
      return p.then(function (code) {
        if (code) { try { evalCode(code, id + "_ui"); } catch (e) {} }
        if (dvh.ui._pages.has(id)) { if (code && !cached) store.set(key, code); return dvh.ui._pages.get(id); }
        return scriptExec(transport.url(meta.uiPath), function () { return dvh.ui._pages.has(id); }, 6000)
          .then(function () { if (code) store.set(key, code); return dvh.ui._pages.get(id); });
      });
    },
    lib: function (name) { return this.load(name.charAt(0) === "_" ? name : "_" + name); }
  };
  dvh.loader = loader;

  /* ---------- 注入 / 启用 / 停用（§11） ---------- */
  function inject(id) {
    id = registry.resolve(id) || id;
    var meta = registry.defs.get(id);
    if (!meta) { dvh.notify(id, { ok: false, detail: "不在索引中" }); return Promise.reject(new Error("unknown " + id)); }
    if (env.hostless && isHostDep(meta)) {
      dvh.notify(meta.aliases && meta.aliases[0] || id, { ok: false, detail: "无宿主页面，功能不可用", hold: 3000 });
      return Promise.resolve(null);
    }
    return loader.load(id).catch(function (e) { return null; });
  }
  function enable(id) {
    id = registry.resolve(id) || id;
    var meta = registry.defs.get(id);
    if (env.hostless && meta && isHostDep(meta)) {
      dvh.notify(meta.aliases && meta.aliases[0] || id, { ok: false, detail: "无宿主页面，功能不可用", hold: 3000 });
      return Promise.resolve(false);
    }
    store.set("enabled:" + id, true);
    bus.emit("module:enable", { id: id });
    return inject(id).then(function (impl) {
      if (impl && impl.enable) { try { impl.enable(); } catch (e) {} }
      return true;
    });
  }
  function disable(id) {
    id = registry.resolve(id) || id;
    store.set("enabled:" + id, false);
    var impl = registry.impls.get(id);
    if (impl && impl.disable) { try { impl.disable(); } catch (e) {} }
    bus.emit("module:disable", { id: id });
  }
  dvh.inject = inject; dvh.enable = enable; dvh.disable = disable;

  /* 通知自动接线（§6 需求1）：经 dvh.notify 动态转发，_lib/通知 到位即升级视觉 */
  function notifyMod(id, status, ok) {
    if (id.charAt(0) === "_") return;
    var m = registry.defs.get(id);
    dvh.notify((m && m.aliases && m.aliases[0]) || id, { ok: ok, detail: status, hold: 3000 });
  }
  bus.on("module:loaded", function (e) { notifyMod(e.id, "已注入", true); });
  bus.on("module:enable", function (e) { notifyMod(e.id, "已启用", true); });
  bus.on("module:disable", function (e) { notifyMod(e.id, "已停用", true); });
  bus.on("module:error", function (e) { notifyMod(e.id, "失败 " + (e.error || ""), false); });

  /* ---------- 索引 ---------- */
  function applyIndex(idx) {
    if (!idx || !idx.modules) return false;
    Object.keys(idx.modules).forEach(function (id) {
      var m = idx.modules[id];
      var meta = Object.assign({}, m, {
        path: m.path || (m.type === "lib" ? "_lib/" + m.entry : "modules/" + id + "/" + m.entry),
        uiPath: m.ui ? (m.path ? m.path.replace(/[^/]+$/, m.ui) : null) : null
      });
      registry.define(id, meta);
    });
    if (idx.alias_index) Object.assign(registry.aliases, idx.alias_index);
    if (idx.channel) CFG.channel = idx.channel;
    return true;
  }
  function fetchIndex() {
    return transport.json("index.json").catch(function () {
      return scriptExec(transport.url("index.js"), function () { return !!window.__DVH_INDEX__; }, 6000)
        .then(function () { return window.__DVH_INDEX__; });
    });
  }
  dvh.applyIndex = applyIndex;

  /* ---------- 更新机制（内核；§12） ---------- */
  function cmpVer(a, b) {
    var pa = String(a || "0").split("."), pb = String(b || "0").split(".");
    for (var i = 0; i < 3; i++) {
      var d = (parseInt(pa[i], 10) || 0) - (parseInt(pb[i], 10) || 0);
      if (d) return d;
    }
    return 0;
  }
  var updating = false;
  function checkUpdate(manual) {
    if (updating) return Promise.resolve();
    updating = true;
    var changed = 0;
    return transport.json("main/update/version.json").then(function (vj) {
      if (vj.kill) { dvh.notify("dvh", { ok: false, detail: "总闸已关闭，停止加载", hold: 6000 }); return null; }
      if (vj.pin && vj.pin.ref && CFG.channel === "stable") transport.setRef(vj.pin.ref);
      if (vj.bootstrap && cmpVer(vj.bootstrap.version, VERSION) > 0)
        dvh.notify("dvh 内核", { ok: true, detail: "新版 " + vj.bootstrap.version + "，请在 Via 中更新脚本", hold: 6000 });
      return transport.json("index.json").then(function (idx) {
        var old = store.get("index", {}) || {};
        applyIndex(idx);
        store.set("index", idx);
        var jobs = [];
        Object.keys(idx.modules || {}).forEach(function (id) {
          var m = idx.modules[id];
          var ov = old.modules && old.modules[id] && old.modules[id].version;
          if (!ov || ov === m.version) return;
          changed++;
          if (m.type !== "lib" && isEnabled(id) && registry.impls.has(id) && !(env.hostless && isHostDep(registry.defs.get(id)))) {
            jobs.push((function (id, m) {
              var oldImpl = registry.impls.get(id);
              var oldMeta = registry.defs.get(id);
              try { oldImpl.disable && oldImpl.disable(); } catch (e) {}
              registry.impls.delete(id);
              return loader.load(id).then(function (impl) {
                if (impl.enable) { try { impl.enable(); } catch (e) {} }
                dvh.notify((m.aliases && m.aliases[0]) || id, { ok: true, detail: "已更新 " + m.version, hold: 3000 });
              }).catch(function () {
                registry.impls.set(id, oldImpl);
                registry.defs.set(id, oldMeta);
                try { oldImpl.enable && oldImpl.enable(); } catch (e) {}
                dvh.notify((m.aliases && m.aliases[0]) || id, { ok: false, detail: "更新失败，已回滚 " + ov, hold: 3000 });
              });
            })(id, m));
          } else if (store.get("code:" + id + "@" + ov) != null) {
            jobs.push(transport.text(m.path).then(function (c) { store.set("code:" + id + "@" + m.version, c); }).catch(function () {}));
          }
        });
        return Promise.all(jobs);
      });
    }).catch(function (e) {
      if (manual) dvh.notify("更新检查", { ok: false, detail: String((e && e.message) || e), hold: 3000 });
    }).then(function () {
      updating = false;
      if (manual) dvh.notify("更新检查", { ok: true, detail: changed ? changed + " 个模块有更新" : "已是最新", hold: 3000 });
    });
  }
  dvh.checkUpdate = checkUpdate;

  /* ---------- 视图门面（渲染器到位前用内核极简兜底；§7/§15） ---------- */
  var fallbackMenu = (function () {
    var el = null;
    function close() { if (el && el.parentNode) el.parentNode.removeChild(el); el = null; }
    function open() {
      if (el) return;
      var host = document.body || document.documentElement;
      el = document.createElement("div");
      el.id = "DVH_FALLBACK";
      el.style.cssText = "position:fixed;inset:0;z-index:2147483646;background:#0a0c10f2;color:#e8ecf4;font:13px/1.6 ui-monospace,Menlo,Consolas,monospace;overflow:auto;padding:16px;";
      var rows = registry.list().map(function (m) {
        var on = isEnabled(m.id);
        var gray = env.hostless && isHostDep(m);
        return '<div style="border:1px solid #2b3548;border-radius:6px;padding:8px 10px;margin:6px 0;background:#141a26;' + (gray ? "opacity:.45;" : "") + '">' +
          '<b style="color:#fff">' + (m.aliases && m.aliases[0] || m.id) + '</b> <span style="color:#55FF55">' + m.id + " v" + m.version + "</span>" +
          ' <span style="color:#8b94a7">[' + effectiveMode(m.id) + "]</span><br>" +
          '<button data-act="toggle" data-id="' + m.id + '" style="margin:4px 6px 0 0;background:#101117;color:#55FF55;border:1px solid #3a4761;border-radius:6px;padding:3px 10px">' + (on ? "停用" : "启用") + "</button>" +
          '<button data-act="inject" data-id="' + m.id + '" style="margin:4px 0 0;background:#101117;color:#22d3ee;border:1px solid #3a4761;border-radius:6px;padding:3px 10px">注入</button></div>';
      }).join("");
      el.innerHTML = '<div style="display:flex;justify-content:space-between;align-items:center"><span style="color:#55FF55;font-weight:700">dvh | ' + env.host + ' <span style="color:#8b94a7;font-weight:400">(内核兜底视图)</span></span>' +
        '<button data-act="close" style="background:none;border:1px solid #3a4761;color:#e8ecf4;border-radius:6px;padding:2px 10px">✕</button></div>' + rows +
        '<div style="margin-top:10px;color:#8b94a7">intercept 规则（A to B，# 注释）</div>' +
        '<textarea id="DVH_FB_RULES" style="width:100%;height:110px;background:#101117;color:#e8ecf4;border:1px solid #2b3548;border-radius:6px;font:12px/1.5 ui-monospace,monospace"></textarea>' +
        '<button data-act="save" style="margin-top:6px;background:#101117;color:#55FF55;border:1px solid #3a4761;border-radius:6px;padding:3px 10px">保存并应用</button> ' +
        '<button data-act="restore" style="margin-top:6px;background:#101117;color:#FF5555;border:1px solid #3a4761;border-radius:6px;padding:3px 10px">还原</button>';
      host.appendChild(el);
      var ta = el.querySelector("#DVH_FB_RULES");
      ta.value = store.get("rules:intercept", "");
      el.addEventListener("click", function (ev) {
        var b = ev.target.closest("button"); if (!b) return;
        var act = b.getAttribute("data-act"), id = b.getAttribute("data-id");
        if (act === "close") close();
        else if (act === "toggle") { (isEnabled(id) ? disable : enable)(id); close(); setTimeout(open, 350); }
        else if (act === "inject") inject(id);
        else if (act === "save") {
          store.set("rules:intercept", ta.value);
          bus.emit("intercept:rules", { text: ta.value });
          inject("intercept");
          dvh.notify("intercept", { ok: true, detail: "规则已保存", hold: 3000 });
        } else if (act === "restore") { bus.emit("intercept:restore"); }
      });
    }
    return { open: open, close: close, isOpen: function () { return !!el; } };
  })();

  var ui = {
    _pages: new Map(),
    _impl: null,
    registerPage: function (id, page) { this._pages.set(id, page); bus.emit("ui:page", { id: id }); },
    openPanel: function () {
      var self = this;
      if (this._impl) return Promise.resolve(this._impl.open());
      return loader.lib("renderer").catch(function () {}).then(function () {
        if (self._impl) return self._impl.open();
        fallbackMenu.open();
      });
    },
    closePanel: function () { if (this._impl) this._impl.close(); else fallbackMenu.close(); },
    isOpen: function () { return this._impl ? this._impl.isOpen() : fallbackMenu.isOpen(); },
    get controls() { return this._impl ? this._impl.controls : null; },
    launcher: null
  };
  dvh.ui = ui;
  dvh.openPanel = function () { return ui.openPanel(); };
  dvh.closePanel = function () { return ui.closePanel(); };

  /* ---------- 左下启动钮（§8） ---------- */
  function drawLauncher() {
    if (document.getElementById("DVH_LAUNCHER")) return;
    var host = document.body || document.documentElement;
    if (!host) return;
    var b = document.createElement("div");
    b.id = "DVH_LAUNCHER";
    b.textContent = "dvh";
    b.style.cssText = "position:fixed;left:12px;bottom:calc(12px + env(safe-area-inset-bottom,0px));padding:5px 13px;" +
      "background:#101117e6;color:#55FF55;border:1px solid #2b3548;border-radius:999px;" +
      "font:600 12px/1.4 ui-monospace,Menlo,Consolas,monospace;letter-spacing:.5px;opacity:.6;" +
      "z-index:2147483645;cursor:pointer;box-shadow:0 0 10px rgba(85,255,85,.18);user-select:none;-webkit-user-select:none;";
    b.addEventListener("click", function () { dvh.openPanel(); });
    host.appendChild(b);
    ui.launcher = b;
    setInterval(function () {
      if (!b.isConnected && (document.body || document.documentElement)) {
        try { (document.body || document.documentElement).appendChild(b); } catch (e) {}
      }
    }, 1500);
    if (dvh.viewport && dvh.viewport.anchor) { try { dvh.viewport.anchor(b); } catch (e) {} }
  }

  /* ---------- GM 菜单 ---------- */
  function regMenus() {
    if (!GMf.GM_registerMenuCommand) return;
    try {
      GMf.GM_registerMenuCommand("打开 dvh 面板", function () { dvh.openPanel(); });
      GMf.GM_registerMenuCommand("注入 intercept", function () { inject("intercept"); });
      GMf.GM_registerMenuCommand("停用 intercept", function () { disable("intercept"); });
      GMf.GM_registerMenuCommand("检查更新", function () { checkUpdate(true); });
      GMf.GM_registerMenuCommand("dev 闸 开/关", function () {
        var v = !store.get("dev", false);
        store.set("dev", v);
        dvh.notify("dev 闸", { ok: true, detail: v ? "已开启" : "已关闭", hold: 2600 });
      });
    } catch (e) {}
  }

  /* ---------- 启动时序（§5） ---------- */
  function onReady(fn) {
    if (document.readyState === "interactive" || document.readyState === "complete") fn();
    else document.addEventListener("DOMContentLoaded", function () { fn(); }, { once: true });
  }
  dvh.ready = new Promise(function (res) { onReady(res); });

  store.ready.then(function () {
    var cached = store.get("index");
    var indexReady;
    if (cached && applyIndex(cached)) indexReady = Promise.resolve(cached);
    else indexReady = fetchIndex().then(function (idx) {
      if (!applyIndex(idx)) throw new Error("索引无效");
      store.set("index", idx);
      return idx;
    }).catch(function (e) {
      onReady(function () { dvh.notify("dvh", { ok: false, detail: "索引加载失败 " + String((e && e.message) || e), hold: 6000 }); });
      return null;
    });

    indexReady.then(function (idx) {
      if (!idx) { onReady(drawLauncher); return; }
      /* early libs */
      loader.lib("notify").catch(function () {});
      loader.lib("storage").catch(function () {});
      loader.lib("hooks").catch(function () {});
      loader.lib("viewport").then(function (v) {
        if (ui.launcher && v.anchor) { try { v.anchor(ui.launcher); } catch (e) {} }
      }).catch(function () {});
      /* resident + enabled：缓存优先，doc-start 同步 eval */
      registry.list().forEach(function (m) {
        if (effectiveMode(m.id) === "resident" && isEnabled(m.id) && !(env.hostless && isHostDep(m))) {
          loader.load(m.id).catch(function () {});
        }
      });
      onReady(function () {
        /* 无宿主：页面内嵌索引兜底 */
        if (env.hostless && window.__DVH_INDEX__ && !store.get("index")) {
          if (applyIndex(window.__DVH_INDEX__)) store.set("index", window.__DVH_INDEX__);
        }
        drawLauncher();
        /* hot + enabled + autoInject：document-end 热注入 */
        if (!env.hostless) {
          registry.list().forEach(function (m) {
            if (effectiveMode(m.id) === "hot" && m.autoInject === true && isEnabled(m.id)) {
              loader.load(m.id).catch(function () {});
            }
          });
        }
      });
      /* 后台 4s 检查更新 */
      setTimeout(function () { checkUpdate(false); }, CFG.updateDelay);
    });
    regMenus();
  });
})();