/* _lib/通知：右下队列，唯一通知入口 dvh.notify（手册 §8/§9；来源 v0.4 Vape 通知）
 * 入 translateX(115%)→0 .45s cubic-bezier(.16,1.3,.3,1) + opacity .35s
 * 出 反向 .32s cubic-bezier(.55,0,.8,.4)；底 2px 主色进度条 width 100→0 linear=hold
 * hold 默认 2600 / 结果 3000；队列堆叠；reduced-motion 瞬时。
 * bus 自动接线在宿主内核（module:loaded/enable/disable/error → dvh.notify）。
 */
(function () {
  "use strict";
  var dvh = window.dvh; if (!dvh) return;

  var NEON = "#55FF55", DANGER = "#FF5555";
  var container = null;
  var MAX = 5;

  function reduced() {
    try { return matchMedia("(prefers-reduced-motion: reduce)").matches; } catch (e) { return false; }
  }
  function ensure() {
    if (container && container.isConnected) return container;
    var existing = document.getElementById("DVH_NOTIFY");
    if (existing) { container = existing; return container; }
    var host = document.body || document.documentElement;
    if (!host) return null;
    container = document.createElement("div");
    container.id = "DVH_NOTIFY";
    container.style.cssText = "position:fixed;right:0;bottom:calc(12px + env(safe-area-inset-bottom,0px));" +
      "display:flex;flex-direction:column;align-items:flex-end;gap:6px;pointer-events:none;z-index:2147483647;";
    host.appendChild(container);
    if (dvh.viewport && dvh.viewport.anchor) { try { dvh.viewport.anchor(container); } catch (e) {} }
    return container;
  }
  function notify(text, opts) {
    opts = opts || {};
    var c = ensure();
    if (!c) { return; }
    var ok = opts.ok !== false;
    var accent = ok ? NEON : DANGER;
    var hold = opts.hold || 2600;
    var rm = reduced();

    while (c.children.length >= MAX) c.removeChild(c.firstChild);

    var card = document.createElement("div");
    card.style.cssText = "position:relative;overflow:hidden;background:#101117f0;border:1px solid #2b3548;" +
      "border-left:3px solid " + accent + ";border-radius:6px 0 0 6px;padding:7px 12px 9px;" +
      "min-width:170px;max-width:280px;box-shadow:0 0 14px " + (ok ? "rgba(85,255,85,.16)" : "rgba(255,85,85,.16)") + ";" +
      "font-family:ui-monospace,Menlo,Consolas,monospace;";

    var line = document.createElement("div");
    line.style.cssText = "display:flex;align-items:baseline;gap:6px;";
    var icon = document.createElement("span");
    icon.textContent = ok ? "✔" : "✘";
    icon.style.cssText = "color:" + accent + ";font-size:12px;flex:none;";
    var name = document.createElement("span");
    name.textContent = String(text == null ? "" : text);
    name.style.cssText = "color:#fff;font-weight:600;font-size:12.5px;word-break:break-all;";
    line.appendChild(icon); line.appendChild(name);
    card.appendChild(line);

    if (opts.detail) {
      var det = document.createElement("div");
      det.textContent = String(opts.detail);
      det.style.cssText = "color:" + accent + ";font-size:11px;margin-top:2px;word-break:break-all;";
      card.appendChild(det);
    }
    var bar = document.createElement("div");
    bar.style.cssText = "position:absolute;left:0;bottom:0;height:2px;width:100%;background:" + accent + ";opacity:.85;";
    card.appendChild(bar);

    if (!rm) {
      card.style.transform = "translateX(115%)";
      card.style.opacity = "0";
    }
    c.appendChild(card);

    if (!rm) {
      requestAnimationFrame(function () {
        card.style.transition = "transform .45s cubic-bezier(.16,1.3,.3,1),opacity .35s ease";
        card.style.transform = "translateX(0)";
        card.style.opacity = "1";
        bar.style.transition = "width " + hold + "ms linear";
        requestAnimationFrame(function () { bar.style.width = "0%"; });
      });
    } else {
      bar.style.width = "0%";
    }

    var gone = false;
    function remove() { if (gone) return; gone = true; try { c.removeChild(card); } catch (e) {} }
    setTimeout(function () {
      if (rm) return remove();
      card.style.transition = "transform .32s cubic-bezier(.55,0,.8,.4),opacity .32s ease";
      card.style.transform = "translateX(115%)";
      card.style.opacity = "0";
      setTimeout(remove, 340);
    }, hold);
    return card;
  }

  var impl = { init: function () {}, notify: notify };
  dvh.notify = notify;
  dvh.registry.register("_notify", impl);
})();