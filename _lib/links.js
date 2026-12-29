/* _lib/链接：srcset 分词/选优/改写/归一（手册 §9；来源 bestSrcset/mapSrcset/absUrl） */
(function () {
  "use strict";
  var dvh = window.dvh; if (!dvh) return;

  var SKIP = /^(data|blob|about|javascript):/i;

  function absUrl(u, base) {
    if (!u) return u;
    if (SKIP.test(u)) return u;
    try { return new URL(u, base || (typeof location !== "undefined" ? location.href : undefined)).href; }
    catch (e) { return u; }
  }
  /* srcset 分词：URL 可含逗号；描述符 w/x/h */
  function parseSrcset(s) {
    var out = [], i = 0, n = (s = String(s || "")).length;
    while (i < n) {
      while (i < n && /[\s,]/.test(s[i])) i++;
      if (i >= n) break;
      var start = i;
      while (i < n && !/\s/.test(s[i])) i++;
      var url = s.slice(start, i);
      var trailing = /,$/.test(url);
      url = url.replace(/,+$/, "");
      var desc = "";
      if (!trailing) {
        var ds = i;
        while (i < n && s[i] !== ",") i++;
        desc = s.slice(ds, i).trim();
        if (i < n && s[i] === ",") i++;
      }
      if (url) out.push({ url: url, desc: desc });
    }
    return out;
  }
  function descScore(d) {
    var m = /([\d.]+)\s*([wxh])/.exec(d || "");
    if (!m) return 1;
    var v = parseFloat(m[1]) || 1;
    return m[2] === "w" ? v / 1000 : v;
  }
  function bestSrcset(s) {
    var list = parseSrcset(s);
    if (!list.length) return null;
    var best = list[0];
    list.forEach(function (c) { if (descScore(c.desc) > descScore(best.desc)) best = c; });
    return best.url;
  }
  /* mapSrcset：逐候选改写；无变化返回 null */
  function mapSrcset(s, fn) {
    var list = parseSrcset(s);
    if (!list.length) return null;
    var changed = false;
    var parts = list.map(function (c) {
      var nu = fn(c.url);
      if (nu && nu !== c.url) { changed = true; return nu + (c.desc ? " " + c.desc : ""); }
      return c.url + (c.desc ? " " + c.desc : "");
    });
    return changed ? parts.join(", ") : null;
  }

  var impl = {
    init: function () {},
    SKIP: SKIP, absUrl: absUrl, parseSrcset: parseSrcset, bestSrcset: bestSrcset, mapSrcset: mapSrcset
  };
  dvh.links = impl;
  dvh.registry.register("_links", impl);
})();