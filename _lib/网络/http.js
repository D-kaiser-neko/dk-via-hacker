/* _lib/网络 — GM_xhr 优先 / fetch 降级。来源：抓取§9 probeOne 传输；内核镜像复用。 */
(function () {
  'use strict';
  var dvh = window.dvh;
  dvh.registry.register({
    id: '_http', internal: true, __impl: true,
    init: function () {
      var gm = dvh.env.gm;
      function request(o) {
        o = o || {};
        var method = (o.method || 'GET').toUpperCase();
        var timeout = o.timeout || 15000;
        return new Promise(function (resolve, reject) {
          if (gm.xmlhttpRequest) {
            try {
              gm.xmlhttpRequest({
                method: method, url: o.url, timeout: timeout,
                headers: o.headers || {}, data: o.data,
                onload: function (r) { resolve({ status: r.status, responseText: r.responseText, responseHeaders: r.responseHeaders, finalUrl: r.finalUrl }); },
                onerror: function () { reject(new Error('network')); },
                ontimeout: function () { reject(new Error('timeout')); }
              });
              return;
            } catch (e) {}
          }
          if (typeof fetch === 'function') {
            var ctl = typeof AbortController === 'function' ? new AbortController() : null;
            var t = ctl ? setTimeout(function () { ctl.abort(); }, timeout) : 0;
            fetch(o.url, { method: method, headers: o.headers, body: o.data, signal: ctl ? ctl.signal : undefined }).then(function (r) {
              return r.text().then(function (txt) { clearTimeout(t); resolve({ status: r.status, responseText: txt, finalUrl: r.url }); });
            }).catch(function (e) { clearTimeout(t); reject(e); });
          } else reject(new Error('no transport'));
        });
      }
      /* probe：ok / maybe(401,403) / no / err / timeout；HEAD→405/501 转 GET；Image 降级 */
      function probe(url, method) {
        method = method || 'head';
        return new Promise(function (resolve) {
          if (method !== 'img' && gm.xmlhttpRequest) {
            var send = function (m) {
              request({
                method: m, url: url, timeout: 9000,
                headers: { 'Referer': location.href, 'Accept': 'image/*,*/*;q=0.8' }
              }).then(function (r) {
                if ((r.status === 405 || r.status === 501) && m === 'HEAD') return send('GET');
                if (r.status >= 200 && r.status < 400) return resolve('ok');
                if (r.status === 401 || r.status === 403) return resolve('maybe');
                resolve('no');
              }, function (e) { resolve(e.message === 'timeout' ? 'timeout' : 'err'); });
            };
            send(method === 'get' ? 'GET' : 'HEAD');
          } else {
            var im = new Image();
            var done = false;
            var finish = function (v) { if (done) return; done = true; im.onload = im.onerror = null; resolve(v); };
            var t = setTimeout(function () { try { im.src = ''; } catch (e) {} finish('timeout'); }, 9000);
            im.onload = function () { clearTimeout(t); finish(im.naturalWidth > 0 ? 'ok' : 'no'); };
            im.onerror = function () { clearTimeout(t); finish('no'); };
            im.referrerPolicy = 'unsafe-url';
            im.src = url;
          }
        });
      }
      dvh.http = { request: request, probe: probe };
    }
  });
})();
