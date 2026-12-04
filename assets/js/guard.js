/* التحقق من البيانات قبل عرضها أو حفظها — يستخدمه الموقع وصفحة الإدارة */
(function () {
  'use strict';

  var USES = ['gaming', 'pro', 'media'];
  var PHOTO_MAX = 700000; /* ~500KB base64 */
  var LOCAL_PHOTO = /^assets\/img\/[A-Za-z0-9._-]{1,80}$/;

  function cleanText(value, max) {
    if (typeof value !== 'string' && typeof value !== 'number') return '';
    var text = String(value)
      .replace(/[\u0000-\u001F\u007F]/g, ' ')   /* control chars */
      .replace(/[\u200B-\u200F\u2028\u2029\uFEFF]/g, '') /* zero width / bidi marks */
      .replace(/\s+/g, ' ')
      .trim();
    if (max && text.length > max) text = text.slice(0, max).trim();
    return text;
  }

  function toNumber(value) {
    if (typeof value === 'number') return value;
    if (typeof value === 'string') {
      var cleaned = value.replace(/[^\d.-]/g, '');
      if (!cleaned) return NaN;
      return Number(cleaned);
    }
    return NaN;
  }

  function clampInt(value, min, max, fallback) {
    var n = Math.round(toNumber(value));
    if (!isFinite(n)) return fallback;
    if (n < min) return min;
    if (n > max) return max;
    return n;
  }

  function clampFloat(value, min, max, fallback) {
    var n = toNumber(value);
    if (!isFinite(n)) return fallback;
    if (n < min) return min;
    if (n > max) return max;
    return Math.round(n * 10) / 10;
  }

  function isPhoto(value) {
    if (typeof value !== 'string') return false;
    if (!/^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(value)) return false;
    return value.length <= PHOTO_MAX;
  }

  function isLocalPhoto(value) {
    return typeof value === 'string' && LOCAL_PHOTO.test(value);
  }

  function photoOf(value) {
    if (isPhoto(value)) return value;
    if (isLocalPhoto(value)) return value;
    return '';
  }

  function sanitizeLaptop(raw) {
    if (!raw || typeof raw !== 'object') return null;
    var brand = cleanText(raw.brand, 30);
    var model = cleanText(raw.model, 60);
    if (!brand || !model) return null;

    var price = clampInt(raw.price, 1, 10000000, 0);
    if (!price) return null;

    var uses = Array.isArray(raw.use) ? raw.use.filter(function (u) {
      return USES.indexOf(u) !== -1;
    }) : [];

    var id = cleanText(raw.id, 40).replace(/[^A-Za-z0-9_-]/g, '');
    if (!id) id = 'L' + Math.random().toString(36).slice(2, 10);

    return {
      id: id,
      number: clampInt(raw.number, 0, 1000000, 0),
      brand: brand,
      model: model,
      tier: clampInt(raw.tier, 1, 3, 1),
      price: price,
      cpu: cleanText(raw.cpu, 60),
      gpu: cleanText(raw.gpu, 60),
      gpuFamily: cleanText(raw.gpuFamily, 30),
      ram: cleanText(raw.ram, 40),
      ramGB: clampInt(raw.ramGB, 0, 4096, 0),
      disk: cleanText(raw.disk, 40),
      storageGB: clampInt(raw.storageGB, 0, 8192, 0),
      screen: cleanText(raw.screen, 40),
      screenInch: clampFloat(raw.screenInch, 0, 32, 0),
      hz: raw.hz === null || raw.hz === '' || raw.hz === undefined ? null : clampInt(raw.hz, 30, 1000, null),
      photo: photoOf(raw.photo),
      use: uses
    };
  }

  function sanitizeStore(raw) {
    var store = { version: 1, updated: '', tiers: {}, laptops: [] };
    if (!raw || typeof raw !== 'object') return store;

    store.updated = cleanText(raw.updated, 20);

    if (raw.tiers && typeof raw.tiers === 'object') {
      [1, 2, 3].forEach(function (k) {
        var v = raw.tiers[k] || raw.tiers[String(k)];
        if (v) store.tiers[k] = cleanText(v, 80);
      });
    }

    if (Array.isArray(raw.laptops)) {
      raw.laptops.slice(0, 500).forEach(function (item) {
        var clean = sanitizeLaptop(item);
        if (clean) store.laptops.push(clean);
      });
    }
    return store;
  }

  window.SheikhGuard = {
    USES: USES,
    PHOTO_MAX: PHOTO_MAX,
    cleanText: cleanText,
    clampInt: clampInt,
    clampFloat: clampFloat,
    isPhoto: isPhoto,
    isLocalPhoto: isLocalPhoto,
    sanitizeLaptop: sanitizeLaptop,
    sanitizeStore: sanitizeStore
  };
})();
