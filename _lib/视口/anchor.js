/* _lib/视口 — fixed 自愈 + 滚动同步。来源：抓取§1 anchor/placeAnchor/sync/remeasure。 */
(function () {
  'use strict';
  var dvh = window.dvh;
  dvh.registry.register({
    id: '_anchor', internal: true, __impl: true,
    init: function () {
      var anchors = [];
      var sx = function () { return window.pageXOffset || document.documentElement.scrollLeft || 0; };
      var sy = function () { return window.pageYOffset || document.documentElement.scrollTop || 0; };
      function place(r) {
        var n = r.node, i = r.insets, st = n.style;
        st.setProperty('position', 'fixed', 'important');
        st.setProperty('margin', '0', 'important');
        ['top', 'left', 'right', 'bottom'].forEach(function (k) {
          if (i[k] === undefined) st.removeProperty(k);
          else st.setProperty(k, i[k] + 'px', 'important');
        });
        var rect = n.getBoundingClientRect();
        var wantL = i.left !== undefined ? i.left : window.innerWidth - (i.right || 0) - rect.width;
        var wantT = i.top !== undefined ? i.top : window.innerHeight - (i.bottom || 0) - rect.height;
        r.broken = Math.abs(rect.left - wantL) > 2 || Math.abs(rect.top - wantT) > 2;
        if (r.broken) {
          st.setProperty('position', 'absolute', 'important');
          st.removeProperty('right');
          st.removeProperty('bottom');
          r.dx = sx() + wantL - rect.left;
          r.dy = sy() + wantT - rect.top;
          st.setProperty('left', (rect.left + r.dx) + 'px', 'important');
          st.setProperty('top', (rect.top + r.dy) + 'px', 'important');
        }
      }
      function syncScroll() {
        for (var k = 0; k < anchors.length; k++) {
          var r = anchors[k];
          if (!r.broken || !r.node.isConnected) continue;
          var rect = r.node.getBoundingClientRect();
          r.node.style.setProperty('left', (rect.left + r.dx) + 'px', 'important');
          r.node.style.setProperty('top', (rect.top + r.dy) + 'px', 'important');
        }
      }
      var raf = 0;
      function queueScroll() {
        if (raf) return;
        raf = requestAnimationFrame(function () { raf = 0; syncScroll(); });
      }
      function remeasure() { anchors.forEach(function (r) { if (r.node.isConnected) place(r); }); }
      var bound = false;
      function bind() {
        if (bound) return; bound = true;
        window.addEventListener('scroll', queueScroll, { passive: true });
        document.addEventListener('scroll', queueScroll, { passive: true, capture: true });
        window.addEventListener('resize', remeasure);
        window.addEventListener('orientationchange', function () { setTimeout(remeasure, 320); });
      }
      dvh.anchor = {
        anchor: function (node, insets) {
          var rec = { node: node, insets: insets, broken: false, dx: 0, dy: 0 };
          anchors.push(rec);
          place(rec);
          bind();
          return rec;
        },
        release: function (rec) { var i = anchors.indexOf(rec); if (i >= 0) anchors.splice(i, 1); },
        remeasure: remeasure,
        syncScroll: syncScroll,
        queueScroll: queueScroll
      };
    }
  });
})();
