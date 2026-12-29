/* _lib/钩子：幂等注册表 + canvas 守卫（手册 §9/§13⑤⑨）
 * 仅 opt-in proactive（intercept resident）与守卫使用；默认不装任何侵入钩子。
 * 注册表挂 window.__DVH_HOOKS__，跨多次注入幂等；不反复卸原型。
 */
(function () {
  "use strict";
  var dvh = window.dvh; if (!dvh) return;

  var H = window.__DVH_HOOKS__ || (window.__DVH_HOOKS__ = { installed: {}, canvasSources: new WeakMap() });

  function register(name, installer) {
    if (H.installed[name]) return false;
    try { installer(); H.installed[name] = true; return true; }
    catch (e) { return false; }
  }
  function isInstalled(name) { return !!H.installed[name]; }

  /* canvas 守卫：默认 off。开启后仅记录 drawImage 来源（供 grab 污染回退），不拦截绘制。 */
  function canvasGuard(on) {
    if (!on) return false;
    return register("canvas:drawImage-record", function () {
      var proto = CanvasRenderingContext2D.prototype;
      var orig = proto.drawImage;
      proto.drawImage = function (src) {
        try {
          var url = src && (src.currentSrc || src.src || (src.tagName === "CANVAS" ? null : src.href));
          if (url) {
            var list = H.canvasSources.get(this.canvas) || [];
            if (list.indexOf(url) < 0) list.push(url);
            H.canvasSources.set(this.canvas, list);
          }
        } catch (e) {}
        return orig.apply(this, arguments);
      };
    });
  }
  function canvasSources(canvas) { return H.canvasSources.get(canvas) || []; }

  /* 属性 setter 钩子助手（供 intercept opt-in resident 矩阵复用） */
  function hookProp(proto, prop, map) {
    var d = Object.getOwnPropertyDescriptor(proto, prop);
    if (!d || !d.set || d.set.__dvhHooked) return false;
    var origSet = d.set, origGet = d.get;
    var newSet = function (v) {
      var nv = map(v, this, prop);
      return origSet.call(this, nv == null ? v : nv);
    };
    newSet.__dvhHooked = true;
    Object.defineProperty(proto, prop, {
      configurable: true, enumerable: d.enumerable,
      get: origGet, set: newSet
    });
    return true;
  }

  var impl = {
    init: function () {},
    register: register, isInstalled: isInstalled,
    canvasGuard: canvasGuard, canvasSources: canvasSources, hookProp: hookProp,
    _H: H
  };
  dvh.hooks = impl;
  dvh.registry.register("_hooks", impl);
})();