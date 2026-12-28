/* _lib/通知 — 右下通知队列（唯一入口）。来源：拦截 v0.4 Vape 通知整套；替换抓取 sir-toast。 */
(function () {
  'use strict';
  var dvh = window.dvh;
  dvh.registry.register({
    id: '_notify', internal: true, __impl: true, load: 'early',
    init: function () {
      var CSS =
        '#__dvhNotifs{position:fixed;right:0;bottom:12px;z-index:2147483647;display:flex;flex-direction:column;align-items:flex-end;gap:6px;pointer-events:none;font-family:-apple-system,Roboto,"Segoe UI","PingFang SC","Microsoft YaHei",sans-serif;}' +
        '.__dvhN{position:relative;overflow:hidden;min-width:172px;max-width:78vw;padding:8px 14px 10px 11px;background:rgba(16,17,23,.93);border:1px solid rgba(255,255,255,.09);border-right:none;border-left:3px solid var(--c);border-radius:6px 0 0 6px;box-shadow:0 6px 20px rgba(0,0,0,.5),0 0 14px -8px var(--c);transform:translateX(115%);opacity:0;transition:transform .32s cubic-bezier(.55,0,.8,.4),opacity .3s ease;pointer-events:auto;}' +
        '.__dvhN.on{transform:translateX(0);opacity:1;transition:transform .45s cubic-bezier(.16,1.3,.3,1),opacity .35s ease;}' +
        '.__dvhN .t{display:flex;align-items:center;gap:6px;white-space:nowrap;color:#fff;font-size:12.5px;font-weight:600;letter-spacing:.3px;}' +
        '.__dvhN .t b{color:var(--c);font-size:12px;line-height:1;}' +
        '.__dvhN .d{margin-top:2px;padding-left:18px;white-space:nowrap;color:var(--c);font-size:11px;letter-spacing:.2px;}' +
        '.__dvhN .a{margin-top:4px;padding-left:18px;}' +
        '.__dvhN .a button{background:rgba(255,255,255,.08);border:1px solid var(--c);color:var(--c);border-radius:6px;padding:2px 10px;font-size:11px;cursor:pointer;}' +
        '.__dvhN i{position:absolute;left:0;bottom:0;height:2px;width:100%;background:var(--c);opacity:.9;}';
      var wrap = null, queue = [];
      function ensureWrap() {
        if (!document.body) return null;
        if (wrap && wrap.isConnected) return wrap;
        if (!document.getElementById('__dvhNotifStyle')) {
          var s = document.createElement('style');
          s.id = '__dvhNotifStyle';
          s.textContent = CSS;
          (document.head || document.documentElement).appendChild(s);
        }
        wrap = document.createElement('div');
        wrap.id = '__dvhNotifs';
        wrap.setAttribute('data-dvh-ui', '1');
        document.body.appendChild(wrap);
        return wrap;
      }
      function notify(text, opts) {
        opts = opts || {};
        var hold = opts.hold || 2600;
        var w = ensureWrap();
        if (!w) { queue.push([text, opts]); return; }
        var ok = opts.ok !== false;
        var n = document.createElement('div');
        n.className = '__dvhN';
        n.style.setProperty('--c', ok ? '#55FF55' : '#FF5555');
        var t = document.createElement('div');
        t.className = 't';
        var ic = document.createElement('b');
        ic.textContent = ok ? '✔' : '✘';
        var nm = document.createElement('span');
        nm.textContent = opts.title || 'dvh';
        t.appendChild(ic); t.appendChild(nm);
        var d = document.createElement('div');
        d.className = 'd';
        d.textContent = text;
        n.appendChild(t); n.appendChild(d);
        if (opts.detail) {
          var dd = document.createElement('div');
          dd.className = 'd'; dd.textContent = opts.detail;
          n.appendChild(dd);
        }
        var bar = document.createElement('i');
        n.appendChild(bar);
        if (opts.action) {
          var a = document.createElement('div');
          a.className = 'a';
          var btn = document.createElement('button');
          btn.type = 'button';
          btn.textContent = opts.action.label || '操作';
          btn.addEventListener('click', function () { try { opts.action.fn(); } catch (e) {} n.classList.remove('on'); setTimeout(function () { n.remove(); }, 420); });
          a.appendChild(btn); n.appendChild(a);
          hold = Math.max(hold, 6000);
        }
        w.appendChild(n);
        requestAnimationFrame(function () {
          requestAnimationFrame(function () {
            n.classList.add('on');
            bar.style.transition = 'width ' + hold + 'ms linear';
            bar.style.width = '0%';
          });
        });
        setTimeout(function () {
          n.classList.remove('on');
          setTimeout(function () { n.remove(); }, 420);
        }, hold + 450);
      }
      function flush() { while (queue.length) { var a = queue.shift(); notify(a[0], a[1]); } }
      if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', flush, { once: true });
      else flush();
      dvh.notify = notify;
    }
  });
})();
