/* _lib/视口：fixed 自愈 + 滚动同步（手册 §9；来源 抓取§1）
 * 外层 UI 元素（启动钮/通知容器/视图 iframe）锚定自愈：被宿主移除则重挂，样式被覆盖则重刷。
 */
(function () {
  "use strict";
  var dvh = window.dvh; if (!dvh) return;

  function anchor(el, opts) {
    opts = opts || {};
    var css = el.style.cssText;
    var dead = false;
    function host() { return document.body || document.documentElement; }
    function heal() {
      if (dead) return;
      var h = host();
      if (!h) return;
      if (!el.isConnected) { try { h.appendChild(el); } catch (e) {} }
      if (el.style.cssText !== css && opts.keepCss !== false) el.style.cssText = css;
    }
    var mo = new MutationObserver(function () { if (!el.isConnected) heal(); });
    try { mo.observe(document.documentElement, { childList: true, subtree: true }); } catch (e) {}
    var iv = setInterval(heal, 2000);
    function sync() {
      if (dead || !opts.bottom) return;
      var vv = window.visualViewport;
      var off = vv ? Math.max(0, (window.innerHeight - vv.height - vv.offsetTop)) : 0;
      el.style.setProperty("bottom", "calc(" + opts.bottom + " + " + off + "px)", "important");
    }
    if (opts.bottom) {
      try {
        window.addEventListener("scroll", sync, { passive: true });
        window.addEventListener("resize", sync, { passive: true });
        if (window.visualViewport) {
          visualViewport.addEventListener("scroll", sync);
          visualViewport.addEventListener("resize", sync);
        }
      } catch (e) {}
    }
    heal();
    return {
      destroy: function () {
        dead = true; mo.disconnect(); clearInterval(iv);
        try {
          window.removeEventListener("scroll", sync);
          window.removeEventListener("resize", sync);
          if (window.visualViewport) {
            visualViewport.removeEventListener("scroll", sync);
            visualViewport.removeEventListener("resize", sync);
          }
        } catch (e) {}
      },
      heal: heal
    };
  }

  var impl = { init: function () {}, anchor: anchor };
  dvh.viewport = impl;
  dvh.registry.register("_viewport", impl);
})();