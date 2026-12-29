/* _lib/复制导出：复制降级链 + 手动面板 + 格式/下载（手册 §9/§15；来源 抓取§7）
 * clipboard: GM → navigator → execCommand → 手动面板
 * download: GM_download → blob+a.download → 手动面板
 */
(function () {
  "use strict";
  var dvh = window.dvh; if (!dvh) return;

  function manualPanel(text, title) {
    var old = document.getElementById("DVH_COPY");
    if (old && old.parentNode) old.parentNode.removeChild(old);
    var box = document.createElement("div");
    box.id = "DVH_COPY";
    box.style.cssText = "position:fixed;inset:0;z-index:2147483647;background:rgba(10,12,16,.92);" +
      "display:flex;align-items:center;justify-content:center;padding:20px;";
    box.innerHTML =
      '<div style="background:#141a26;border:1px solid #2b3548;border-radius:6px;max-width:560px;width:100%;padding:14px;' +
      'font:12px/1.6 ui-monospace,Menlo,Consolas,monospace;color:#e8ecf4;box-shadow:0 0 20px rgba(85,255,85,.12)">' +
      '<div style="color:#55FF55;font-weight:600;margin-bottom:8px">' + (title || "手动复制") + "</div>" +
      '<textarea readonly style="width:100%;height:160px;background:#101117;color:#e8ecf4;border:1px solid #2b3548;' +
      'border-radius:6px;padding:8px;font:inherit;white-space:pre"></textarea>' +
      '<div style="margin-top:8px;text-align:right">' +
      '<button data-a="sel" style="background:#101117;color:#55FF55;border:1px solid #3a4761;border-radius:6px;padding:4px 12px;font:inherit">全选</button> ' +
      '<button data-a="x" style="background:#101117;color:#FF5555;border:1px solid #3a4761;border-radius:6px;padding:4px 12px;font:inherit">关闭</button>' +
      "</div></div>";
    (document.body || document.documentElement).appendChild(box);
    var ta = box.querySelector("textarea");
    ta.value = text;
    box.addEventListener("click", function (e) {
      var a = e.target.getAttribute && e.target.getAttribute("data-a");
      if (a === "x") box.parentNode.removeChild(box);
      else if (a === "sel") { ta.focus(); ta.select(); }
    });
    setTimeout(function () { try { ta.focus(); ta.select(); } catch (e) {} }, 60);
  }

  function copyText(text) {
    text = String(text == null ? "" : text);
    var gm = dvh.gm && dvh.gm.GM_setClipboard;
    if (gm) {
      try { gm(text, "text"); return Promise.resolve(true); } catch (e) {}
    }
    if (navigator.clipboard && navigator.clipboard.writeText) {
      return navigator.clipboard.writeText(text).then(function () { return true; }).catch(function () { return legacy(); });
    }
    return Promise.resolve(legacy());
    function legacy() {
      try {
        var ta = document.createElement("textarea");
        ta.value = text;
        ta.style.cssText = "position:fixed;left:-9999px;top:0;opacity:0;";
        (document.body || document.documentElement).appendChild(ta);
        ta.focus(); ta.select();
        var ok = document.execCommand("copy");
        ta.parentNode.removeChild(ta);
        if (ok) return true;
      } catch (e) {}
      manualPanel(text, "自动复制失败，请手动复制");
      return false;
    }
  }

  function downloadBlob(name, blob) {
    var gm = dvh.gm && dvh.gm.GM_download;
    var url = URL.createObjectURL(blob);
    if (gm) {
      try {
        gm({ url: url, name: name, saveAs: true });
        setTimeout(function () { URL.revokeObjectURL(url); }, 60000);
        return Promise.resolve(true);
      } catch (e) {}
    }
    try {
      var a = document.createElement("a");
      a.href = url; a.download = name;
      (document.body || document.documentElement).appendChild(a);
      a.click();
      a.parentNode.removeChild(a);
      setTimeout(function () { URL.revokeObjectURL(url); }, 60000);
      return Promise.resolve(true);
    } catch (e) {}
    return blob.text().then(function (t) {
      manualPanel(t, "下载不可用，请手动保存 " + name);
      return false;
    });
  }
  function exportText(name, text, mime) {
    return downloadBlob(name, new Blob([String(text)], { type: mime || "text/plain;charset=utf-8" }));
  }

  /* FORMATS：供 grab/probe 复用 */
  var FORMATS = {
    lines: function (urls) { return urls.join("\n"); },
    json: function (urls) { return JSON.stringify(urls, null, 2); },
    csv: function (urls) { return urls.map(function (u) { return '"' + u.replace(/"/g, '""') + '"'; }).join("\n"); },
    md: function (urls) { return urls.map(function (u, i) { return "![" + (i + 1) + "](" + u + ")"; }).join("\n"); }
  };

  var impl = {
    init: function () {},
    copyText: copyText, exportText: exportText, downloadBlob: downloadBlob,
    manualPanel: manualPanel, FORMATS: FORMATS
  };
  dvh.copyexport = impl;
  dvh.registry.register("_copyexport", impl);
})();