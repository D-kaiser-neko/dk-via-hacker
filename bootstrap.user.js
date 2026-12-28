// ==UserScript==
// @name         DK-Via-Hacker (dvh)
// @namespace    https://github.com/D-kaiser-neko/dk-via-hacker
// @version      1.0.0
// @description  通用 hacker-client 式 Via 模块客户端内核：纯调度，业务全模块。命名空间/特性检测/缓存/差量更新/镜像回退/极简兜底 UI。
// @author       D-kaiser-neko
// @license      MIT
// @match        *://*/*
// @run-at       document-start
// @noframes
// @grant        GM_getValue
// @grant        GM_setValue
// @grant        GM_deleteValue
// @grant        GM_listValues
// @grant        GM_xmlhttpRequest
// @grant        GM_addElement
// @grant        GM_addStyle
// @grant        GM_setClipboard
// @grant        GM_download
// @grant        GM_registerMenuCommand
// @grant        GM_unregisterMenuCommand
// @connect      *
// @downloadURL  https://raw.githubusercontent.com/D-kaiser-neko/dk-via-hacker/main/bootstrap.user.js
// @updateURL    https://raw.githubusercontent.com/D-kaiser-neko/dk-via-hacker/main/bootstrap.user.js
// ==/UserScript==

(function () {
  'use strict';
  if (window.__DVH__) return;
  window.__DVH__ = true;
  try { if (window.top !== window.self) return; } catch (e) { return; }

  var RAW = 'https://raw.githubusercontent.com/D-kaiser-neko/dk-via-hacker/main/';
  var LINES = ['https://gh-proxy.org/', 'https://v4.gh-proxy.org/', 'https://v6.gh-proxy.org/', 'https://cdn.gh-proxy.org/'];
  var BOOT_VERSION = '1.0.0';

  /* ---------- GM 捕获（模块经 dvh.env.gm 使用，不直接依赖 GM_*） ---------- */
  function pick(name) { try { return typeof window[name] === 'function' ? window[name] : null; } catch (e) { return null; } }
  var GMobj = (typeof GM === 'object' && GM) ? GM : null;
  var gm = {
    getValue: pick('GM_getValue'), setValue: pick('GM_setValue'),
    deleteValue: pick('GM_deleteValue'), listValues: pick('GM_listValues'),
    xmlhttpRequest: pick('GM_xmlhttpRequest') || (GMobj && GMobj.xmlHttpRequest) || null,
    addElement: pick('GM_addElement'), addStyle: pick('GM_addStyle'),
    setClipboard: pick('GM_setClipboard') || (GMobj && GMobj.setClipboard) || null,
    download: pick('GM_download') || (GMobj && GMobj.download) || null,
    registerMenuCommand: pick('GM_registerMenuCommand'),
    unregisterMenuCommand: pick('GM_unregisterMenuCommand'),
    GM: GMobj
  };

  /* ---------- 特性检测 ---------- */
  var lsOk = false;
  try { localStorage.setItem('__dvh_t', '1'); localStorage.removeItem('__dvh_t'); lsOk = true; } catch (e) {}
  var features = {
    gm: !!(gm.getValue && gm.setValue), gmXhr: !!gm.xmlhttpRequest, gmClip: !!gm.setClipboard,
    gmDownload: !!gm.download, gmMenu: !!gm.registerMenuCommand, gmAdd: !!gm.addElement,
    localStorage: lsOk, mo: typeof MutationObserver === 'function',
    io: typeof IntersectionObserver === 'function', pointer: !!window.PointerEvent,
    clipboard: !!(navigator.clipboard && window.isSecureContext),
    adopted: 'adoptedStyleSheets' in document,
    reduced: window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches
  };

  /* ---------- 存储原始适配：GM → localStorage → memory ---------- */
  var mem = {};
  var P = 'dvh:';
  var rawStore = {
    get: function (k, def) {
      var key = P + k;
      if (gm.getValue) { try { var v = gm.getValue(key); return v === undefined || v === null ? def : v; } catch (e) {} }
      if (lsOk) { try { var s = localStorage.getItem(key); return s === null ? def : s; } catch (e) {} }
      return key in mem ? mem[key] : def;
    },
    set: function (k, v) {
      var key = P + k;
      if (gm.setValue) { try { gm.setValue(key, v); return; } catch (e) {} }
      if (lsOk) { try { localStorage.setItem(key, v); return; } catch (e) {} }
      mem[key] = v;
    },
    del: function (k) {
      var key = P + k;
      if (gm.deleteValue) { try { gm.deleteValue(key); } catch (e) {} }
      if (lsOk) { try { localStorage.removeItem(key); } catch (e) {} }
      delete mem[key];
    }
  };
  function jget(k, def) { var v = rawStore.get(k, null); if (v === null) return def; try { return typeof v === 'string' ? JSON.parse(v) : v; } catch (e) { return def; } }
  function jset(k, v) { rawStore.set(k, JSON.stringify(v)); }

  /* ---------- 总线 ---------- */
  var listeners = {};
  var bus = {
    on: function (evt, fn) { (listeners[evt] = listeners[evt] || []).push(fn); return fn; },
    off: function (evt, fn) { var a = listeners[evt]; if (a) { var i = a.indexOf(fn); if (i >= 0) a.splice(i, 1); } },
    emit: function (evt, payload) {
      (listeners[evt] || []).slice().forEach(function (fn) { try { fn(payload); } catch (e) { console.warn('[dvh] bus', evt, e); } });
    }
  };

  /* ---------- store 契约（分节由 _lib/存储 增强） ---------- */
  var store = {
    get: function (k, def) { return jget(k, def); },
    set: function (k, v) { jset(k, v); },
    del: function (k) { rawStore.del(k); },
    section: function (id) {
      return {
        get: function (k, def) { var s = jget('cfg:' + id, {}); return k in s ? s[k] : def; },
        set: function (k, v) { var s = jget('cfg:' + id, {}); s[k] = v; jset('cfg:' + id, s); },
        all: function () { return jget('cfg:' + id, {}); },
        merge: function (defaults) { var s = jget('cfg:' + id, {}); var out = {}; Object.keys(defaults).forEach(function (k) { out[k] = k in s ? s[k] : defaults[k]; }); return out; }
      };
    }
  };

  /* ---------- 注册表 ---------- */
  var entries = {};   // id -> {meta, impl, loaded, error}
  var aliases = {};   // alias -> id
  function resolve(idOrAlias) { return entries[idOrAlias] ? idOrAlias : (aliases[idOrAlias] || null); }
  var registry = {
    register: function (meta) {
      var id = meta.id;
      if (!id) return null;
      var e = entries[id];
      if (!e) { e = entries[id] = { meta: {}, impl: null, loaded: false, error: null }; }
      var isImpl = typeof meta.init === 'function' || typeof meta.run === 'function' || meta.__impl;
      if (isImpl) {
        e.impl = Object.assign(e.impl || {}, meta);
      } else {
        e.meta = Object.assign(e.meta, meta);
        (meta.aliases || []).forEach(function (a) { aliases[a] = id; });
        if (!(rawStore.get('enabled:' + id, null) !== null)) {
          jset('enabled:' + id, meta.internal ? true : (meta.load === 'early' ? true : false));
        }
      }
      bus.emit('registry:register', id);
      return e;
    },
    get: function (idOrAlias) { var id = resolve(idOrAlias); return id ? entries[id] : null; },
    list: function (includeInternal) {
      var out = [];
      Object.keys(entries).forEach(function (id) {
        if (!includeInternal && id[0] === '_') return;
        out.push(entries[id]);
      });
      out.sort(function (a, b) { return (a.meta.order || 0) - (b.meta.order || 0); });
      return out;
    },
    isEnabled: function (idOrAlias) { var id = resolve(idOrAlias); return id ? !!jget('enabled:' + id, false) : false; },
    enable: function (idOrAlias) {
      var id = resolve(idOrAlias); if (!id || id[0] === '_') return false;
      jset('enabled:' + id, true); bus.emit('module:enable', id);
      var m = entries[id].meta;
      if (m.load === 'early' || m.load === 'boot') loader.load(id).catch(function () {});
      return true;
    },
    disable: function (idOrAlias) {
      var id = resolve(idOrAlias); if (!id || id[0] === '_') return false;
      jset('enabled:' + id, false); bus.emit('module:disable', id);
      return true;
    },
    run: function (idOrAlias, args) {
      var id = resolve(idOrAlias);
      if (!id) { notify('未知模块：' + idOrAlias, { ok: false }); return Promise.resolve(null); }
      if (id[0] === '_') { notify('内部模块不可直接运行：' + id, { ok: false }); return Promise.resolve(null); }
      return loader.load(id).then(function (impl) {
        if (impl && typeof impl.run === 'function') return impl.run(args);
        if (ui.pages[id]) { ui.openPanel(id); return impl; }
        if (impl && typeof impl.open === 'function') return impl.open(args);
        return impl;
      }).catch(function (e) { notify('运行失败 ' + id + '：' + e.message, { ok: false }); });
    },
    status: function () {
      var out = {};
      Object.keys(entries).forEach(function (id) {
        var e = entries[id];
        out[id] = { enabled: registry.isEnabled(id), loaded: e.loaded, version: e.meta.version, error: e.error, depends: e.meta.depends || [], load: e.meta.load };
      });
      return out;
    }
  };

  /* ---------- 网络底层：GM_xhr 优先 → fetch ---------- */
  function xhrText(url, timeout) {
    return new Promise(function (resolve, reject) {
      if (gm.xmlhttpRequest) {
        try {
          gm.xmlhttpRequest({
            method: 'GET', url: url, timeout: timeout || 15000,
            onload: function (r) { (r.status >= 200 && r.status < 400) ? resolve(r.responseText) : reject(new Error('HTTP ' + r.status)); },
            onerror: function () { reject(new Error('network')); },
            ontimeout: function () { reject(new Error('timeout')); }
          });
          return;
        } catch (e) {}
      }
      if (typeof fetch === 'function') {
        var ctl = typeof AbortController === 'function' ? new AbortController() : null;
        var t = ctl ? setTimeout(function () { ctl.abort(); }, timeout || 15000) : 0;
        fetch(url, { signal: ctl ? ctl.signal : undefined }).then(function (r) {
          clearTimeout(t);
          if (!r.ok) throw new Error('HTTP ' + r.status);
          return r.text();
        }).then(resolve, function (e) { clearTimeout(t); reject(e); });
      } else reject(new Error('no transport'));
    });
  }

  /* ---------- 加载器：镜像 / 缓存 / 差量 / 回滚 ---------- */
  function encPath(p) { return p.split('/').map(encodeURIComponent).join('/'); }
  function mirrorCandidates(path) {
    var rawUrl = RAW + encPath(path);
    var lines = jget('mirror:lines', null) || LINES;
    var good = rawStore.get('mirror:good', null);
    var urls = [];
    if (good) urls.push(good + rawUrl);
    lines.forEach(function (l) { var u = l + rawUrl; if (urls.indexOf(u) < 0) urls.push(u); });
    urls.push(rawUrl); // 末端回退直连 raw
    return urls;
  }
  function fetchRepo(path) {
    var urls = mirrorCandidates(path);
    var i = 0;
    function next() {
      if (i >= urls.length) return Promise.reject(new Error('全部线路失败 ' + path));
      var u = urls[i++];
      return xhrText(u, 15000).then(function (txt) {
        var line = u.slice(0, u.length - (RAW + encPath(path)).length);
        if (line) rawStore.set('mirror:good', line); else rawStore.del('mirror:good');
        return txt;
      }, next);
    }
    return next();
  }
  function evalCode(code, label) {
    try { (0, eval)(code); } catch (e) { throw new Error('eval ' + label + ': ' + e.message); }
  }
  function ctxFor(id) {
    return { dvh: dvh, id: id, store: store.section(id), bus: bus, notify: notify, env: dvh.env };
  }
  function initImpl(id) {
    var e = entries[id];
    if (!e || !e.impl || e.loaded) return e && e.impl;
    try {
      if (typeof e.impl.init === 'function') e.impl.init(ctxFor(id));
      e.loaded = true; e.error = null;
      bus.emit('module:loaded', id);
    } catch (err) {
      e.error = err.message;
      var last = rawStore.get('last:' + id, null);
      var cur = rawStore.get('code:' + id + '@' + e.meta.version, null);
      if (last && last !== cur) {
        try { evalCode(last, id + '(rollback)'); e.loaded = true; e.error = null; notify(id + ' 初始化失败，已回滚上一可用版本', { ok: false }); return e.impl; } catch (e2) {}
      }
      notify(id + ' 初始化失败：' + err.message, { ok: false });
    }
    return e.impl;
  }
  var loading = {};
  var loader = {
    mirror: function (path) { return mirrorCandidates(path)[0]; },
    fetch: fetchRepo,
    load: function (idOrAlias) {
      var id = resolve(idOrAlias);
      if (!id) return Promise.reject(new Error('未知模块 ' + idOrAlias));
      var e = entries[id];
      if (e.loaded && e.impl) return Promise.resolve(e.impl);
      if (loading[id]) return loading[id];
      var deps = (e.meta.depends || []).slice();
      var p = deps.reduce(function (chain, d) {
        return chain.then(function () { return loader.load(d); });
      }, Promise.resolve()).then(function () {
        var key = 'code:' + id + '@' + e.meta.version;
        var cached = rawStore.get(key, null);
        var got = cached ? Promise.resolve(cached) : fetchRepo(e.meta.path + '/' + e.meta.entry).then(function (txt) {
          var prev = rawStore.get('code:' + id + '@' + e.meta.version, null);
          if (prev) rawStore.set('last:' + id, prev);
          rawStore.set(key, txt);
          return txt;
        });
        return got.then(function (code) {
          evalCode(code, id);
          if (!entries[id].impl) throw new Error('模块未注册 ' + id);
          return initImpl(id);
        });
      });
      loading[id] = p.then(function (r) { delete loading[id]; return r; }, function (err) { delete loading[id]; throw err; });
      return loading[id];
    },
    loadUI: function (idOrAlias) {
      var id = resolve(idOrAlias); if (!id) return Promise.resolve(null);
      var e = entries[id];
      if (!e.meta.ui || e.uiLoaded) return Promise.resolve(e.impl);
      return loader.load(id).then(function () {
        var key = 'code:' + id + ':ui@' + e.meta.version;
        var cached = rawStore.get(key, null);
        var got = cached ? Promise.resolve(cached) : fetchRepo(e.meta.path + '/' + e.meta.ui).then(function (txt) { rawStore.set(key, txt); return txt; });
        return got.then(function (code) { evalCode(code, id + ':ui'); e.uiLoaded = true; return entries[id].impl; });
      });
    },
    preload: function (ids) { return Promise.all((ids || []).map(function (id) { return loader.load(id).catch(function () {}); })); },
    checkUpdate: function () {
      if (rawStore.get('dev', null)) return Promise.resolve(null); // dev 闸
      var cfg = store.section('update').merge({ auto: true });
      if (!cfg.auto) return Promise.resolve(null);
      return fetchRepo('index.json').then(function (txt) {
        var idx; try { idx = JSON.parse(txt); } catch (e) { return null; }
        var old = jget('index', null);
        var diff = [];
        Object.keys(idx.modules || {}).forEach(function (id) {
          var nv = idx.modules[id].version;
          var ov = old && old.modules && old.modules[id] && old.modules[id].version;
          if (ov !== nv) diff.push(id);
        });
        jset('index', idx);
        applyIndex(idx);
        bus.emit('update:diff', diff);
        return diff;
      }).catch(function () { return null; });
    },
    applyUpdate: function (diff) {
      return Promise.all((diff || []).map(function (id) {
        var e = entries[id]; if (!e) return null;
        return fetchRepo(e.meta.path + '/' + e.meta.entry).then(function (txt) {
          var oldKey = 'code:' + id + '@' + e.meta.version;
          var prev = rawStore.get(oldKey, null);
          if (prev) rawStore.set('last:' + id, prev);
          rawStore.set('code:' + id + '@' + e.meta.version, txt);
        }).catch(function () {});
      }));
    }
  };

  /* ---------- 极简兜底 UI（不依赖 visual） ---------- */
  var pages = {};
  var minimalRoot = null;
  function notify(text, opts) {
    opts = opts || {};
    if (dvh.notify && dvh.notify !== notify) return dvh.notify(text, opts);
    if (!document.body) { setTimeout(function () { notify(text, opts); }, 120); return; }
    var t = document.createElement('div');
    t.textContent = (opts.ok === false ? '✘ ' : '✔ ') + text;
    t.style.cssText = 'position:fixed!important;right:8px!important;bottom:' + (8 + (document.querySelectorAll('[data-dvh-toast]').length * 40)) + 'px!important;z-index:2147483647!important;background:#101117!important;color:' + (opts.ok === false ? '#FF5555' : '#55FF55') + '!important;border:1px solid #333!important;padding:8px 12px!important;border-radius:6px!important;font:12px/1.4 sans-serif!important;max-width:78vw!important;';
    t.setAttribute('data-dvh-toast', '1');
    document.body.appendChild(t);
    setTimeout(function () { t.remove(); }, opts.hold || 2600);
  }
  function minimalPanel(pageId) {
    if (minimalRoot) { minimalRoot.remove(); minimalRoot = null; }
    var root = document.createElement('div');
    root.id = 'DVH';
    root.style.cssText = 'position:fixed!important;top:0!important;left:0!important;right:0!important;bottom:0!important;z-index:2147483000!important;background:rgba(8,10,15,.97)!important;color:#e9eefb!important;font:14px/1.5 -apple-system,Roboto,"PingFang SC","Microsoft YaHei",sans-serif!important;overflow-y:auto!important;padding:14px!important;';
    var h = '<div style="display:flex;align-items:center;gap:8px;margin-bottom:12px"><b style="flex:1;color:#55FF55;font-family:ui-monospace,Menlo,Consolas,monospace">dvh · 模块</b><button data-x style="background:#1b2333;color:#e9eefb;border:1px solid #3a4761;border-radius:8px;padding:6px 12px">✕ 关闭</button></div>';
    registry.list().forEach(function (e) {
      var id = e.meta.id, on = registry.isEnabled(id);
      h += '<div style="display:flex;align-items:center;gap:8px;padding:9px 10px;margin-bottom:6px;background:#141a26;border:1px solid #2b3548;border-radius:10px">' +
        '<div style="flex:1;min-width:0"><b>' + (e.meta.aliases && e.meta.aliases[0] || id) + '</b> <span style="color:#6f7d99;font-size:11px">' + id + ' · v' + (e.meta.version || '?') + (e.error ? ' · ⚠' + e.error : '') + '</span>' +
        '<div style="color:#9aa8c2;font-size:11px">' + (e.meta.description || '') + '</div></div>' +
        '<button data-run="' + id + '" style="background:#1b2333;color:#22d3ee;border:1px solid #3a4761;border-radius:8px;padding:6px 10px">运行</button>' +
        '<button data-sw="' + id + '" style="background:' + (on ? '#123524' : '#1b2333') + ';color:' + (on ? '#55FF55' : '#9aa8c2') + ';border:1px solid #3a4761;border-radius:8px;padding:6px 10px">' + (on ? '已启用' : '已停用') + '</button></div>';
    });
    root.innerHTML = h;
    document.body.appendChild(root);
    minimalRoot = root;
    root.querySelector('[data-x]').addEventListener('click', function () { root.remove(); minimalRoot = null; });
    root.addEventListener('click', function (ev) {
      var sw = ev.target.closest('[data-sw]'), run = ev.target.closest('[data-run]');
      if (sw) { var id = sw.getAttribute('data-sw'); registry.isEnabled(id) ? registry.disable(id) : registry.enable(id); minimalPanel(); }
      if (run) { root.remove(); minimalRoot = null; registry.run(run.getAttribute('data-run')); }
    });
  }
  var ui = {
    pages: pages,
    _impl: null,
    registerPage: function (id, def) { pages[id] = def; bus.emit('ui:page', id); },
    openPanel: function (pageId) { if (ui._impl) return ui._impl.openPanel(pageId); minimalPanel(pageId); },
    closePanel: function () { if (ui._impl) return ui._impl.closePanel(); if (minimalRoot) { minimalRoot.remove(); minimalRoot = null; } },
    controls: {
      select: function (label, key, options, wide) {
        var opts = options.map(function (o) { return '<option value="' + o[0] + '">' + o[1] + '</option>'; }).join('');
        return '<div class="dvh-ctl' + (wide ? ' wide' : '') + '"><div class="dvh-ctl-l"><span>' + label + '</span></div><select class="dvh-sel" data-key="' + key + '">' + opts + '</select></div>';
      },
      seg: function (label, key, options) {
        var btns = options.map(function (o) { return '<button type="button" data-seg="' + key + '" data-val="' + o[0] + '">' + o[1] + '</button>'; }).join('');
        return '<div class="dvh-ctl"><div class="dvh-ctl-l"><span>' + label + '</span></div><div class="dvh-seg">' + btns + '</div></div>';
      },
      range: function (label, key, min, max, step, suffix) {
        return '<div class="dvh-ctl"><div class="dvh-ctl-l"><span>' + label + '</span><b data-out="' + key + '"></b></div><input class="dvh-range" type="range" data-key="' + key + '" data-suffix="' + (suffix || '') + '" min="' + min + '" max="' + max + '" step="' + step + '"></div>';
      },
      switch: function (label, key, text) {
        return '<div class="dvh-ctl"><div class="dvh-ctl-l"><span>' + label + '</span></div><button type="button" class="dvh-sw" data-sw="' + key + '"><span>' + text + '</span><i></i></button></div>';
      },
      button: function (label, act, cls) { return '<button type="button" class="' + (cls || '') + '" data-act="' + act + '">' + label + '</button>'; }
    },
    launcher: { el: null }
  };

  /* ---------- 命名空间 ---------- */
  var dvh = {
    version: BOOT_VERSION,
    env: { gm: gm, features: features, raw: RAW, lines: LINES },
    bus: bus, store: store, registry: registry, loader: loader, ui: ui,
    notify: notify,
    util: null, url: null, css: null, anchor: null, copy: null, http: null, hooks: null
  };
  window.dvh = dvh;

  /* ---------- index 应用 ---------- */
  function applyIndex(idx) {
    if (!idx || !idx.modules) return;
    Object.keys(idx.modules).forEach(function (id) {
      var m = Object.assign({ id: id }, idx.modules[id]);
      registry.register(m);
    });
    Object.keys(idx.alias_index || {}).forEach(function (a) { aliases[a] = idx.alias_index[a]; });
  }
  /* 全缓存命中时返回拓扑序 id 链（含传递依赖），否则 null → 走异步 loader.load */
  function earlyChain(id, seen) {
    seen = seen || {};
    if (seen[id]) return [];
    seen[id] = 1;
    var e = entries[id];
    if (!e) return null;
    var out = [];
    var deps = e.meta.depends || [];
    for (var i = 0; i < deps.length; i++) {
      var sub = earlyChain(deps[i], seen);
      if (sub === null) return null;
      out = out.concat(sub);
    }
    if (e.loaded) return out;
    if (!rawStore.get('code:' + id + '@' + e.meta.version, null)) return null;
    out.push(id);
    return out;
  }
  function startEarly() {
    registry.list(true).forEach(function (e) {
      var m = e.meta;
      if (m.load !== 'early' || !registry.isEnabled(m.id)) return;
      var chain = earlyChain(m.id);
      if (chain) {
        chain.forEach(function (id) {
          var code = rawStore.get('code:' + id + '@' + entries[id].meta.version, null);
          try { evalCode(code, id); initImpl(id); } catch (err) { notify(id + ' 启动失败：' + err.message, { ok: false }); }
        });
      } else {
        loader.load(m.id).catch(function (err) { notify(m.id + ' 拉取失败：' + err.message, { ok: false }); });
      }
    });
  }
  function startBoot() {
    registry.list(true).forEach(function (e) {
      if (e.meta.load === 'boot' && registry.isEnabled(e.meta.id)) loader.load(e.meta.id).catch(function () {});
    });
  }

  /* ---------- 极简左下启动钮 ---------- */
  function buildLauncher() {
    if (!document.body) return setTimeout(buildLauncher, 60);
    var b = document.createElement('button');
    b.type = 'button';
    b.textContent = 'dvh';
    b.setAttribute('data-dvh-launcher', '1');
    b.style.cssText = 'position:fixed!important;left:0!important;bottom:0!important;z-index:2147483647!important;display:block!important;visibility:visible!important;opacity:.6!important;height:26px!important;line-height:24px!important;padding:0 10px!important;margin:0!important;border:1px solid #3a4761!important;border-radius:0 6px 0 0!important;background:#101117!important;color:#55FF55!important;font:700 13px/24px ui-monospace,Menlo,Consolas,monospace!important;letter-spacing:.5px!important;box-shadow:0 2px 10px rgba(0,0,0,.45)!important;cursor:pointer!important;pointer-events:auto!important;';
    b.addEventListener('click', function (e) { e.preventDefault(); e.stopPropagation(); ui.openPanel(); }, true);
    document.body.appendChild(b);
    ui.launcher.el = b;
    setInterval(function () { if (!b.isConnected && document.body) document.body.appendChild(b); }, 1500);
  }

  /* ---------- GM 菜单 ---------- */
  function menu() {
    if (!gm.registerMenuCommand) return;
    try {
      gm.registerMenuCommand('dvh · 打开面板', function () { ui.openPanel(); });
      gm.registerMenuCommand('dvh · 检查模块更新', function () { loader.checkUpdate().then(function (d) { notify(d && d.length ? '发现更新：' + d.join(', ') : '已是最新', { ok: true }); }); });
    } catch (e) {}
  }

  /* ---------- 启动时序 ---------- */
  var cachedIndex = jget('index', null);
  if (cachedIndex) { applyIndex(cachedIndex); startEarly(); }
  else {
    fetchRepo('index.json').then(function (txt) {
      var idx = JSON.parse(txt); jset('index', idx); applyIndex(idx); startEarly();
      if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', startBoot, { once: true }); else startBoot();
    }).catch(function (e) { notify('dvh 索引拉取失败：' + e.message, { ok: false }); });
  }
  if (cachedIndex) {
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', startBoot, { once: true }); else startBoot();
  }
  buildLauncher();
  menu();
  setTimeout(function () { loader.checkUpdate().then(function (d) { if (d && d.length) bus.emit('update:available', d); }); }, 4000);
})();
