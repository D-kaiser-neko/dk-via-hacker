/* _lib/工具 — DOM/字符串工具 + 防抖 MO 工厂。来源：抓取§0 + 两份 MO。 */
(function () {
  'use strict';
  var dvh = window.dvh;
  dvh.registry.register({
    id: '_utils', internal: true, __impl: true,
    init: function () {
      var util = {
        clamp: function (v, a, b) { return Math.max(a, Math.min(b, v)); },
        el: function (sel, root) { return (root || document).querySelector(sel); },
        els: function (sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); },
        scrollX: function () { return window.pageXOffset || document.documentElement.scrollLeft || 0; },
        scrollY: function () { return window.pageYOffset || document.documentElement.scrollTop || 0; },
        buzz: function (ms) { try { navigator.vibrate && navigator.vibrate(ms); } catch (e) {} },
        fileName: function (url) {
          if (!url) return 'image';
          if (url.indexOf('data:') === 0) return 'inline-' + (url.slice(5, 20).replace(/[^a-z0-9]/gi, '') || 'data');
          try {
            var u = new URL(url, location.href);
            var last = u.pathname.split('/').filter(Boolean).pop();
            return decodeURIComponent(last || u.hostname);
          } catch (e) { return url.slice(-42); }
        },
        shortUrl: function (url, n) {
          if (url.indexOf('data:') === 0) return url.slice(0, 46) + '… (' + url.length + ' 字符)';
          return url.length > n ? url.slice(0, n - 1) + '…' : url;
        },
        cssEscape: function (s) { return String(s).replace(/["\\]/g, '\\$&'); },
        /* 防抖 MO 工厂：opts={filter,attributes,childList,subtree}, cb 防抖 delay */
        debouncedMO: function (target, opts, delay, cb) {
          if (typeof MutationObserver !== 'function' || !target) return null;
          var timer = 0;
          var mo = new MutationObserver(function (muts) {
            if (opts.filter && !opts.filter(muts)) return;
            clearTimeout(timer);
            timer = setTimeout(function () { cb(muts); }, delay);
          });
          mo.observe(target, {
            childList: opts.childList !== false, subtree: opts.subtree !== false,
            attributes: !!opts.attributes, attributeFilter: opts.attributeFilter
          });
          return { observer: mo, stop: function () { clearTimeout(timer); try { mo.disconnect(); } catch (e) {} } };
        }
      };
      dvh.util = util;
    }
  });
})();
