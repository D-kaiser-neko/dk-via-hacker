/* modules/图片拦截替换 intercept（手册 §10.1，M1）
 * 默认 = 反应式 sweep + MO，不装侵入钩子；proactive 钩子矩阵降为 opt-in resident。
 * 原子替换：先预载新图，就绪后一次性赋值，无空白中间态；失败保留原图 + 节流通知 + 标记坏规则。
 * 原→新映射经 bus/store 暴露供 grab；记录已改节点 → restore() 可回退。
 */
(function () {
  "use strict";
  var dvh = window.dvh; if (!dvh) return;

  var SKIP_SCHEME = /^(data|blob|about|javascript):/i;
  var TIMERS = [300, 800, 2500, 6000, 12000];
  var SWEEP_DEBOUNCE = 200;
  var LAZY_ATTRS = ["src", "data-src", "data-original", "data-lazy-src"];
  var SRCSET_ATTRS = ["srcset", "data-srcset"];

  /* ---- 纯核心（可单测） ---- */
  function escRe(s) { return String(s).replace(/[.*+?^${}()|[\]\\]/g, "\\$&"); }
  var core = {
    escRe: escRe,
    absUrl: function (u, base) {
      if (!u || SKIP_SCHEME.test(u)) return u;
      try { return new URL(u, base).href; } catch (e) { return u; }
    },
    /* 规则文本：`A to B` 行，# 注释 */
    parseRules: function (text) {
      var out = [];
      String(text || "").split(/\r?\n/).forEach(function (line) {
        line = line.trim();
        if (!line || line.charAt(0) === "#") return;
        var i = line.indexOf(" to ");
        if (i < 0) return;
        var src = line.slice(0, i).trim(), dst = line.slice(i + 4).trim();
        if (src && dst) out.push({ src: src, dst: dst });
      });
      return out;
    },
    /* 三匹配：精确 / * 通配 / /regex/ */
    compile: function (list) {
      return list.map(function (r) {
        var m = /^\/(.+)\/([a-z]*)$/.exec(r.src);
        if (m) {
          try { return { src: r.src, dst: r.dst, kind: "regex", re: new RegExp(m[1], m[2]) }; }
          catch (e) { return null; }
        }
        if (r.src.indexOf("*") >= 0) {
          var pat = r.src.split("*").map(escRe).join(".*");
          try { return { src: r.src, dst: r.dst, kind: "wild", re: new RegExp("^" + pat + "$") }; }
          catch (e) { return null; }
        }
        return { src: r.src, dst: r.dst, kind: "exact" };
      }).filter(Boolean);
    },
    matchUrl: function (url, rules, base) {
      if (!url || SKIP_SCHEME.test(url) || url.charAt(0) === "#") return null;
      var abs = core.absUrl(url, base);
      for (var i = 0; i < rules.length; i++) {
        var r = rules[i];
        if (r.kind === "exact") {
          if (url === r.src || abs === core.absUrl(r.src, base)) return r.dst;
        } else if (r.re.test(abs) || r.re.test(url)) {
          return r.dst;
        }
      }
      return null;
    }
  };

  /* ---- 状态 ---- */
  var st = {
    active: false,
    rules: [],
    cache: new Map(),
    preloads: new Map(),
    pending: new WeakMap(),
    orig: new WeakMap(),
    ruleOrig: new WeakMap(),
    changed: [],
    map: new Map(),
    hitsTotal: 0,
    bad: new Set(),
    mo: null,
    timers: [],
    marker: 0,
    ovMap: new Map(),
    crossCss: [],
    sheetCache: new Set(),
    extraEl: null
  };
  var cfg = {};
  var lastFail = 0;
  var mapPersistTimer = null;

  function absUrl(u) { return core.absUrl(u, location.href); }
  function isUi(el) { return dvh.tools ? dvh.tools.isUiNode(el) : false; }
  function short(u) { return dvh.tools ? dvh.tools.shortUrl(u, 64) : String(u).slice(0, 64); }
  function extOf(u) {
    try { var m = /\.([a-z0-9]+)$/i.exec(new URL(u, location.href).pathname); return m ? m[1].toLowerCase() : ""; }
    catch (e) { return ""; }
  }
  function bust(u) { return u + (u.indexOf("?") >= 0 ? "&" : "?") + "_=" + Date.now(); }

  /* ---- 规则 ---- */
  function currentRulesText() {
    var doms = cfg.domains || {};
    var h = location.hostname;
    for (var k in doms) {
      if (h === k || h.slice(-(k.length + 1)) === "." + k) return doms[k];
    }
    return dvh.store.get("rules:intercept", "");
  }
  function compileRules() {
    st.rules = core.compile(core.parseRules(currentRulesText()));
    st.cache.clear();
    st.bad.clear();
  }
  function mapUrl(url) {
    if (!url) return null;
    if (st.cache.has(url)) return st.cache.get(url);
    var dst = core.matchUrl(url, st.rules, location.href);
    if (dst && core.absUrl(dst, location.href) === absUrl(url)) {
      dst = cfg.sameUrlRefresh ? bust(dst) : null;
    }
    st.cache.set(url, dst);
    return dst;
  }
  function mapCssFn(raw, abs) { return mapUrl(abs) || mapUrl(raw); }

  /* ---- 原子预载 ---- */
  function preload(url) {
    if (st.preloads.has(url)) return st.preloads.get(url);
    var p = new Promise(function (res, rej) {
      var im = new Image();
      var to = setTimeout(function () { rej(new Error("预载超时")); }, 15000);
      im.onload = function () {
        clearTimeout(to);
        if (im.decode) im.decode().then(res, res); else res();
      };
      im.onerror = function () { clearTimeout(to); rej(new Error("加载失败")); };
      im.src = url;
    });
    st.preloads.set(url, p);
    p.catch(function () { st.preloads.delete(url); });
    return p;
  }
  function failRule(url) {
    st.bad.add(url);
    var now = Date.now();
    if (now - lastFail > 4000) {
      lastFail = now;
      dvh.notify("图片拦截替换", { ok: false, detail: "替换失败，保留原图 " + short(url), hold: 3000 });
    }
  }
  function hit(from, to) {
    st.hitsTotal++;
    st.map.set(absUrl(String(from)), to);
    dvh.bus.emit("intercept:hit", { from: from, to: to });
    clearTimeout(mapPersistTimer);
    mapPersistTimer = setTimeout(function () {
      var arr = Array.from(st.map.entries());
      dvh.store.set("map:intercept", arr);
      dvh.bus.emit("intercept:map", { map: arr });
    }, 600);
  }

  /* ---- 记录 / 还原 ---- */
  function remember(el, attr) {
    var o = st.orig.get(el);
    if (!o) { o = {}; st.orig.set(el, o); }
    if (attr in o) return;
    o[attr] = el.getAttribute(attr);
    st.changed.push({ t: "attr", el: el, attr: attr, old: o[attr] });
  }
  function rememberRule(r) {
    if (st.ruleOrig.has(r)) return;
    var old = r.style.cssText;
    st.ruleOrig.set(r, old);
    st.changed.push({ t: "cssText", rule: r, old: old });
  }
  function restore() {
    st.changed.slice().reverse().forEach(function (c) {
      try {
        if (c.t === "attr") {
          if (c.old == null) c.el.removeAttribute(c.attr);
          else c.el.setAttribute(c.attr, c.old);
        } else if (c.t === "cssText") {
          c.rule.style.cssText = c.old;
        } else if (c.t === "marker") {
          c.el.removeAttribute("data-dvh-x");
        }
      } catch (e) {}
    });
    st.changed = [];
    st.orig = new WeakMap();
    st.ruleOrig = new WeakMap();
    st.pending = new WeakMap();
    st.ovMap.clear();
    st.crossCss = [];
    st.sheetCache.clear();
    st.map.clear();
    st.cache.clear();
    rebuildOverride(); rebuildCross();
    dvh.store.set("map:intercept", []);
    dvh.bus.emit("intercept:map", { map: [] });
  }

  /* ---- 替换动作 ---- */
  function swapAttr(el, attr, newUrl, fromUrl) {
    if (el.getAttribute(attr) === newUrl) return;
    var pend = st.pending.get(el) || {};
    if (pend[attr] === newUrl) return;
    pend[attr] = newUrl; st.pending.set(el, pend);
    preload(newUrl).then(function () {
      if (!st.active || !el.isConnected) return;
      if (el.getAttribute(attr) === newUrl) return;
      remember(el, attr);
      el.setAttribute(attr, newUrl);
      if (el.tagName === "SOURCE" && attr === "src" && extOf(fromUrl) !== extOf(newUrl))
        el.removeAttribute("type");
      hit(fromUrl, newUrl);
    }).catch(function () { failRule(newUrl); });
  }
  function swapSrcset(el, attr) {
    var s = el.getAttribute(attr);
    if (!s || !dvh.links) return;
    var mapped = dvh.links.mapSrcset(s, mapUrl);
    if (!mapped) return;
    if (el.getAttribute(attr) === mapped) return;
    var pend = st.pending.get(el) || {};
    if (pend[attr] === mapped) return;
    pend[attr] = mapped; st.pending.set(el, pend);
    var best = dvh.links.bestSrcset(mapped);
    var apply = function () {
      if (!st.active || !el.isConnected) return;
      if (el.getAttribute(attr) === mapped) return;
      remember(el, attr);
      el.setAttribute(attr, mapped);
      hit(s, mapped);
    };
    if (best) preload(best).then(apply).catch(function () { failRule(best); });
    else apply();
  }
  function fixImgLike(el) {
    if (isUi(el)) return;
    LAZY_ATTRS.forEach(function (a) {
      var v = el.getAttribute(a);
      if (!v) return;
      var m = mapUrl(v);
      if (m) swapAttr(el, a, m, v);
    });
    SRCSET_ATTRS.forEach(function (a) { if (el.getAttribute(a)) swapSrcset(el, a); });
  }
  function fixStyleAttr(el) {
    if (isUi(el)) return;
    var css = el.getAttribute("style");
    if (!css || css.indexOf("url(") < 0) return;
    var mapped = dvh.styles.mapCss(css, mapCssFn, location.href);
    if (mapped === css) return;
    var first = dvh.styles.firstUrl(mapped);
    var apply = function () {
      if (!st.active || !el.isConnected) return;
      if (el.getAttribute("style") === mapped) return;
      remember(el, "style");
      el.style.cssText = mapped;
      for (var i = 0; i < el.style.length; i++) {
        var p = el.style[i], v = el.style.getPropertyValue(p);
        if (v.indexOf("url(") >= 0) el.style.setProperty(p, v, "important");
      }
      hit(css, mapped);
    };
    if (first) preload(first).then(apply).catch(function () { failRule(first); });
    else apply();
  }

  /* ---- 样式表：scanRules 顺序 = rule.style cssText → styleSheet(@import) → cssRules(嵌套) ---- */
  function applyRuleCss(r, mapped) {
    var first = dvh.styles.firstUrl(mapped);
    var apply = function () {
      if (!st.active) return;
      if (r.style.cssText === mapped) return;
      rememberRule(r);
      r.style.cssText = mapped;
      hit("css-rule", mapped);
    };
    if (first) preload(first).then(apply).catch(function () { failRule(first); });
    else apply();
  }
  function scanRules(rules, base) {
    for (var i = 0; i < rules.length; i++) {
      var r = rules[i];
      if (r.style && r.style.cssText && r.style.cssText.indexOf("url(") >= 0) {
        var mapped = dvh.styles.mapCss(r.style.cssText, mapCssFn, base);
        if (mapped !== r.style.cssText) applyRuleCss(r, mapped);
      }
      if (r.styleSheet) {
        try { scanSheet(r.styleSheet, r.href ? dvh.styles.cssBase(r.href) : base); } catch (e) {}
      }
      if (r.cssRules && r.cssRules.length) scanRules(r.cssRules, base);
    }
  }
  function scanSheet(sheet, base) {
    var rules;
    try { rules = sheet.cssRules; }
    catch (e) { crossOriginSheet(sheet); return; }
    if (rules) scanRules(rules, base);
  }
  /* 跨域样式表：重取文本 → 改写 → 注入覆盖（层叠后来居上） */
  function crossOriginSheet(sheet) {
    if (!sheet.href || !st.rules.length || st.sheetCache.has(sheet.href)) return;
    st.sheetCache.add(sheet.href);
    var url = sheet.href;
    dvh.transport.gmText(url, 8000)
      .catch(function () { return dvh.transport.fetchText(url, 8000); })
      .then(function (txt) {
        var mapped = dvh.styles.mapCss(txt, mapCssFn, dvh.styles.cssBase(url));
        if (mapped !== txt && st.active) {
          st.crossCss.push(mapped);
          rebuildCross();
          hit(url, "mapped-sheet");
        }
      }).catch(function () {});
  }
  function rebuildCross() {
    if (dvh.styles) dvh.styles.injectStyle(st.crossCss.join("\n"), "DVH_INTERCEPT_CROSS");
  }

  /* ---- 计算样式 sweep（含 ::before/::after，注入规则覆盖） ---- */
  function addOverride(el, ps, prop, mapped) {
    var n = el.getAttribute("data-dvh-x");
    if (!n) {
      n = String(++st.marker);
      el.setAttribute("data-dvh-x", n);
      st.changed.push({ t: "marker", el: el });
    }
    var sel = '[data-dvh-x="' + n + '"]' + (ps || "");
    var key = sel + "|" + prop;
    if (st.ovMap.get(key) === mapped) return;
    st.ovMap.set(key, sel + "{" + prop + ":" + mapped + " !important}");
    rebuildOverride();
    hit("computed", mapped);
  }
  function rebuildOverride() {
    if (dvh.styles) dvh.styles.injectStyle(Array.from(st.ovMap.values()).join("\n"), "DVH_INTERCEPT_OV");
  }
  function sweepComputed() {
    if (!st.active || !st.rules.length || !document.body) return;
    var els = document.querySelectorAll("body *");
    var n = Math.min(els.length, 5000);
    for (var i = 0; i < n; i++) {
      var el = els[i];
      var tag = el.tagName;
      if (isUi(el) || tag === "IFRAME" || tag === "SCRIPT" || tag === "STYLE" || tag === "LINK" || tag === "META") continue;
      [null, "::before", "::after"].forEach(function (ps) {
        dvh.styles.bgUrls(el, ps).forEach(function (f) {
          var mapped = dvh.styles.mapCss(f.value, mapCssFn, location.href);
          if (mapped !== f.value) addOverride(el, ps, f.prop, mapped);
        });
      });
    }
  }

  /* ---- 发现 sweep ---- */
  function q(sel) { try { return document.querySelectorAll(sel); } catch (e) { return []; } }
  function sweep() {
    if (!st.active || !st.rules.length || !document.body) return;
    q("img,source,input[type=image]").forEach(fixImgLike);
    q("video,audio").forEach(function (el) {
      if (isUi(el)) return;
      var v = el.getAttribute("poster");
      if (v) { var m = mapUrl(v); if (m) swapAttr(el, "poster", m, v); }
    });
    q("image,use,feImage").forEach(function (el) {
      if (isUi(el)) return;
      ["href", "xlink:href"].forEach(function (a) {
        var v = el.getAttribute(a);
        if (!v || v.charAt(0) === "#") return;
        var m = mapUrl(v);
        if (m) { remember(el, a); el.setAttribute(a, m); hit(v, m); }
      });
    });
    q("link[rel~='icon'],link[rel~='apple-touch-icon'],link[rel='preload'][as='image'],link[rel='image_src']").forEach(function (el) {
      if (isUi(el)) return;
      var v = el.getAttribute("href");
      if (!v) return;
      var m = mapUrl(v);
      if (m && el.getAttribute("href") !== m) { remember(el, "href"); el.setAttribute("href", m); hit(v, m); }
    });
    q("[style]").forEach(fixStyleAttr);
    try {
      Array.prototype.forEach.call(document.styleSheets, function (s) {
        scanSheet(s, s.href ? dvh.styles.cssBase(s.href) : location.href);
      });
    } catch (e) {}
    try {
      (document.adoptedStyleSheets || []).forEach(function (s) { scanSheet(s, location.href); });
    } catch (e) {}
  }

  /* ---- MO + timers ---- */
  function startMO() {
    if (st.mo || !dvh.tools) return;
    st.mo = dvh.tools.moFactory(function () { sweep(); }, { debounceMs: SWEEP_DEBOUNCE });
    st.mo.start(document.documentElement);
  }
  function scheduleTimers() {
    clearTimers();
    TIMERS.forEach(function (t) {
      st.timers.push(setTimeout(function () { sweep(); sweepComputed(); }, t));
    });
  }
  function clearTimers() {
    st.timers.forEach(clearTimeout);
    st.timers = [];
  }

  /* ---- 同 URL 强制刷新 / refresh(matcher) ---- */
  function refresh(matcher) {
    var test = function (u) {
      if (!matcher) return true;
      if (matcher instanceof RegExp) return matcher.test(u);
      return String(u).indexOf(String(matcher)) >= 0;
    };
    var n = 0;
    st.changed.slice().forEach(function (c) {
      if (c.t !== "attr" || c.old == null) return;
      var from = absUrl(c.old);
      var dst = core.matchUrl(from, st.rules, location.href);
      if (!dst || !test(from)) return;
      var target = bust(dst);
      if (cfg.refreshMode === "blob") {
        fetch(dst, { cache: "reload" }).then(function (r) { return r.blob(); })
          .then(function (b) { c.el.setAttribute(c.attr, URL.createObjectURL(b)); })
          .catch(function () { c.el.setAttribute(c.attr, target); });
      } else {
        c.el.setAttribute(c.attr, target);
      }
      n++;
    });
    st.cache.clear();
    sweep();
    dvh.notify("图片拦截替换", { ok: true, detail: "已刷新 " + n + " 处", hold: 3000 });
    return n;
  }

  /* ---- EXTRA_CSS ---- */
  function injectExtra() {
    var css = cfg.extraCss || "";
    if (!css) {
      if (st.extraEl && st.extraEl.parentNode) st.extraEl.parentNode.removeChild(st.extraEl);
      st.extraEl = null;
      return;
    }
    st.extraEl = dvh.styles.injectStyle(css, "DVH_INTERCEPT_EXTRA");
  }

  /* ---- opt-in resident 钩子矩阵（v0.4 全量；幂等；停用=透传，不卸原型） ---- */
  function installMatrix() {
    var H = dvh.hooks; if (!H) return;
    var URL_ATTRS = ["src", "srcset", "href", "xlink:href", "poster",
      "data-src", "data-original", "data-lazy-src", "data-srcset"];
    function mapAttrValue(name, v) {
      if (!st.active || typeof v !== "string") return v;
      var n = String(name).toLowerCase();
      if (URL_ATTRS.indexOf(n) < 0) return v;
      if (n === "srcset" || n === "data-srcset") {
        var ms = dvh.links.mapSrcset(v, mapUrl);
        return ms || v;
      }
      return mapUrl(v) || v;
    }
    H.register("intercept:setAttribute", function () {
      var o = Element.prototype.setAttribute;
      Element.prototype.setAttribute = function (n, v) { return o.call(this, n, mapAttrValue(n, v)); };
    });
    H.register("intercept:setAttributeNS", function () {
      var o = Element.prototype.setAttributeNS;
      Element.prototype.setAttributeNS = function (ns, n, v) { return o.call(this, ns, n, mapAttrValue(n, v)); };
    });
    H.register("intercept:props", function () {
      var mp = function (v) { return mapAttrValue("src", v); };
      var ms = function (v) { return mapAttrValue("srcset", v); };
      if (window.HTMLImageElement) {
        H.hookProp(HTMLImageElement.prototype, "src", mp);
        H.hookProp(HTMLImageElement.prototype, "srcset", ms);
      }
      if (window.HTMLSourceElement) {
        H.hookProp(HTMLSourceElement.prototype, "src", mp);
        H.hookProp(HTMLSourceElement.prototype, "srcset", ms);
      }
      if (window.HTMLLinkElement)
        H.hookProp(HTMLLinkElement.prototype, "href", function (v) { return mapAttrValue("href", v); });
      if (window.HTMLVideoElement)
        H.hookProp(HTMLVideoElement.prototype, "poster", mp);
    });
    H.register("intercept:cssom", function () {
      var mapText = function (v) {
        return (st.active && typeof v === "string" && v.indexOf("url(") >= 0)
          ? dvh.styles.mapCss(v, mapCssFn, location.href) : v;
      };
      var sp = CSSStyleDeclaration.prototype.setProperty;
      CSSStyleDeclaration.prototype.setProperty = function (p, v, pr) { return sp.call(this, p, mapText(v), pr); };
      var d = Object.getOwnPropertyDescriptor(CSSStyleDeclaration.prototype, "cssText");
      if (d && d.set) {
        Object.defineProperty(CSSStyleDeclaration.prototype, "cssText", {
          configurable: true, get: d.get,
          set: function (v) { return d.set.call(this, mapText(v)); }
        });
      }
      var ir = CSSStyleSheet.prototype.insertRule;
      CSSStyleSheet.prototype.insertRule = function (t, i) { return ir.call(this, mapText(t), i); };
      var rs = CSSStyleSheet.prototype.replaceSync;
      if (rs) CSSStyleSheet.prototype.replaceSync = function (t) { return rs.call(this, mapText(t)); };
      var rp = CSSStyleSheet.prototype.replace;
      if (rp) CSSStyleSheet.prototype.replace = function (t) { return rp.call(this, mapText(t)); };
    });
    H.register("intercept:fetch", function () {
      var of = window.fetch;
      window.fetch = function (input, init) {
        try {
          if (st.active && typeof input === "string") {
            var m = mapUrl(input); if (m) input = m;
          } else if (st.active && input && input.url) {
            var m2 = mapUrl(input.url); if (m2) input = new Request(m2, input);
          }
        } catch (e) {}
        return of.call(this, input, init);
      };
    });
    H.register("intercept:xhr", function () {
      var oo = XMLHttpRequest.prototype.open;
      XMLHttpRequest.prototype.open = function (m, u) {
        if (st.active && typeof u === "string") { var mm = mapUrl(u); if (mm) u = mm; }
        return oo.apply(this, [m, u].concat(Array.prototype.slice.call(arguments, 2)));
      };
    });
  }

  /* ---- 生命周期 ---- */
  function start() {
    compileRules();
    injectExtra();
    startMO();
    sweep();
    scheduleTimers();
  }
  function stop() {
    st.active = false;
    if (st.mo) { st.mo.stop(); st.mo = null; }
    clearTimers();
    restore();
    if (st.extraEl && st.extraEl.parentNode) st.extraEl.parentNode.removeChild(st.extraEl);
    st.extraEl = null;
  }
  function setRules(text) {
    dvh.store.set("rules:intercept", text);
    compileRules();
    sweep();
    sweepComputed();
    dvh.notify("图片拦截替换", { ok: true, detail: "规则已应用 " + st.rules.length + " 条", hold: 3000 });
  }
  function expose() {
    dvh.intercept = {
      core: core, state: st,
      refresh: refresh, restore: restore, setRules: setRules,
      map: st.map,
      rules: function () { return st.rules; },
      hits: function () { return st.hitsTotal; }
    };
  }

  var impl = {
    init: function (ctx) {
      return Promise.all([ctx.lib("tools"), ctx.lib("links"), ctx.lib("styles"), ctx.lib("hooks")])
        .then(function () {
          cfg = ctx.cfg.all();
          st.active = true;
          if (dvh.effectiveMode("intercept") === "resident" && cfg.proactive !== false) installMatrix();
          dvh.bus.on("intercept:rules", function () { compileRules(); sweep(); sweepComputed(); });
          dvh.bus.on("intercept:restore", function () {
            restore();
            dvh.notify("图片拦截替换", { ok: true, detail: "已还原本页改动", hold: 3000 });
          });
          dvh.bus.on("intercept:refresh", function (e) { refresh(e && e.matcher); });
          dvh.bus.on("intercept:extra", function () { cfg = ctx.cfg.all(); injectExtra(); });
          expose();
          start();
          return dvh.ready.then(function () { sweep(); sweepComputed(); });
        });
    },
    enable: function () {
      if (st.active) return;
      st.active = true;
      cfg = dvh.store.get("cfg:intercept", {}) || {};
      start();
    },
    disable: function () { stop(); },
    core: core,
    _state: st
  };
  dvh.registry.register("intercept", impl);
})();