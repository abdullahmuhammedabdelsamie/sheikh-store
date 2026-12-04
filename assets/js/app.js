(function () {
  'use strict';

  var STORE_KEY = 'sheikh:data:v1';
  var WHATS_NUMBER = '201202044187';

  /* ---------- data ---------- */
  var GUARD = window.SheikhGuard;

  function loadStore() {
    var raw = null;
    try { raw = localStorage.getItem(STORE_KEY); } catch (e) { raw = null; }
    if (raw) {
      try {
        var stored = GUARD.sanitizeStore(JSON.parse(raw));
        if (stored.laptops.length) return stored;
      } catch (e) { /* broken storage: fall back to the file */ }
    }
    return GUARD.sanitizeStore(window.STORE_DATA || {});
  }

  var store = loadStore();
  var LAPTOPS = store.laptops.slice();
  var TIERS = store.tiers || {};

  var USE_LABELS = { gaming: 'ألعاب', pro: 'شغل هندسي', media: 'أفلام وتصميم' };

  /* ---------- helpers ---------- */
  function norm(text) {
    return String(text == null ? '' : text)
      .replace(/[\u064B-\u0652\u0670\u0640]/g, '')
      .replace(/[أإآٱ]/g, 'ا')
      .replace(/ة/g, 'ه')
      .replace(/ى/g, 'ي')
      .replace(/[٠-٩]/g, function (d) { return String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)); })
      .toLowerCase()
      .trim();
  }

  function money(n) { return Number(n || 0).toLocaleString('en-US'); }

  function photoSrc(laptop) {
    var key = String((laptop && laptop.photo) || '').split('/').pop().replace(/\.(jpg|jpeg|png|webp|svg)$/i, '');
    var photos = window.STORE_PHOTOS || {};
    return photos[key] || (laptop && laptop.photo) || '';
  }

  function el(id) { return document.getElementById(id); }

  var toastTimer;
  function toast(msg) {
    var t = el('toast');
    t.textContent = msg;
    t.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { t.classList.remove('show'); }, 2200);
  }

  function waLink(laptop) {
    var msg = 'السلام عليكم، عايز أستفسر عن ' + laptop.brand + ' ' + laptop.model +
      ' (' + laptop.cpu + ' / ' + laptop.gpu + ') بسعر ' + money(laptop.price) + ' جنيه من الموقع.';
    return 'https://wa.me/' + WHATS_NUMBER + '?text=' + encodeURIComponent(msg);
  }

  /* ---------- filter state ---------- */
  var prices = LAPTOPS.map(function (l) { return Number(l.price) || 0; });
  var PRICE_MIN = prices.length ? Math.min.apply(null, prices) : 0;
  var PRICE_MAX = prices.length ? Math.max.apply(null, prices) : 0;

  var state = {
    q: '',
    tier: 'all',
    brands: [],
    uses: [],
    screen: 'all',
    ram: 'all',
    maxPrice: PRICE_MAX,
    sort: 'cheap'
  };

  /* ---------- build filter options ---------- */
  function uniqueSorted(values, sorter) {
    var seen = {};
    var out = [];
    values.forEach(function (v) {
      var key = String(v);
      if (v == null || v === '' || seen[key]) return;
      seen[key] = 1;
      out.push(v);
    });
    return sorter ? out.sort(sorter) : out.sort();
  }

  var BRANDS = uniqueSorted(LAPTOPS.map(function (l) { return l.brand; }));
  var USES = uniqueSorted(
    LAPTOPS.reduce(function (acc, l) { return acc.concat(l.use || []); }, [])
  );
  var RAMS = uniqueSorted(LAPTOPS.map(function (l) { return Number(l.ramGB) || 0; }).filter(Boolean), function (a, b) { return a - b; });

  function makeOpts(container, items, group, labelFn) {
    if (!container) return;
    container.innerHTML = '';
    var allBtn = document.createElement('button');
    allBtn.type = 'button';
    allBtn.className = 'fopt';
    allBtn.dataset.value = 'all';
    allBtn.setAttribute('aria-pressed', 'true');
    allBtn.textContent = labelFn('all');
    container.appendChild(allBtn);

    items.forEach(function (item) {
      var b = document.createElement('button');
      b.type = 'button';
      b.className = 'fopt';
      b.dataset.value = String(item);
      b.setAttribute('aria-pressed', 'false');
      b.textContent = labelFn(item);
      container.appendChild(b);
    });

    container.addEventListener('click', function (ev) {
      var btn = ev.target.closest('.fopt');
      if (!btn) return;
      var value = btn.dataset.value;
      if (group === 'brand' || group === 'use') {
        var list = group === 'brand' ? state.brands : state.uses;
        if (value === 'all') {
          list.length = 0;
        } else {
          var idx = list.indexOf(value);
          if (idx === -1) list.push(value); else list.splice(idx, 1);
        }
      } else {
        state[group] = value;
      }
      render();
    });
  }

  makeOpts(el('brandOpts'), BRANDS, 'brand', function (v) { return v === 'all' ? 'كل الماركات' : v; });
  makeOpts(el('useOpts'), USES, 'use', function (v) { return v === 'all' ? 'كل الاستخدامات' : (USE_LABELS[v] || v); });
  makeOpts(el('ramOpts'), RAMS, 'ram', function (v) { return v === 'all' ? 'كل الرامات' : (v + ' جيجا'); });

  /* tier + screen groups are static buttons in the markup */
  Array.prototype.forEach.call(document.querySelectorAll('.fopts[data-group="tier"], .fopts[data-group="screen"]'), function (box) {
    var group = box.dataset.group;
    box.addEventListener('click', function (ev) {
      var btn = ev.target.closest('.fopt');
      if (!btn) return;
      state[group] = btn.dataset.value;
      render();
    });
  });

  /* ---------- price slider ---------- */
  var range = el('priceRange');
  var steps = 40;
  if (range) {
    range.min = '0';
    range.max = String(steps);
    range.value = String(steps);
    range.addEventListener('input', function () {
      var pct = Number(range.value) / steps;
      state.maxPrice = Math.round(PRICE_MIN + (PRICE_MAX - PRICE_MIN) * pct);
      updatePriceLabels();
      render();
    });
  }
  function updatePriceLabels() {
    if (el('priceValue')) el('priceValue').textContent = money(state.maxPrice) + ' جنيه';
    if (el('priceMinLabel')) el('priceMinLabel').textContent = 'من ' + money(PRICE_MIN) + ' جنيه';
  }

  /* ---------- search ---------- */
  var qInput = el('q');
  var searchBox = el('searchBox');
  qInput.addEventListener('input', function () {
    state.q = qInput.value;
    searchBox.classList.toggle('has-value', !!qInput.value);
    render();
  });
  el('qClear').addEventListener('click', function () {
    qInput.value = '';
    state.q = '';
    searchBox.classList.remove('has-value');
    qInput.focus();
    render();
  });

  el('sort').addEventListener('change', function (ev) {
    state.sort = ev.target.value;
    render();
  });

  /* ---------- filter logic ---------- */
  function matches(laptop) {
    if (state.tier !== 'all' && String(laptop.tier) !== String(state.tier)) return false;
    if (state.brands.length && state.brands.indexOf(String(laptop.brand)) === -1) return false;
    if (state.uses.length) {
      var lu = laptop.use || [];
      var hit = state.uses.some(function (u) { return lu.indexOf(u) !== -1; });
      if (!hit) return false;
    }
    if (state.screen !== 'all') {
      var inch = Number(laptop.screenInch) || 0;
      if (state.screen === '14' && inch > 14.5) return false;
      if (state.screen === '15' && (inch < 14.6 || inch > 16.4)) return false;
      if (state.screen === '17' && inch < 16.5) return false;
    }
    if (state.ram !== 'all' && String(laptop.ramGB) !== String(state.ram)) return false;
    if (Number(laptop.price) > state.maxPrice) return false;

    var q = norm(state.q);
    if (!q) return true;
    var hay = norm([
      laptop.brand, laptop.model, laptop.cpu, laptop.gpu, laptop.gpuFamily,
      laptop.ram, laptop.disk, laptop.screen, TIERS[laptop.tier] || '',
      (laptop.use || []).map(function (u) { return USE_LABELS[u] || u; }).join(' ')
    ].join(' '));
    return q.split(/\s+/).every(function (part) { return hay.indexOf(part) !== -1; });
  }

  function sortList(list) {
    var copy = list.slice();
    switch (state.sort) {
      case 'expensive': copy.sort(function (a, b) { return b.price - a.price; }); break;
      case 'ram': copy.sort(function (a, b) { return (b.ramGB - a.ramGB) || (a.price - b.price); }); break;
      case 'storage': copy.sort(function (a, b) { return (b.storageGB - a.storageGB) || (a.price - b.price); }); break;
      case 'new': copy.sort(function (a, b) { return (b.number || 0) - (a.number || 0); }); break;
      default: copy.sort(function (a, b) { return a.price - b.price; });
    }
    return copy;
  }

  /* ---------- active chips ---------- */
  function activeFilters() {
    var chips = [];
    if (state.q.trim()) chips.push({ label: 'بحث: ' + state.q.trim(), clear: function () { state.q = ''; qInput.value = ''; searchBox.classList.remove('has-value'); } });
    if (state.tier !== 'all') chips.push({ label: 'الفئة ' + (state.tier === '1' ? 'الأولى' : state.tier === '2' ? 'الثانية' : 'الثالثة'), clear: function () { state.tier = 'all'; } });
    state.brands.forEach(function (b) { chips.push({ label: b, clear: function () { state.brands = state.brands.filter(function (x) { return x !== b; }); } }); });
    state.uses.forEach(function (u) { chips.push({ label: USE_LABELS[u] || u, clear: function () { state.uses = state.uses.filter(function (x) { return x !== u; }); } }); });
    if (state.screen !== 'all') {
      var sl = state.screen === '14' ? '14 بوصة وأصغر' : state.screen === '15' ? '15–16 بوصة' : '17 بوصة وأكبر';
      chips.push({ label: sl, clear: function () { state.screen = 'all'; } });
    }
    if (state.ram !== 'all') chips.push({ label: state.ram + ' جيجا رام', clear: function () { state.ram = 'all'; } });
    if (state.maxPrice < PRICE_MAX) chips.push({ label: 'حتى ' + money(state.maxPrice) + ' جنيه', clear: function () { state.maxPrice = PRICE_MAX; if (range) range.value = String(steps); } });
    return chips;
  }

  function resetAll() {
    state.q = ''; qInput.value = ''; searchBox.classList.remove('has-value');
    state.tier = 'all'; state.brands = []; state.uses = []; state.screen = 'all'; state.ram = 'all';
    state.maxPrice = PRICE_MAX;
    if (range) range.value = String(steps);
    render();
  }

  el('resetAll').addEventListener('click', resetAll);
  el('emptyReset').addEventListener('click', resetAll);
  el('sideReset').addEventListener('click', resetAll);

  /* ---------- render ---------- */
  function cardEl(laptop) {
    var card = document.createElement('article');
    card.className = 'card';

    var media = document.createElement('div');
    media.className = 'card-media';
    var img = document.createElement('img');
    img.src = photoSrc(laptop);
    img.alt = laptop.brand + ' ' + laptop.model;
    img.loading = 'lazy';
    media.appendChild(img);

    var body = document.createElement('div');
    body.className = 'card-body';

    var tier = document.createElement('span');
    tier.className = 'card-tier';
    tier.textContent = 'الفئة ' + (laptop.tier === 1 ? 'الأولى' : laptop.tier === 2 ? 'الثانية' : 'الثالثة');

    var brand = document.createElement('div');
    brand.className = 'card-brand';
    brand.textContent = laptop.brand;

    var model = document.createElement('h3');
    model.className = 'card-model';
    model.textContent = laptop.model;

    var specs = document.createElement('ul');
    specs.className = 'card-specs';
    [laptop.cpu, laptop.gpu, laptop.ram, laptop.disk].forEach(function (s) {
      if (!s) return;
      var li = document.createElement('li');
      li.textContent = s;
      specs.appendChild(li);
    });

    var price = document.createElement('div');
    price.className = 'card-price';
    price.textContent = money(laptop.price) + ' ';
    var priceCur = document.createElement('span');
    priceCur.className = 'cur';
    priceCur.textContent = 'جنيه';
    price.appendChild(priceCur);

    body.appendChild(tier);
    body.appendChild(brand);
    body.appendChild(model);
    body.appendChild(specs);
    body.appendChild(price);

    var actions = document.createElement('div');
    actions.className = 'card-actions';
    var details = document.createElement('button');
    details.type = 'button';
    details.className = 'btn btn-ghost';
    details.textContent = 'التفاصيل';
    details.addEventListener('click', function () { openProduct(laptop); });
    var wa = document.createElement('a');
    wa.className = 'btn btn-primary';
    wa.href = waLink(laptop);
    wa.target = '_blank';
    wa.rel = 'noopener';
    wa.textContent = 'اطلب';
    actions.appendChild(details);
    actions.appendChild(wa);

    card.appendChild(media);
    card.appendChild(body);
    card.appendChild(actions);
    return card;
  }

  function render() {
    var list = sortList(LAPTOPS.filter(matches));
    var grid = el('grid');
    grid.innerHTML = '';
    list.forEach(function (l) { grid.appendChild(cardEl(l)); });

    var countBox = el('count');
    countBox.textContent = '';
    var countNum = document.createElement('b');
    countNum.textContent = String(list.length);
    countBox.appendChild(countNum);
    countBox.appendChild(document.createTextNode(' من ' + LAPTOPS.length + ' جهاز'));
    el('empty').hidden = list.length !== 0;

    /* chips */
    var chips = activeFilters();
    var chipsBox = el('chips');
    chipsBox.innerHTML = '';
    chips.forEach(function (c) {
      var chip = document.createElement('span');
      chip.className = 'chip';
      chip.appendChild(document.createTextNode(c.label));
      var x = document.createElement('button');
      x.type = 'button';
      x.setAttribute('aria-label', 'شيل فلتر ' + c.label);
      x.textContent = '✕';
      x.addEventListener('click', function () { c.clear(); render(); });
      chip.appendChild(x);
      chipsBox.appendChild(chip);
    });

    /* state sync */
    el('resetAll').hidden = chips.length === 0;
    el('sideReset').disabled = chips.length === 0;
    el('filtersBadge').textContent = chips.length ? '(' + chips.length + ')' : '';

    Array.prototype.forEach.call(document.querySelectorAll('.fopts[data-group="tier"], .fopts[data-group="screen"]'), function (box) {
      var group = box.dataset.group;
      Array.prototype.forEach.call(box.querySelectorAll('.fopt'), function (b) {
        b.setAttribute('aria-pressed', String(b.dataset.value === String(state[group])));
      });
    });
    ['brand', 'use', 'ram'].forEach(function (group) {
      var box = el(group === 'brand' ? 'brandOpts' : group === 'use' ? 'useOpts' : 'ramOpts');
      if (!box) return;
      Array.prototype.forEach.call(box.querySelectorAll('.fopt'), function (b) {
        var v = b.dataset.value;
        var on = v === 'all'
          ? (group === 'ram' ? state.ram === 'all' : (group === 'brand' ? state.brands.length === 0 : state.uses.length === 0))
          : (group === 'ram' ? state.ram === v : (group === 'brand' ? state.brands.indexOf(v) !== -1 : state.uses.indexOf(v) !== -1));
        b.setAttribute('aria-pressed', String(on));
      });
    });
    updatePriceLabels();
  }

  /* ---------- product dialog ---------- */
  var pd = el('pd');
  var current = null;

  function openProduct(laptop) {
    current = laptop;
    el('pdImg').src = photoSrc(laptop);
    el('pdImg').alt = laptop.brand + ' ' + laptop.model;
    el('pdBrand').textContent = laptop.brand;
    el('pdTitle').textContent = laptop.model;
    var pdPrice = el('pdPrice');
    pdPrice.textContent = money(laptop.price) + ' ';
    var pdCur = document.createElement('span');
    pdCur.className = 'cur';
    pdCur.textContent = 'جنيه';
    pdPrice.appendChild(pdCur);
    el('pdWhats').href = waLink(laptop);

    var rows = [
      ['الفئة', 'الفئة ' + (laptop.tier === 1 ? 'الأولى' : laptop.tier === 2 ? 'الثانية' : 'الثالثة')],
      ['المعالج', laptop.cpu],
      ['كارت الشاشة', laptop.gpu],
      ['الرام', laptop.ram],
      ['التخزين', laptop.disk],
      ['الشاشة', laptop.screen],
      ['الاستخدام', (laptop.use || []).map(function (u) { return USE_LABELS[u] || u; }).join(' · ')],
      ['الحالة', 'كسر زيرو — مستعمل بحالة ممتازة']
    ];
    var tbody = el('pdSpecs');
    tbody.innerHTML = '';
    rows.forEach(function (r) {
      if (!r[1]) return;
      var tr = document.createElement('tr');
      var th = document.createElement('th');
      th.scope = 'row';
      th.textContent = r[0];
      var td = document.createElement('td');
      td.textContent = r[1];
      tr.appendChild(th);
      tr.appendChild(td);
      tbody.appendChild(tr);
    });

    if (typeof pd.showModal === 'function') pd.showModal();
    else pd.setAttribute('open', '');
  }

  el('pdClose').addEventListener('click', function () { pd.close ? pd.close() : pd.removeAttribute('open'); });
  pd.addEventListener('click', function (ev) {
    if (ev.target === pd) pd.close();
  });
  el('pdShare').addEventListener('click', function () {
    if (!current) return;
    var text = current.brand + ' ' + current.model + ' — ' + current.cpu + ' / ' + current.gpu + ' / ' + current.ram + ' / ' + current.disk + ' — ' + money(current.price) + ' جنيه';
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(function () { toast('تم نسخ بيانات الجهاز'); }, function () { fallbackCopy(text); });
    } else {
      fallbackCopy(text);
    }
  });

  function fallbackCopy(text) {
    var ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', '');
    ta.className = 'copy-area';
    document.body.appendChild(ta);
    ta.select();
    try { document.execCommand('copy'); toast('تم نسخ بيانات الجهاز'); }
    catch (e) { toast('مش قادر أنسخ، اكتبها يدوي'); }
    document.body.removeChild(ta);
  }

  /* ---------- mobile drawer ---------- */
  var side = el('side');
  var backdrop = el('drawerBackdrop');
  var toggle = el('filtersToggle');

  function setDrawer(open) {
    side.classList.toggle('open', open);
    backdrop.classList.toggle('open', open);
    toggle.setAttribute('aria-expanded', String(open));
    document.body.classList.toggle('no-scroll', open);
    if (open) {
      var first = side.querySelector('.fopt');
      if (first) first.focus();
    }
  }

  toggle.addEventListener('click', function () { setDrawer(!side.classList.contains('open')); });
  backdrop.addEventListener('click', function () { setDrawer(false); });
  el('drawerApply').addEventListener('click', function () { setDrawer(false); });
  document.addEventListener('keydown', function (ev) {
    if (ev.key === 'Escape' && side.classList.contains('open')) setDrawer(false);
  });

  /* ---------- header CTA + stats ---------- */
  el('headWhats').href = 'https://wa.me/' + WHATS_NUMBER + '?text=' + encodeURIComponent('السلام عليكم، عايز أستفسر عن الأجهزة المتاحة عندكم.');
  el('statCount').textContent = String(LAPTOPS.length);

  render();
})();
