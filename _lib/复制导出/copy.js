/* _lib/复制导出 — 复制降级链 + 手动面板 + 格式/下载。来源：抓取§7。 */
(function () {
  'use strict';
  var dvh = window.dvh;
  dvh.registry.register({
    id: '_copy', internal: true, __impl: true,
    init: function () {
      var gm = dvh.env.gm;
      var FORMATS = {
        plain: function (u) { return u; },
        md: function (u) { return '![](' + u + ')'; },
        html: function (u) { return '<img src="' + u + '">'; },
        bb: function (u) { return '[img]' + u + '[/img]'; }
      };
      function legacyCopy(text) {
        var ta = document.createElement('textarea');
        ta.value = text;
        ta.setAttribute('readonly', '');
        ta.style.cssText = 'position:fixed;top:0;left:0;width:1px;height:1px;padding:0;border:none;outline:none;box-shadow:none;background:transparent;opacity:0;';
        document.body.appendChild(ta);
        var ok = false;
        try { ta.focus(); ta.setSelectionRange(0, text.length); ok = document.execCommand('copy'); } catch (e) { ok = false; }
        ta.remove();
        return ok;
      }
      function copyText(text) {
        if (!text) return Promise.resolve(false);
        if (gm.setClipboard) {
          try {
            var r = gm.setClipboard(text, 'text');
            if (r && typeof r.then === 'function') return r.then(function () { return true; }, function () { return fallback(); });
            return Promise.resolve(true);
          } catch (e) {}
        }
        return fallback();
        function fallback() {
          if (navigator.clipboard && window.isSecureContext) {
            return navigator.clipboard.writeText(text).then(function () { return true; }, function () { return legacyCopy(text); });
          }
          return Promise.resolve(legacyCopy(text));
        }
      }
      /* 手动复制面板（独立 DOM，不依赖 visual） */
      var sheet = null;
      function openCopySheet(text) {
        if (sheet) sheet.remove();
        sheet = document.createElement('div');
        sheet.setAttribute('data-dvh-ui', '1');
        sheet.style.cssText = 'position:fixed!important;top:0!important;left:0!important;right:0!important;bottom:0!important;z-index:2147483646!important;display:flex!important;align-items:center!important;justify-content:center!important;padding:16px!important;background:rgba(4,6,10,.82)!important;font:14px/1.5 -apple-system,Roboto,"PingFang SC","Microsoft YaHei",sans-serif!important;';
        sheet.innerHTML =
          '<div style="width:100%;max-width:520px;max-height:86%;display:flex;flex-direction:column;border-radius:14px;overflow:hidden;background:#141a26;border:1px solid #3a4761;box-shadow:0 30px 80px -30px #000">' +
          '<div style="display:flex;align-items:center;gap:8px;padding:12px 14px;border-bottom:1px solid #2b3548"><b style="flex:1;color:#ffb020">手动复制</b><button data-x style="background:#1b2333;color:#e9eefb;border:1px solid #3a4761;border-radius:8px;width:34px;height:34px">✕</button></div>' +
          '<div style="padding:12px 14px;color:#9aa8c2;font-size:12.5px"><p style="margin-bottom:8px">浏览器拒绝了自动写入剪贴板。文本已全选，长按下方文本框 →「复制」即可。</p>' +
          '<textarea data-ta readonly spellcheck="false" style="width:100%;height:190px;padding:10px;border-radius:10px;background:#070a10;border:1px solid #3a4761;color:#a3e635;font:12px/1.6 ui-monospace,Menlo,Consolas,monospace;resize:vertical"></textarea></div>' +
          '<div style="display:flex;gap:8px;padding:10px 14px;border-top:1px solid #2b3548"><button data-sel style="flex:1;height:42px;border-radius:10px;background:#1b2333;border:1px solid #3a4761;color:#e9eefb;font-weight:700">全选文本</button><button data-retry style="flex:1;height:42px;border-radius:10px;background:linear-gradient(135deg,#ffb020,#ff3b30);border:none;color:#1a0d00;font-weight:700">重试自动复制</button></div></div>';
        document.body.appendChild(sheet);
        var ta = sheet.querySelector('[data-ta]');
        ta.value = text;
        setTimeout(function () { try { ta.focus(); ta.setSelectionRange(0, text.length); } catch (e) {} }, 60);
        sheet.querySelector('[data-x]').addEventListener('click', function () { sheet.remove(); sheet = null; });
        sheet.addEventListener('click', function (e) { if (e.target === sheet) { sheet.remove(); sheet = null; } });
        sheet.querySelector('[data-sel]').addEventListener('click', function () { try { ta.focus(); ta.setSelectionRange(0, ta.value.length); dvh.notify('已全选，长按文本框复制', { ok: true }); } catch (e) {} });
        sheet.querySelector('[data-retry]').addEventListener('click', function () {
          copyText(ta.value).then(function (ok) {
            dvh.notify(ok ? '自动复制成功' : '仍被拒绝，请长按文本框手动复制', { ok: ok });
            if (ok && sheet) { sheet.remove(); sheet = null; }
          });
        });
      }
      function downloadText(name, text) {
        if (gm.download) {
          try {
            gm.download({ url: 'data:text/plain;charset=utf-8,' + encodeURIComponent(text), name: name, saveAs: true });
            dvh.notify('已导出 ' + name, { ok: true });
            return;
          } catch (e) {}
        }
        try {
          var blob = new Blob([text], { type: 'text/plain;charset=utf-8' });
          var url = URL.createObjectURL(blob);
          var a = document.createElement('a');
          a.href = url; a.download = name; a.style.display = 'none';
          document.body.appendChild(a); a.click();
          setTimeout(function () { a.remove(); URL.revokeObjectURL(url); }, 4000);
          dvh.notify('已导出 ' + name, { ok: true });
        } catch (e) {
          openCopySheet(text);
          dvh.notify('浏览器不支持直接下载，请手动保存', { ok: false });
        }
      }
      dvh.copy = {
        FORMATS: FORMATS,
        formatUrls: function (urls, format) { var f = FORMATS[format] || FORMATS.plain; return urls.map(f).join('\n'); },
        copyText: copyText,
        legacyCopy: legacyCopy,
        downloadText: downloadText,
        openCopySheet: openCopySheet,
        /* 复制一组 URL，失败自动开手动面板；返回 Promise<bool> */
        copyUrls: function (urls, label, format) {
          if (!urls.length) { dvh.notify('没有可复制的链接', { ok: false }); return Promise.resolve(false); }
          var text = dvh.copy.formatUrls(urls, format);
          return copyText(text).then(function (ok) {
            if (ok) { dvh.util && dvh.util.buzz(12); dvh.notify('已复制 ' + urls.length + ' 条' + (label || '') + ' · 一行一个', { ok: true }); }
            else { openCopySheet(text); dvh.notify('自动复制被拒绝，已打开手动复制', { ok: false }); }
            return ok;
          });
        }
      };
    }
  });
})();
