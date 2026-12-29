/* _lib/渲染器：独立视图（手册 §7/§8）
 * srcdoc iframe（完整自有 html，同源 parent.dvh 直调）→ shadow → inline 三档降级。
 * 握手 dvh:view:ready 1500ms 超时判 frame-src 被拦→降级。
 * 关闭时外层 pointer-events:none 不挡宿主；打开接管。视图无状态、可销毁重建；真相源在宿主。
 * 外层元素经 _lib/视口 锚定自愈。
 */
(function () {
  "use strict";
  var dvh = window.dvh; if (!dvh) return;

  /* VIEW 在视图内执行（iframe 里经 toString 序列化注入；shadow/inline 直接调用）。
   * 不依赖外层闭包；dvh=宿主命名空间，doc=createElement 用文档，mount=挂载点。 */
  function VIEW(dvh, doc, mount) {
    var CSS = "" +
      "*{box-sizing:border-box;margin:0;padding:0}" +
      "html,body{height:100%;background:transparent}" +
      "body{font:13px/1.55 ui-monospace,Menlo,Consolas,'Courier New',monospace;color:#e8ecf4;-webkit-font-smoothing:antialiased}" +
      "#dvh-root{position:fixed;inset:0;display:none;flex-direction:column;background:rgba(10,12,16,.97);" +
      "padding:env(safe-area-inset-top,0) env(safe-area-inset-right,0) env(safe-area-inset-bottom,0) env(safe-area-inset-left,0)}" +
      "#dvh-root.open{display:flex}" +
      ".dvh-head{display:flex;align-items:center;gap:10px;padding:10px 14px;border-bottom:1px solid #2b3548;background:#101117;flex:none}" +
      ".dvh-wm{color:#55FF55;font-weight:700;letter-spacing:1px;text-shadow:0 0 8px rgba(85,255,85,.5);flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}" +
      ".dvh-wm span{color:#8b94a7;font-weight:400;text-shadow:none}" +
      ".dvh-body{flex:1;display:flex;min-height:0}" +
      ".dvh-list{width:232px;min-width:180px;border-right:1px solid #2b3548;overflow:auto;background:#0a0c10;padding:8px;flex:none}" +
      ".dvh-page{flex:1;overflow:auto;padding:14px;background:#0a0c10;min-width:0}" +
      ".dvh-mod{border:1px solid #2b3548;border-radius:6px;background:#141a26;padding:8px 9px;margin-bottom:7px;cursor:pointer;transition:border-color .15s}" +
      ".dvh-mod:hover{border-color:#3a4761}" +
      ".dvh-mod.sel{border-color:#55FF55;box-shadow:0 0 10px rgba(85,255,85,.15)}" +
      ".dvh-mod.gray{opacity:.45}" +
      ".dvh-dot{display:inline-block;width:7px;height:7px;border-radius:50%;background:#3a4761;margin-right:6px;vertical-align:1px}" +
      ".dvh-dot.on{background:#55FF55;box-shadow:0 0 6px rgba(85,255,85,.8)}" +
      ".dvh-dot.err{background:#FF5555;box-shadow:0 0 6px rgba(255,85,85,.8)}" +
      ".dvh-name{color:#fff;font-weight:600;font-size:12.5px}" +
      ".dvh-meta{color:#8b94a7;font-size:10.5px;margin-top:2px;word-break:break-all}" +
      ".dvh-badge{display:inline-block;border:1px solid #3a4761;border-radius:4px;padding:0 5px;font-size:9.5px;color:#22d3ee;margin-left:5px}" +
      ".dvh-badge.res{color:#55FF55}" +
      ".dvh-mrow{display:flex;align-items:center;justify-content:space-between;margin-top:6px;gap:6px}" +
      ".dvh-sw{position:relative;width:34px;height:18px;border-radius:999px;background:#101117;border:1px solid #3a4761;cursor:pointer;flex:none}" +
      ".dvh-sw i{position:absolute;top:2px;left:2px;width:12px;height:12px;border-radius:50%;background:#8b94a7;transition:left .18s,background .18s}" +
      ".dvh-sw.on{border-color:#55FF55;background:rgba(85,255,85,.12)}" +
      ".dvh-sw.on i{left:18px;background:#55FF55;box-shadow:0 0 6px rgba(85,255,85,.8)}" +
      ".dvh-btn{background:#101117;color:#55FF55;border:1px solid #3a4761;border-radius:6px;padding:3px 10px;font:inherit;font-size:11px;cursor:pointer}" +
      ".dvh-btn:hover{border-color:#55FF55;box-shadow:0 0 8px rgba(85,255,85,.2)}" +
      ".dvh-btn.info{color:#22d3ee}.dvh-btn.info:hover{border-color:#22d3ee;box-shadow:0 0 8px rgba(34,211,238,.2)}" +
      ".dvh-btn.danger{color:#FF5555}.dvh-btn.danger:hover{border-color:#FF5555;box-shadow:0 0 8px rgba(255,85,85,.2)}" +
      ".dvh-btn:disabled{opacity:.4;cursor:not-allowed;box-shadow:none}" +
      ".dvh-inp,.dvh-ta,.dvh-sel{width:100%;background:#101117;color:#e8ecf4;border:1px solid #2b3548;border-radius:6px;padding:6px 8px;font:inherit;font-size:12px;outline:none}" +
      ".dvh-inp:focus,.dvh-ta:focus,.dvh-sel:focus{border-color:#55FF55}" +
      ".dvh-ta{min-height:120px;resize:vertical;white-space:pre;overflow:auto}" +
      ".dvh-ctl{margin:10px 0}" +
      ".dvh-lbl{display:block;color:#8b94a7;font-size:11px;margin-bottom:4px}" +
      ".dvh-seg{display:inline-flex;border:1px solid #3a4761;border-radius:6px;overflow:hidden}" +
      ".dvh-seg button{background:#101117;color:#8b94a7;border:0;padding:4px 12px;font:inherit;font-size:11px;cursor:pointer}" +
      ".dvh-seg button.on{background:rgba(85,255,85,.14);color:#55FF55}" +
      ".dvh-h{color:#55FF55;font-size:12px;margin:14px 0 6px;letter-spacing:.5px}" +
      ".dvh-kv{color:#8b94a7;font-size:11.5px;margin:3px 0;word-break:break-all}" +
      ".dvh-kv b{color:#e8ecf4;font-weight:600}" +
      ".dvh-x{background:none;border:1px solid #3a4761;color:#e8ecf4;border-radius:6px;width:26px;height:26px;cursor:pointer;font:inherit;flex:none}" +
      ".dvh-x:hover{border-color:#FF5555;color:#FF5555}" +
      ".dvh-range{width:100%;accent-color:#55FF55}" +
      "@media (max-width:640px){.dvh-body{flex-direction:column}.dvh-list{width:100%;max-height:38%;border-right:0;border-bottom:1px solid #2b3548;display:flex;flex-wrap:wrap;gap:6px;align-content:flex-start}.dvh-mod{flex:1 1 46%;margin-bottom:0}}" +
      "@media (prefers-reduced-motion:reduce){*{transition:none!important;animation:none!important}}";

    var style = doc.createElement("style");
    style.textContent = CSS;
    mount.appendChild(style);

    var root = doc.createElement("div");
    root.id = "dvh-root";
    mount.appendChild(root);

    function h(tag, cls, txt) {
      var e = doc.createElement(tag);
      if (cls) e.className = cls;
      if (txt != null) e.textContent = txt;
      return e;
    }

    var head = h("div", "dvh-head");
    var wm = h("div", "dvh-wm");
    wm.appendChild(doc.createTextNode("dvh | " + dvh.env.host + " "));
    var sub = h("span", null, "v" + dvh.version + (dvh.env.hostless ? " · 无宿主" : ""));
    wm.appendChild(sub);
    var xbtn = h("button", "dvh-x", "✕");
    xbtn.title = "关闭 (Esc)";
    head.appendChild(wm); head.appendChild(xbtn);
    var body = h("div", "dvh-body");
    var list = h("div", "dvh-list");
    var page = h("div", "dvh-page");
    body.appendChild(list); body.appendChild(page);
    root.appendChild(head); root.appendChild(body);

    var sel = "__overview";
    var pageToken = 0;

    /* ---- 控件工厂（统一 hacker 样式，doc 绑定） ---- */
    function makeControls() {
      function ctlRow(label) {
        var w = h("div", "dvh-ctl");
        if (label) w.appendChild(h("label", "dvh-lbl", label));
        return w;
      }
      return {
        h: function (t) { return h("div", "dvh-h", t); },
        kv: function (k, v) {
          var d = h("div", "dvh-kv");
          d.appendChild(h("b", null, k + " "));
          d.appendChild(doc.createTextNode(String(v)));
          return d;
        },
        info: function (t) { return h("div", "dvh-kv", t); },
        button: function (text, onClick, kind) {
          var b = h("button", "dvh-btn" + (kind ? " " + kind : ""), text);
          b.addEventListener("click", onClick);
          return b;
        },
        buttons: function () {
          var w = h("div", "dvh-ctl");
          w.style.display = "flex"; w.style.gap = "8px"; w.style.flexWrap = "wrap";
          for (var i = 0; i < arguments.length; i++) w.appendChild(arguments[i]);
          return w;
        },
        switchCtl: function (label, checked, onChange) {
          var w = ctlRow(null);
          w.style.display = "flex"; w.style.alignItems = "center"; w.style.justifyContent = "space-between"; w.style.gap = "10px";
          w.appendChild(h("span", "dvh-lbl", label)).style.margin = "0";
          var sw = h("div", "dvh-sw" + (checked ? " on" : ""));
          sw.appendChild(h("i"));
          sw.addEventListener("click", function () {
            var on = !sw.classList.contains("on");
            sw.classList.toggle("on", on);
            onChange(on);
          });
          w.appendChild(sw);
          w.set = function (v) { sw.classList.toggle("on", !!v); };
          return w;
        },
        seg: function (label, options, value, onChange) {
          var w = ctlRow(label);
          var seg = h("div", "dvh-seg");
          options.forEach(function (o) {
            var b = h("button", o.v === value ? "on" : "", o.t);
            b.addEventListener("click", function () {
              seg.querySelectorAll("button").forEach(function (x) { x.className = ""; });
              b.className = "on";
              onChange(o.v);
            });
            seg.appendChild(b);
          });
          w.appendChild(seg);
          return w;
        },
        select: function (label, options, value, onChange) {
          var w = ctlRow(label);
          var s = h("select", "dvh-sel");
          options.forEach(function (o) {
            var op = h("option", null, o.t);
            op.value = o.v;
            if (o.v === value) op.selected = true;
            s.appendChild(op);
          });
          s.addEventListener("change", function () { onChange(s.value); });
          w.appendChild(s);
          return w;
        },
        range: function (label, min, max, step, value, onChange) {
          var w = ctlRow(label + " (" + value + ")");
          var r = h("input", "dvh-range");
          r.type = "range"; r.min = min; r.max = max; r.step = step; r.value = value;
          r.addEventListener("input", function () {
            w.firstChild.textContent = label + " (" + r.value + ")";
            onChange(Number(r.value));
          });
          w.appendChild(r);
          return w;
        },
        input: function (label, value, placeholder) {
          var w = ctlRow(label);
          var i = h("input", "dvh-inp");
          i.value = value == null ? "" : value;
          if (placeholder) i.placeholder = placeholder;
          w.appendChild(i);
          w.input = i;
          return w;
        },
        textarea: function (label, value, placeholder) {
          var w = ctlRow(label);
          var t = h("textarea", "dvh-ta");
          t.value = value == null ? "" : value;
          if (placeholder) t.placeholder = placeholder;
          t.spellcheck = false;
          w.appendChild(t);
          w.ta = t;
          return w;
        }
      };
    }
    var ctl = makeControls();

    /* ---- 模块列表 ---- */
    function renderList() {
      list.innerHTML = "";
      var ov = h("div", "dvh-mod" + (sel === "__overview" ? " sel" : ""));
      ov.appendChild(h("div", "dvh-name", "⌂ 概览 / 内核"));
      ov.appendChild(h("div", "dvh-meta", "状态 · 更新 · dev 闸 · 线路"));
      ov.addEventListener("click", function () { select("__overview"); });
      list.appendChild(ov);

      var mods = dvh.registry.list().slice().sort(function (a, b) {
        return (a.order || 0) - (b.order || 0) || (a.id < b.id ? -1 : 1);
      });
      mods.forEach(function (m) {
        var on = dvh.isEnabled(m.id);
        var state = dvh.registry.states.get(m.id);
        var mode = dvh.effectiveMode(m.id);
        var gray = dvh.env.hostless && dvh.isHostDep(m);
        var row = h("div", "dvh-mod" + (sel === m.id ? " sel" : "") + (gray ? " gray" : ""));
        var l1 = h("div");
        l1.appendChild(h("span", "dvh-dot" + (state === "error" ? " err" : on ? " on" : "")));
        l1.appendChild(h("span", "dvh-name", (m.aliases && m.aliases[0]) || m.id));
        var badge = h("span", "dvh-badge" + (mode === "resident" ? " res" : ""), mode);
        l1.appendChild(badge);
        row.appendChild(l1);
        row.appendChild(h("div", "dvh-meta", m.id + " · v" + m.version + (gray ? " · 需宿主" : "")));
        var mr = h("div", "dvh-mrow");
        var sw = h("div", "dvh-sw" + (on ? " on" : ""));
        sw.appendChild(h("i"));
        sw.addEventListener("click", function (ev) {
          ev.stopPropagation();
          if (on) dvh.disable(m.id); else dvh.enable(m.id);
        });
        mr.appendChild(sw);
        if (mode === "hot") {
          var ib = h("button", "dvh-btn info", "⚡注入");
          if (gray) ib.disabled = true;
          ib.addEventListener("click", function (ev) { ev.stopPropagation(); dvh.inject(m.id); });
          mr.appendChild(ib);
        }
        row.appendChild(mr);
        row.addEventListener("click", function () { select(m.id); });
        list.appendChild(row);
      });
    }

    /* ---- 页面 ---- */
    function select(id) {
      sel = id;
      renderList();
      renderPage();
    }
    function renderPage() {
      var token = ++pageToken;
      page.innerHTML = "";
      if (sel === "__overview") return renderOverview();
      var m = dvh.registry.defs.get(sel);
      if (!m) return;
      page.appendChild(h("div", "dvh-h", ((m.aliases && m.aliases[0]) || m.id) + " · " + m.id));
      var box = h("div");
      page.appendChild(box);
      var p = dvh.ui._pages.get(sel);
      if (p) return renderModulePage(p, box, m);
      if (m.uiPath) {
        box.appendChild(ctl.info("加载模块 UI…"));
        dvh.loader.loadUi(sel).then(function (p2) {
          if (token !== pageToken) return;
          box.innerHTML = "";
          if (p2) renderModulePage(p2, box, m);
          else renderDefault(box, m);
        }).catch(function () {
          if (token !== pageToken) return;
          box.innerHTML = "";
          renderDefault(box, m);
        });
        return;
      }
      renderDefault(box, m);
    }
    function renderModulePage(p, box, m) {
      try { p.render(box, doc, ctl); }
      catch (e) {
        box.appendChild(ctl.info("页面渲染失败: " + String((e && e.message) || e)));
        renderDefault(box, m);
      }
    }
    function renderDefault(box, m) {
      box.appendChild(ctl.kv("版本", m.version));
      box.appendChild(ctl.kv("模式", dvh.effectiveMode(m.id) + (m.autoInject ? " · autoInject" : "")));
      box.appendChild(ctl.kv("描述", m.description || "-"));
      box.appendChild(ctl.kv("scope", (m.scope || []).join(", ") || "*"));
      box.appendChild(ctl.kv("依赖", (m.depends || []).join(", ") || "无"));
      box.appendChild(ctl.kv("状态", dvh.registry.states.get(m.id) || "未注入"));
      box.appendChild(ctl.buttons(
        ctl.button(dvh.isEnabled(m.id) ? "停用" : "启用", function () {
          if (dvh.isEnabled(m.id)) dvh.disable(m.id); else dvh.enable(m.id);
        }),
        ctl.button("⚡注入", function () { dvh.inject(m.id); }, "info")
      ));
    }
    function renderOverview() {
      page.appendChild(h("div", "dvh-h", "内核状态"));
      var idx = dvh.store.get("index", {}) || {};
      var good = dvh.store.get("mirror:good");
      page.appendChild(ctl.kv("内核版本", dvh.version));
      page.appendChild(ctl.kv("存储模式", dvh.env.storeMode + " / GM " + dvh.env.gmMode));
      page.appendChild(ctl.kv("宿主", dvh.env.hostless ? "无宿主 (dvh.html)" : dvh.env.host));
      page.appendChild(ctl.kv("通道", dvh.CFG.channel + " @ " + dvh.CFG.ref));
      page.appendChild(ctl.kv("索引时间", idx.generated_at || "-"));
      page.appendChild(ctl.kv("模块数", dvh.registry.list().length));
      page.appendChild(ctl.kv("记忆线路", typeof good === "number" ? "#" + good : "未记忆"));
      page.appendChild(ctl.kv("视图档位", (dvh.ui._impl && dvh.ui._impl.tier) || "-"));
      page.appendChild(ctl.buttons(
        ctl.button("检查更新", function () { dvh.checkUpdate(true); }, "info"),
        ctl.button("重载视图", function () {
          if (dvh.ui._impl && dvh.ui._impl.rebuild) dvh.ui._impl.rebuild();
        })
      ));
      page.appendChild(h("div", "dvh-h", "dev 闸"));
      page.appendChild(ctl.switchCtl("dev 模式（日志/重置缓存）", dvh.store.get("dev", false), function (on) {
        dvh.store.set("dev", on);
        dvh.notify("dev 闸", { ok: true, detail: on ? "已开启" : "已关闭" });
        renderPage();
      }));
      if (dvh.store.get("dev", false)) {
        page.appendChild(ctl.buttons(
          ctl.button("重置模块缓存", function () {
            dvh.store.list().forEach(function (k) {
              if (k.indexOf("code:") === 0 || k === "index" || k.indexOf("last:") === 0) dvh.store.del(k);
            });
            dvh.notify("缓存", { ok: true, detail: "已清空，刷新生效", hold: 3000 });
          }, "danger")
        ));
      }
      page.appendChild(h("div", "dvh-h", "镜像线路"));
      dvh.transport.mirrors.gh.forEach(function (u, i) { page.appendChild(ctl.kv("gh#" + i, u)); });
      dvh.transport.mirrors.jsdelivr.forEach(function (u, i) { page.appendChild(ctl.kv("jd#" + (i + 4), u)); });
      page.appendChild(ctl.kv("raw#8", "https://raw.githubusercontent.com/ (末端)"));
    }

    /* ---- 开关 / 事件 ---- */
    function setPE(on) {
      try {
        var fe = (typeof window !== "undefined" && window.frameElement) ? window.frameElement : null;
        if (fe) fe.style.pointerEvents = on ? "auto" : "none";
        else if (mount && mount.host) mount.host.style.pointerEvents = on ? "auto" : "none";
        else if (mount && mount.style && mount.id !== "BODY" && mount !== doc.body) mount.style.pointerEvents = on ? "auto" : "none";
      } catch (e) {}
    }
    function open() { root.classList.add("open"); setPE(true); renderList(); renderPage(); }
    function close() { root.classList.remove("open"); setPE(false); }
    xbtn.addEventListener("click", close);
    doc.addEventListener("keydown", function (e) { if (e.key === "Escape") close(); });

    var subs = [];
    ["module:loaded", "module:enable", "module:disable", "module:error", "registry:register"].forEach(function (ev) {
      subs.push([ev, dvh.bus.on(ev, function () { renderList(); })]);
    });
    subs.push(["ui:page", dvh.bus.on("ui:page", function (e) {
      if (e && e.id === sel) renderPage();
    })]);

    var api = {
      open: open, close: close, select: select,
      isOpen: function () { return root.classList.contains("open"); },
      controls: ctl,
      destroy: function () {
        subs.forEach(function (s) { dvh.bus.off(s[0], s[1]); });
        try { mount.removeChild(root); mount.removeChild(style); } catch (e) {}
      }
    };
    try { window.__dvhView = api; } catch (e) {}
    try {
      if (typeof window !== "undefined" && window.parent && window.parent !== window)
        window.parent.postMessage({ t: "dvh:view:ready" }, "*");
    } catch (e) {}
    return api;
  }

  /* ---- 宿主侧：三档构建 ---- */
  var state = { tier: null, container: null, api: null, building: null };

  function buildIframe() {
    return new Promise(function (res, rej) {
      var f = document.createElement("iframe");
      f.id = "DVH_VIEW";
      f.style.cssText = "position:fixed;inset:0;width:100%;height:100%;border:0;z-index:2147483646;background:transparent;pointer-events:none;";
      var html = "<!DOCTYPE html><html><head><meta charset='utf-8'>" +
        "<meta name='viewport' content='width=device-width,initial-scale=1,viewport-fit=cover'>" +
        "</head><body><script>try{(" + VIEW.toString() + ")(parent.dvh,document,document.body);}catch(e){}<\/script></body></html>";
      var to = setTimeout(function () {
        window.removeEventListener("message", onMsg);
        try { f.parentNode && f.parentNode.removeChild(f); } catch (e) {}
        rej(new Error("视图握手超时(frame-src?)"));
      }, dvh.CFG.handshake || 1500);
      function onMsg(ev) {
        if (ev.data && ev.data.t === "dvh:view:ready" && ev.source === f.contentWindow) {
          clearTimeout(to);
          window.removeEventListener("message", onMsg);
          try {
            state.api = f.contentWindow.__dvhView;
            state.tier = "iframe"; state.container = f;
            res(state.api);
          } catch (e) { rej(e); }
        }
      }
      window.addEventListener("message", onMsg);
      f.srcdoc = html;
      (document.body || document.documentElement).appendChild(f);
    });
  }
  function buildShadow() {
    var hostEl = document.createElement("div");
    hostEl.id = "DVH_VIEW_SHADOW";
    hostEl.style.cssText = "position:fixed;inset:0;z-index:2147483646;pointer-events:none;";
    (document.body || document.documentElement).appendChild(hostEl);
    var shadow = hostEl.attachShadow({ mode: "open" });
    var api = VIEW(dvh, document, shadow);
    state.api = api; state.tier = "shadow"; state.container = hostEl;
    return Promise.resolve(api);
  }
  function buildInline() {
    var el = document.createElement("div");
    el.id = "DVH_VIEW_INLINE";
    el.style.cssText = "position:fixed;inset:0;z-index:2147483646;pointer-events:none;";
    (document.body || document.documentElement).appendChild(el);
    var api = VIEW(dvh, document, el);
    state.api = api; state.tier = "inline"; state.container = el;
    return Promise.resolve(api);
  }
  function ensure() {
    if (state.api && state.container && state.container.isConnected) return Promise.resolve(state.api);
    if (state.building) return state.building;
    if (state.api && state.api.destroy) { try { state.api.destroy(); } catch (e) {} }
    state.api = null; state.container = null;
    state.building = buildIframe()
      .catch(function () { return buildShadow(); })
      .catch(function () { return buildInline(); })
      .then(function (api) {
        state.building = null;
        impl.controls = api.controls;
        impl.tier = state.tier;
        if (dvh.viewport && dvh.viewport.anchor) { try { dvh.viewport.anchor(state.container, { keepCss: false }); } catch (e) {} }
        return api;
      })
      .catch(function (e) { state.building = null; throw e; });
    return state.building;
  }
  function setPE(on) {
    if (state.container) state.container.style.pointerEvents = on ? "auto" : "none";
  }

  var impl = {
    init: function () {},
    tier: null,
    controls: null,
    open: function () {
      return ensure().then(function (api) { api.open(); setPE(true); });
    },
    close: function () { if (state.api) { state.api.close(); setPE(false); } },
    isOpen: function () { return state.api ? state.api.isOpen() : false; },
    rebuild: function () {
      var wasOpen = impl.isOpen();
      impl.close();
      if (state.api && state.api.destroy) { try { state.api.destroy(); } catch (e) {} }
      if (state.container && state.container.parentNode) state.container.parentNode.removeChild(state.container);
      state.api = null; state.container = null;
      if (wasOpen) impl.open();
      dvh.notify("视图", { ok: true, detail: "已重建 (" + (state.tier || "构建中") + ")" });
    },
    _state: state,
    _VIEW: VIEW
  };
  dvh.ui._impl = impl;
  dvh.registry.register("_renderer", impl);
})();