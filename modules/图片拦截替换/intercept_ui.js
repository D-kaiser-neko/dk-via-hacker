/* modules/图片拦截替换 UI（手册 §10.1.10，lazy：打开模块页才加载）
 * 规则表编辑(A to B 行/#注释)、mode 拨杆、同URL刷新开关、EXTRA_CSS、命中计数、restore。
 * 经 dvh.ui.registerPage 注册；render(box, doc, ctl) 在独立视图内执行。
 */
(function () {
  "use strict";
  var dvh = window.dvh; if (!dvh) return;

  var liveUpdaterList = [];
  function liveUpdaterGC() {
    liveUpdaterList = liveUpdaterList.filter(function (u) { return u.el.isConnected; });
  }
  function liveUpdaterRun() {
    liveUpdaterGC();
    liveUpdaterList.forEach(function (u) { try { u.fn(); } catch (e) {} });
  }
  dvh.bus.on("intercept:hit", liveUpdaterRun);
  dvh.bus.on("intercept:map", liveUpdaterRun);

  function render(box, doc, ctl) {
    var store = dvh.store;
    var meta = dvh.registry.defs.get("intercept") || {};
    var cfg = store.get("cfg:intercept", {}) || {};
    function saveCfg(k, v) { cfg[k] = v; store.set("cfg:intercept", cfg); }
    function api() { return dvh.intercept; }

    /* 状态行（live） */
    var stat = ctl.info("");
    function updStat() {
      var a = api();
      stat.textContent = a
        ? "规则 " + a.rules().length + " 条 · 命中 " + a.hits() + " · 坏规则 " + a.state.bad.size +
          " · 映射 " + a.map.size + (a.state.active ? "" : " · 已停用")
        : "未注入（点 ⚡注入 或启用后生效）";
    }
    box.appendChild(stat);
    updStat();
    liveUpdaterList.push({ el: stat, fn: updStat });

    /* 全局规则表 */
    var rulesTa = ctl.textarea(
      "全局规则（A to B，每行一条；# 注释；支持 * 通配与 /regex/；data/blob/about/javascript 自动跳过）",
      store.get("rules:intercept", ""),
      "https://a.com/x.png to https://b.com/y.png\n# 注释行\n*cdn.old.com/* to https://new.com/img.png\n/\\.(jpg|png)$/ to https://new.com/fallback.webp"
    );
    rulesTa.ta.style.minHeight = "150px";
    box.appendChild(rulesTa);
    box.appendChild(ctl.buttons(
      ctl.button("保存并应用", function () {
        store.set("rules:intercept", rulesTa.ta.value);
        var a = api();
        if (a && a.state.active) a.setRules(rulesTa.ta.value);
        else {
          dvh.inject("intercept");
          dvh.notify("图片拦截替换", { ok: true, detail: "规则已保存", hold: 3000 });
        }
        updStat();
      }),
      ctl.button("还原本页", function () { dvh.bus.emit("intercept:restore"); updStat(); }, "danger"),
      ctl.button("强制刷新", function () { dvh.bus.emit("intercept:refresh", {}); }, "info")
    ));

    /* mode 拨杆 */
    box.appendChild(ctl.h("运行模式"));
    box.appendChild(ctl.seg(
      "hot=点击/自动热注入（反应式）；resident=开机 early 全钩子矩阵（零闪现，需刷新生效）",
      [{ v: "hot", t: "hot 反应式" }, { v: "resident", t: "resident 钩子" }],
      dvh.effectiveMode("intercept"),
      function (v) {
        store.set("mode:intercept", v);
        dvh.notify("图片拦截替换", {
          ok: true,
          detail: v === "resident" ? "resident 需刷新页面抢加载期" : "hot 即时生效",
          hold: 3000
        });
      }
    ));

    /* 同 URL 强制刷新 */
    box.appendChild(ctl.h("同 URL 强制刷新"));
    box.appendChild(ctl.switchCtl("允许 A→A 规则（cache-bust / reload 刷新同地址资源）", !!cfg.sameUrlRefresh, function (on) {
      saveCfg("sameUrlRefresh", on);
      if (api()) dvh.bus.emit("intercept:rules", {});
    }));
    box.appendChild(ctl.seg(
      "刷新方式",
      [{ v: "bust", t: "?_=ts" }, { v: "blob", t: "fetch reload→blob(需CORS)" }],
      cfg.refreshMode || "bust",
      function (v) { saveCfg("refreshMode", v); }
    ));

    /* 本域覆盖 */
    box.appendChild(ctl.h("本域覆盖（" + (location.hostname || "local") + "）"));
    var doms = cfg.domains || {};
    var hostKey = location.hostname;
    var useDom = hostKey in doms;
    box.appendChild(ctl.switchCtl("启用本域规则覆盖全局", useDom, function (on) {
      var c = store.get("cfg:intercept", {}) || {};
      c.domains = c.domains || {};
      if (on) c.domains[hostKey] = domTa.ta.value || store.get("rules:intercept", "");
      else delete c.domains[hostKey];
      store.set("cfg:intercept", c);
      cfg = c;
      if (api()) dvh.bus.emit("intercept:rules", {});
    }));
    var domTa = ctl.textarea("本域规则（启用覆盖后以此为准）", doms[hostKey] || "", "同全局格式");
    box.appendChild(domTa);
    box.appendChild(ctl.buttons(
      ctl.button("保存本域规则", function () {
        var c = store.get("cfg:intercept", {}) || {};
        c.domains = c.domains || {};
        if (hostKey in c.domains) {
          c.domains[hostKey] = domTa.ta.value;
          store.set("cfg:intercept", c);
          cfg = c;
          if (api()) dvh.bus.emit("intercept:rules", {});
          dvh.notify("图片拦截替换", { ok: true, detail: "本域规则已保存", hold: 3000 });
        } else {
          dvh.notify("图片拦截替换", { ok: false, detail: "请先启用本域覆盖", hold: 3000 });
        }
      })
    ));

    /* EXTRA_CSS */
    box.appendChild(ctl.h("EXTRA_CSS（注入页面的附加样式，默认空）"));
    var extraTa = ctl.textarea(null, cfg.extraCss || "", "img{image-rendering:auto}");
    box.appendChild(extraTa);
    box.appendChild(ctl.buttons(
      ctl.button("保存 EXTRA_CSS", function () {
        saveCfg("extraCss", extraTa.ta.value);
        dvh.bus.emit("intercept:extra", {});
        dvh.notify("图片拦截替换", { ok: true, detail: "EXTRA_CSS 已应用", hold: 3000 });
      })
    ));

    /* 元信息 */
    box.appendChild(ctl.h("模块信息"));
    box.appendChild(ctl.kv("id / 版本", "intercept · v" + (meta.version || "?")));
    box.appendChild(ctl.kv("默认 mode / autoInject", (meta.mode || "hot") + " / " + (meta.autoInject ? "true" : "false")));
    box.appendChild(ctl.kv("原→新映射", "经 bus(intercept:map) 与 GM 键 map:intercept 暴露供 grab"));
  }

  dvh.ui.registerPage("intercept", { title: "图片拦截替换", render: render });
})();