/* _lib/网络：probeOne + 镜像 + 字节提取（手册 §9/§18；来源 probeOne+镜像）
 * GM_xhr 优先 / fetch 降级；HEAD→405·501 转 GET；401·403=maybe；Image 降级；timeout 9000。
 * 字节提取 = GM_xhr(arraybuffer) / fetch → Blob（HTTP 磁盘缓存对 JS 不透明，§2）。
 */
(function () {
  "use strict";
  var dvh = window.dvh; if (!dvh) return;

  var TIMEOUT = 9000;

  function gmReq(opts) {
    return new Promise(function (res, rej) {
      var gm = dvh.gm && dvh.gm.GM_xmlhttpRequest;
      if (!gm) return rej(new Error("no GM_xhr"));
      var done = false;
      var wd = setTimeout(function () {
        if (done) return; done = true;
        try { h && h.abort && h.abort(); } catch (e) {}
        rej(new Error("watchdog"));
      }, (opts.timeout || TIMEOUT) + 500);
      function fin(fn, a) { if (done) return; done = true; clearTimeout(wd); fn(a); }
      try {
        var h = gm(Object.assign({
          timeout: opts.timeout || TIMEOUT,
          onload: function (r) { fin(res, r); },
          onerror: function () { fin(rej, new Error("GM_xhr error")); },
          ontimeout: function () { fin(rej, new Error("timeout")); }
        }, opts));
      } catch (e) { fin(rej, e); }
    });
  }

  function fetchReq(url, method, timeout) {
    var ctl = typeof AbortController !== "undefined" ? new AbortController() : null;
    var to = setTimeout(function () { try { ctl && ctl.abort(); } catch (e) {} }, timeout || TIMEOUT);
    return fetch(url, { method: method, mode: "cors", credentials: "omit", signal: ctl ? ctl.signal : undefined })
      .then(function (r) {
        clearTimeout(to);
        return { status: r.status, responseHeaders: headerStr(r), finalUrl: r.url, response: r };
      })
      .catch(function (e) { clearTimeout(to); throw e; });
  }
  function headerStr(r) {
    var s = "";
    try { r.headers.forEach(function (v, k) { s += k + ": " + v + "\n"; }); } catch (e) {}
    return s;
  }
  function headerVal(headers, name) {
    var m = new RegExp("^" + name + ":\\s*(.+)$", "im").exec(headers || "");
    return m ? m[1].trim() : null;
  }

  function imageProbe(url) {
    return new Promise(function (res) {
      var im = new Image();
      var to = setTimeout(function () { im.src = ""; res({ ok: false, status: 0, via: "img-timeout" }); }, TIMEOUT);
      im.onload = function () { clearTimeout(to); res({ ok: true, status: 200, via: "img", w: im.naturalWidth, h: im.naturalHeight }); };
      im.onerror = function () { clearTimeout(to); res({ ok: false, status: 0, via: "img" }); };
      im.src = url;
    });
  }

  /* probeOne(url,{timeout,method}) → {url,ok,maybe,status,ms,type,size,via} */
  function probeOne(url, opts) {
    opts = opts || {};
    var t0 = Date.now();
    var method = opts.method || "HEAD";
    var timeout = opts.timeout || TIMEOUT;
    function attempt(m) {
      return gmReq({ method: m, url: url, timeout: timeout })
        .catch(function () { return fetchReq(url, m, timeout); });
    }
    return attempt(method).then(function (r) {
      if ((r.status === 405 || r.status === 501) && method === "HEAD") return attempt("GET");
      return r;
    }).then(function (r) {
      var type = headerVal(r.responseHeaders, "content-type");
      var size = parseInt(headerVal(r.responseHeaders, "content-length"), 10);
      return {
        url: url, status: r.status,
        ok: r.status >= 200 && r.status < 400,
        maybe: r.status === 401 || r.status === 403,
        ms: Date.now() - t0, type: type, size: isNaN(size) ? null : size, via: "xhr"
      };
    }).catch(function () {
      return imageProbe(url).then(function (p) {
        return { url: url, status: p.status, ok: p.ok, maybe: false, ms: Date.now() - t0, type: null, size: null, via: p.via, w: p.w, h: p.h };
      });
    });
  }

  /* 字节提取：GM_xhr arraybuffer → fetch arrayBuffer → Blob */
  function fetchBytes(url) {
    return gmReq({ method: "GET", url: url, responseType: "arraybuffer", timeout: 20000 })
      .then(function (r) {
        if (r.status >= 200 && r.status < 400 && r.response) {
          var type = headerVal(r.responseHeaders, "content-type") || "application/octet-stream";
          return new Blob([r.response], { type: type });
        }
        throw new Error("HTTP " + r.status);
      })
      .catch(function () {
        return fetch(url, { mode: "cors", credentials: "omit" }).then(function (r) {
          if (!r.ok) throw new Error("HTTP " + r.status);
          return r.blob();
        });
      });
  }
  function extractToDisk(url, name) {
    return fetchBytes(url).then(function (blob) {
      if (dvh.copyexport && dvh.copyexport.downloadBlob) return dvh.copyexport.downloadBlob(name, blob);
      var a = document.createElement("a");
      a.href = URL.createObjectURL(blob); a.download = name;
      (document.body || document.documentElement).appendChild(a);
      a.click(); a.parentNode.removeChild(a);
      return true;
    });
  }

  var impl = {
    init: function () {},
    TIMEOUT: TIMEOUT, probeOne: probeOne, fetchBytes: fetchBytes, extractToDisk: extractToDisk,
    imageProbe: imageProbe, mirrors: dvh.transport.mirrors
  };
  dvh.net = impl;
  dvh.registry.register("_network", impl);
})();