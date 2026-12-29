/* _lib/工具：utils + 防抖 MO 工厂（手册 §9；来源 抓取§0+MO） */
(function () {
  "use strict";
  var dvh = window.dvh; if (!dvh) return;

  function debounce(fn, ms) {
    var t = null;
    return function () {
      var a = arguments, self = this;
      clearTimeout(t);
      t = setTimeout(function () { fn.apply(self, a); }, ms);
    };
  }
  function throttle(fn, ms) {
    var last = 0, timer = null, lastArgs = null;
    return function () {
      var now = Date.now();
      lastArgs = arguments;
      if (now - last >= ms) { last = now; fn.apply(this, lastArgs); }
      else if (!timer) {
        var self = this;
        timer = setTimeout(function () { timer = null; last = Date.now(); fn.apply(self, lastArgs); }, ms - (now - last));
      }
    };
  }
  function isUiNode(n) {
    var el = n && (n.nodeType === 1 ? n : n.parentElement);
    while (el) {
      if (el.tagName === "IFRAME") return true;
      var id = el.id || "";
      if (id === "SIR" || id.indexOf("DVH") === 0) return true;
      el = el.parentElement;
    }
    return false;
  }
  /* 防抖 MO 工厂：默认 200ms，attributeFilter+childList，跳过 UI 根 */
  function moFactory(cb, opts) {
    opts = opts || {};
    var ms = opts.debounceMs == null ? 200 : opts.debounceMs;
    var fire = debounce(function (muts) { cb(muts); }, ms);
    var mo = new MutationObserver(function (muts) {
      var relevant = muts.filter(function (m) { return !isUiNode(m.target); });
      if (relevant.length) fire(relevant);
    });
    return {
      mo: mo,
      start: function (target) {
        mo.observe(target || document.documentElement, {
          childList: true, subtree: true, attributes: true,
          attributeFilter: opts.attrs || ["src", "srcset", "style", "href", "xlink:href", "poster",
            "data-src", "data-original", "data-lazy-src", "data-srcset", "type"]
        });
      },
      stop: function () { mo.disconnect(); }
    };
  }
  function esc(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }
  function sleep(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }
  function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }
  function pad(n, w) { var s = String(n); while (s.length < w) s = "0" + s; return s; }
  function fmtBytes(n) {
    if (n == null || isNaN(n)) return "?";
    if (n < 1024) return n + "B";
    if (n < 1048576) return (n / 1024).toFixed(1) + "K";
    return (n / 1048576).toFixed(2) + "M";
  }
  var uidN = 0;
  function uid(p) { return (p || "dvh") + "_" + (++uidN) + "_" + Date.now().toString(36); }
  function shortUrl(u, n) {
    u = String(u || "");
    n = n || 60;
    return u.length > n ? u.slice(0, n - 1) + "…" : u;
  }

  var impl = {
    init: function () {},
    debounce: debounce, throttle: throttle, isUiNode: isUiNode, moFactory: moFactory,
    esc: esc, sleep: sleep, clamp: clamp, pad: pad, fmtBytes: fmtBytes, uid: uid, shortUrl: shortUrl
  };
  dvh.tools = impl;
  dvh.registry.register("_tools", impl);
})();