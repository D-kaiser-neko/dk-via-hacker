/* _lib/钩子 — 幂等注册表 + canvas drawImage 守卫（默认 off，opt-in 才 early）。来源：两份脚本防重标志 + 抓取 canvas 守卫。 */
(function () {
  'use strict';
  var dvh = window.dvh;
  dvh.registry.register({
    id: '_hooks', internal: true, __impl: true, load: 'early',
    init: function () {
      var installed = {};
      var guardActive = false;
      var hooks = {
        register: function (name, installFn) {
          if (installed[name]) return false;
          installed[name] = true;
          try { installFn(); } catch (e) { installed[name] = false; throw e; }
          return true;
        },
        isInstalled: function (name) { return !!installed[name]; },
        list: function () { return Object.keys(installed); },
        /* canvas 守卫：拦跨域 drawImage 保持画布可导出。默认 off。 */
        canvasGuard: function (on) {
          guardActive = !!on;
          if (!guardActive) return;
          hooks.register('canvas-guard', function () {
            if (typeof HTMLCanvasElement === 'undefined') return;
            var cp = HTMLCanvasElement.prototype;
            if (!cp.toDataURL_) cp.toDataURL_ = cp.toDataURL;
            var ctxp = CanvasRenderingContext2D.prototype;
            if (!ctxp.drawImage_) {
              ctxp.drawImage_ = ctxp.drawImage;
              ctxp.drawImage = function () {
                if (guardActive) {
                  var srcEl = arguments[0];
                  var src = srcEl && srcEl.src;
                  if (typeof src === 'string' && src.indexOf('http') === 0 &&
                    location.origin !== src.slice(0, src.indexOf('/', 8)) && !srcEl.crossOrigin) {
                    return;
                  }
                }
                return this.drawImage_.apply(this, arguments);
              };
            }
          });
        },
        canvasGuardActive: function () { return guardActive; }
      };
      dvh.hooks = hooks;
      /* opt-in：cfg:hooks.canvasGuard 为 true 才在 early 安装 */
      if (dvh.store.section('hooks').get('canvasGuard', false)) hooks.canvasGuard(true);
    }
  });
})();
