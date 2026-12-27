(function (root, factory) {
  const api = factory();
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.HealthTrend = api;
})(typeof window !== 'undefined' ? window : globalThis, function () {
  'use strict';
  function calculate(values, options = {}) {
    const width = options.width || 340;
    const height = options.height || 210;
    const padding = 34;
    const valid = values.filter((v) => typeof v === 'number' && Number.isFinite(v) && v >= 0);
    const max = Math.max(1, ...valid);
    const points = values.map((value, i) => {
      if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) return null;
      return { x: values.length === 1 ? width / 2 : padding + i * (width - 2 * padding) / (values.length - 1), y: height - padding - value / max * (height - 2 * padding), value };
    });
    return { width, height, padding, max, points };
  }
  return { calculate };
});
