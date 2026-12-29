/* _lib/存储：GM↔local 分节/merge（手册 §9；内核已做 GM→local→memory 降级，这里提供分节助手） */
(function () {
  "use strict";
  var dvh = window.dvh; if (!dvh) return;

  function S(section) {
    var key = section;
    return {
      all: function () { return dvh.store.get(key, {}) || {}; },
      get: function (k, d) { var o = this.all(); return (k in o) ? o[k] : d; },
      set: function (k, v) { var o = this.all(); o[k] = v; dvh.store.set(key, o); },
      merge: function (obj) { dvh.store.set(key, Object.assign(this.all(), obj || {})); },
      del: function (k) { var o = this.all(); delete o[k]; dvh.store.set(key, o); },
      raw: function (v) { if (v === undefined) return dvh.store.get(key); dvh.store.set(key, v); }
    };
  }
  function saveS(section, obj) { S(section).merge(obj); }

  var impl = { init: function () {}, S: S, saveS: saveS };
  dvh.storage = impl;
  dvh.registry.register("_storage", impl);
})();