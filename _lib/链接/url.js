/* _lib/链接 — srcset 分词/选优/改写、URL 归一。来源：抓取 bestSrcset；拦截 mapSrcset/absUrl。 */
(function () {
  'use strict';
  var dvh = window.dvh;
  dvh.registry.register({
    id: '_url', internal: true, __impl: true,
    init: function () {
      var url = {
        absUrl: function (raw, base) {
          try { return new URL(raw, base || location.href).href; } catch (e) { return raw; }
        },
        /* srcset 分词：返回 [{url, descriptor, score}] */
        parseSrcset: function (raw) {
          var out = [];
          if (!raw) return out;
          raw.split(',').forEach(function (part) {
            var m = part.trim().match(/^(\S+)(?:\s+([\d.]+)([wx]))?$/);
            if (!m) return;
            var score = m[2] ? parseFloat(m[2]) * (m[3] === 'w' ? 1 : 1000) : 1;
            out.push({ url: m[1], descriptor: m[2] ? m[2] + m[3] : '', score: score });
          });
          return out;
        },
        bestSrcset: function (node) {
          var raw = (node.getAttribute && node.getAttribute('srcset')) || '';
          var best = null;
          url.parseSrcset(raw).forEach(function (c) { if (!best || c.score > best.score) best = c; });
          return best ? best.url : '';
        },
        /* 改写 srcset 中每个 URL；mapFn(u)→新 URL 或原值 */
        mapSrcset: function (v, mapFn) {
          if (typeof v !== 'string' || v.indexOf('data:') !== -1) return v;
          return v.split(',').map(function (part) {
            var m = part.match(/^(\s*)(\S+)([\s\S]*)$/);
            if (!m) return part;
            var n = mapFn(m[2]);
            return n === m[2] ? part : m[1] + n + m[3];
          }).join(',');
        }
      };
      dvh.url = url;
    }
  });
})();
