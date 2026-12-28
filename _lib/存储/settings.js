/* _lib/存储 — GM↔local 适配（内核已提供原始层）、分节、defaults 合并。来源：抓取 store/S/saveS/DEFAULTS；拦截配置。 */
(function () {
  'use strict';
  var dvh = window.dvh;
  dvh.registry.register({
    id: '_settings', internal: true, __impl: true, load: 'early',
    init: function () {
      /* settings(id, DEFAULTS) → {S, save, reset, set}；S 为合并后的活对象 */
      dvh.store.settings = function (id, defaults) {
        var sec = dvh.store.section(id);
        var S = sec.merge(defaults);
        function save() { Object.keys(S).forEach(function (k) { sec.set(k, S[k]); }); }
        return {
          S: S,
          save: save,
          set: function (k, v) { S[k] = v; sec.set(k, v); },
          reset: function (extra) {
            Object.keys(S).forEach(function (k) { delete S[k]; });
            Object.assign(S, defaults, extra || {});
            save();
          }
        };
      };
    }
  });
})();
