/* _lib/样式 — css url() 提取/改写、计算背景读、注 style。来源：拦截 URL_RE/mapCss/cssBase；抓取 bgUrls/injectStyle。 */
(function () {
  'use strict';
  var dvh = window.dvh;
  dvh.registry.register({
    id: '_css', internal: true, __impl: true,
    init: function () {
      var URL_RE = /url\(\s*(['"]?)([^'")]+?)\1\s*\)/gi;
      var css = {
        URL_RE: URL_RE,
        /* 改写 css 文本中的 url(...)；mapFn(u,base)→新 URL 或原值 */
        mapCss: function (v, base, mapFn) {
          if (typeof v !== 'string' || !/url\(/i.test(v)) return v;
          return v.replace(URL_RE, function (m, q, u) {
            var t = u.trim();
            var n = mapFn(t, base);
            return n === t ? m : 'url("' + n.replace(/\\/g, '\\\\').replace(/"/g, '\\"') + '")';
          });
        },
        cssBase: function (decl) {
          try {
            return (decl.parentRule && decl.parentRule.parentStyleSheet &&
              decl.parentRule.parentStyleSheet.href) || location.href;
          } catch (e) { return location.href; }
        },
        /* 读计算背景（含伪元素）里的 url 列表 */
        bgUrls: function (node, pseudo) {
          var cs;
          try { cs = getComputedStyle(node, pseudo || null); } catch (e) { return []; }
          var v = cs.backgroundImage;
          if (!v || v === 'none' || v.indexOf('url(') < 0) return [];
          var out = [], re = /url\(\s*(['"]?)(.*?)\1\s*\)/g, m;
          while ((m = re.exec(v))) if (m[2]) out.push(m[2]);
          return out;
        },
        injectStyle: function (id, cssText) {
          var exist = document.getElementById(id);
          if (exist) { exist.textContent = cssText; return exist; }
          var s = document.createElement('style');
          s.id = id;
          s.textContent = cssText;
          (document.head || document.documentElement).appendChild(s);
          return s;
        }
      };
      dvh.css = css;
    }
  });
})();
