/* _lib/样式：css url 提取/改写/计算背景/注 style（手册 §9/§18；来源 mapCss/cssBase/bgUrls） */
(function () {
  "use strict";
  var dvh = window.dvh; if (!dvh) return;

  var URL_RE_SRC = "url\\(\\s*(['\"]?)([^'\")]+?)\\1\\s*\\)";
  function urlRe() { return new RegExp(URL_RE_SRC, "gi"); }
  var SKIP = /^(data|blob|about|javascript):/i;

  function absUrl(u, base) {
    if (dvh.links && dvh.links.absUrl) return dvh.links.absUrl(u, base);
    try { return new URL(u, base || location.href).href; } catch (e) { return u; }
  }
  function cssBase(href) {
    try { return new URL(".", href).href; } catch (e) { return typeof location !== "undefined" ? location.href : ""; }
  }
  /* mapCss(css, fn, base)：fn(rawUrl, absUrl) → newUrl|null；保留引号风格 */
  function mapCss(css, fn, base) {
    return String(css == null ? "" : css).replace(urlRe(), function (m, q, u) {
      if (SKIP.test(u)) return m;
      var nu = fn(u, absUrl(u, base));
      if (!nu || nu === u) return m;
      var qq = q || '"';
      return "url(" + qq + nu + qq + ")";
    });
  }
  function cssUrls(css) {
    var out = [], re = urlRe(), m;
    while ((m = re.exec(String(css || "")))) { if (!SKIP.test(m[2])) out.push(m[2]); }
    return out;
  }
  function firstUrl(css) {
    var re = urlRe(), m = re.exec(String(css || ""));
    return m && !SKIP.test(m[2]) ? m[2] : null;
  }
  /* 计算背景：background-image/list-style-image/border-image-source/content */
  var BG_PROPS = ["background-image", "list-style-image", "border-image-source", "content"];
  function bgUrls(el, pseudo) {
    var out = [];
    try {
      var cs = getComputedStyle(el, pseudo || null);
      BG_PROPS.forEach(function (p) {
        var v = cs.getPropertyValue(p);
        if (v && v.indexOf("url(") >= 0) cssUrls(v).forEach(function (u) { out.push({ prop: p, url: u, value: v }); });
      });
    } catch (e) {}
    return out;
  }
  function injectStyle(css, id) {
    var el = id ? document.getElementById(id) : null;
    if (!el) {
      el = document.createElement("style");
      if (id) el.id = id;
      (document.head || document.documentElement).appendChild(el);
    }
    el.textContent = css;
    return el;
  }

  var impl = {
    init: function () {},
    URL_RE: urlRe(), urlRe: urlRe, mapCss: mapCss, cssBase: cssBase,
    cssUrls: cssUrls, firstUrl: firstUrl, bgUrls: bgUrls, BG_PROPS: BG_PROPS, injectStyle: injectStyle
  };
  dvh.styles = impl;
  dvh.registry.register("_styles", impl);
})();