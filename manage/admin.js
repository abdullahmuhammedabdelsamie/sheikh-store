/* لوحة إدارة الأجهزة — نسخة أونلاين (بتنشر على GitHub Pages عن طريق Cloudflare Worker) */
(function () {
  'use strict';

  var WORKER = 'https://sheikh-admin.abdullah-muhammed-abdelsamie.workers.dev';   /* ← رابط الـ Worker */
  var K_KEY = 'ss_admin_key';
  var K_DRAFT = 'ss_draft_v1';

  var PHOTO_MAX = 400000;
  var PHOTO_FILE_MAX = 8 * 1024 * 1024;
  var ALLOWED_TYPES = ['image/jpeg', 'image/png', 'image/webp'];

  var GUARD = window.SheikhGuard;
  var key = '';
  var store = null;
  var syncedJSON = '';
  var editingId = null;
  var pendingPhoto = null;

  function el(id) { return document.getElementById(id); }

  var toastTimer;
  function toast(msg) {
    var t = el('toast');
    if (!t) return;
    t.textContent = msg;
    t.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { t.classList.remove('show'); }, 2600);
  }

  function setState(msg, kind) {
    var node = el('publishState');
    node.textContent = msg;
    node.className = 'publish-state' + (kind ? ' ' + kind : '');
  }

  /* ---------------- المفتاح من الرابط ---------------- */
  function readKey() {
    var fromUrl = '';
    try { fromUrl = new URLSearchParams(location.search).get('k') || ''; } catch (e) { fromUrl = ''; }
    if (fromUrl) {
      try { sessionStorage.setItem(K_KEY, fromUrl); } catch (e) { /* ignore */ }
      return fromUrl;
    }
    try { return sessionStorage.getItem(K_KEY) || ''; } catch (e) { return ''; }
  }

  /* ---------------- البيانات ---------------- */
  var HEADER = '/* بيانات كتالوج الشيخ ستور — ملف data.js */\n';

  function serialize(s) {
    return HEADER + 'window.STORE_DATA = ' + JSON.stringify(s, null, 2).replace(/<\//g, '<\\/') + ';\n';
  }

  function parseDataFile(text) {
    var start = text.indexOf('{');
    var end = text.lastIndexOf('}');
    if (start === -1 || end <= start) return null;
    try { return JSON.parse(text.slice(start, end + 1)); } catch (e) { return null; }
  }

  function isDirty() { return serialize(store) !== syncedJSON; }

  function refreshDirty() {
    var dirty = isDirty();
    el('publishBtn').textContent = dirty ? 'نشر التغييرات على الموقع' : 'نشر على الموقع';
    var note = el('publishNote');
    if (dirty) {
      note.hidden = false;
      note.textContent = 'في تعديلات لسه متنشرتش. اضغط "نشر التغييرات على الموقع" علشان تظهر للناس.';
    } else if (!note.querySelector('a')) {
      note.hidden = true;
      note.textContent = '';
    }
  }

  function readJSON(k, fallback) {
    try { var raw = localStorage.getItem(k); return raw ? JSON.parse(raw) : fallback; }
    catch (e) { return fallback; }
  }
  function writeJSON(k, v) {
    try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch (e) { return false; }
  }

  function loadDraft() {
    var draft = readJSON(K_DRAFT, null);
    if (!draft || !draft.laptops) return null;
    return GUARD.sanitizeStore(draft);
  }

  /* ---------------- النشر ---------------- */
  function errorText(err) {
    switch (err) {
      case 'bad_key': return 'الرابط اللي فتحت بيه الصفحة مش صح (أو اتغير). خد الرابط الكامل من صاحب الموقع.';
      case 'rate_limited': return 'محاولات نشر كتير في وقت قصير. استنى شوية وجرب تاني.';
      case 'locked': return 'محاولات كتير. استنى ربع ساعة وجرب تاني.';
      case 'not_configured': return 'خدمة النشر لسه مش متظبطة. كلّم صاحب الموقع.';
      case 'too_large': return 'البيانات كبيرة أوي. صغّر الصور وجرب تاني.';
      case 'bad_store': return 'البيانات مش مظبوطة. جرب تحدّث الصفحة وجرب تاني.';
      case 'read_failed':
      case 'commit_failed': return 'GitHub رفض التحديث. جرب تاني بعد شوية.';
      case 'too_many': return 'عدد الأجهزة كبير أوي.';
      default: return 'حصلت مشكلة مش متوقعة. جرب تاني.';
    }
  }

  function publish() {
    var text = serialize(store);
    setState('بنشر على الموقع…');
    el('publishBtn').disabled = true;

    fetch(WORKER + '/publish', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ key: key, store: store }),
      cache: 'no-store'
    }).then(function (res) {
      return res.json().catch(function () { return {}; }).then(function (data) {
        return { status: res.status, data: data };
      });
    }).then(function (r) {
      el('publishBtn').disabled = false;
      if (r.status === 200 && r.data && r.data.ok) {
        syncedJSON = text;
        writeJSON(K_DRAFT, store);
        refreshDirty();
        setState('تم النشر ✓ الموقع بيتحدّث خلال دقيقة–دقيقتين.', 'ok');
        var note = el('publishNote');
        note.hidden = false;
        note.textContent = '';
        note.appendChild(document.createTextNode('لو لسه مش شايف التغيير: افتح الموقع واعمل تحديث للصفحة بعد دقيقة. '));
        if (r.data.commit) {
          var a = document.createElement('a');
          a.href = r.data.commit;
          a.target = '_blank';
          a.rel = 'noopener';
          a.textContent = 'شوف التحديث على GitHub';
          note.appendChild(a);
        }
        toast('تم النشر');
        return;
      }
      setState(errorText(r.data && r.data.error), 'err');
    }).catch(function () {
      el('publishBtn').disabled = false;
      setState('مش قادر أوصل لخدمة النشر. اتأكد من النت وجرب تاني، أو استخدم "تنزيل نسخة data.js".', 'err');
    });
  }

  /* ---------------- عرض الأجهزة ---------------- */
  function photoFor(laptop) {
    return (laptop && laptop.photo) || '../assets/img/logo.svg';
  }

  function renderDevices() {
    var box = el('devices');
    box.textContent = '';
    el('deviceCount').textContent = String(store.laptops.length);
    el('sizeTag').textContent = 'حجم الملف: ' + Math.round(new Blob([serialize(store)]).size / 1024) + ' كيلو';

    store.laptops.forEach(function (laptop) {
      var row = document.createElement('div');
      row.className = 'device';

      var img = document.createElement('img');
      img.alt = '';
      img.loading = 'lazy';
      img.src = photoFor(laptop);

      var info = document.createElement('div');
      var name = document.createElement('div');
      name.className = 'device-name';
      name.textContent = laptop.brand + ' ' + laptop.model;
      var meta = document.createElement('div');
      meta.className = 'device-meta';
      meta.textContent = 'فئة ' + laptop.tier + ' · ' + laptop.price.toLocaleString('en-US') + ' جنيه' +
        (laptop.cpu ? ' · ' + laptop.cpu : '');
      info.appendChild(name);
      info.appendChild(meta);

      var actions = document.createElement('div');
      actions.className = 'device-actions';
      var editBtn = document.createElement('button');
      editBtn.type = 'button';
      editBtn.className = 'btn btn-ghost';
      editBtn.textContent = 'تعديل';
      editBtn.addEventListener('click', function () { startEdit(laptop.id); });
      var delBtn = document.createElement('button');
      delBtn.type = 'button';
      delBtn.className = 'btn btn-danger';
      delBtn.textContent = 'حذف';
      delBtn.addEventListener('click', function () { removeDevice(laptop.id); });
      actions.appendChild(editBtn);
      actions.appendChild(delBtn);

      row.appendChild(img);
      row.appendChild(info);
      row.appendChild(actions);
      box.appendChild(row);
    });
  }

  /* ---------------- الفورم ---------------- */
  function showForm(show) {
    el('deviceForm').hidden = !show;
    if (show) el('deviceForm').scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  function paintPhoto() {
    var box = el('photoPrev');
    box.textContent = '';
    if (pendingPhoto) {
      var img = document.createElement('img');
      img.src = pendingPhoto;
      img.alt = '';
      box.appendChild(img);
      el('clearPhoto').hidden = false;
    } else {
      var span = document.createElement('span');
      span.textContent = 'مفيش صورة';
      box.appendChild(span);
      el('clearPhoto').hidden = true;
    }
  }

  function startAdd() {
    editingId = null;
    pendingPhoto = null;
    el('formTitle').textContent = 'إضافة جهاز';
    ['fBrand', 'fModel', 'fPrice', 'fCpu', 'fGpu', 'fRam', 'fRamGB', 'fDisk', 'fStorageGB', 'fScreen', 'fScreenInch', 'fHz'].forEach(function (id) {
      el(id).value = '';
    });
    el('fTier').value = '1';
    Array.prototype.forEach.call(document.querySelectorAll('.fUse'), function (cb) { cb.checked = false; });
    paintPhoto();
    showForm(true);
  }

  function startEdit(id) {
    var laptop = null;
    store.laptops.forEach(function (l) { if (l.id === id) laptop = l; });
    if (!laptop) return;
    editingId = id;
    pendingPhoto = laptop.photo || null;
    el('formTitle').textContent = 'تعديل: ' + laptop.brand + ' ' + laptop.model;
    el('fBrand').value = laptop.brand;
    el('fModel').value = laptop.model;
    el('fTier').value = String(laptop.tier);
    el('fPrice').value = String(laptop.price);
    el('fCpu').value = laptop.cpu || '';
    el('fGpu').value = laptop.gpu || '';
    el('fRam').value = laptop.ram || '';
    el('fRamGB').value = laptop.ramGB ? String(laptop.ramGB) : '';
    el('fDisk').value = laptop.disk || '';
    el('fStorageGB').value = laptop.storageGB ? String(laptop.storageGB) : '';
    el('fScreen').value = laptop.screen || '';
    el('fScreenInch').value = laptop.screenInch ? String(laptop.screenInch) : '';
    el('fHz').value = laptop.hz ? String(laptop.hz) : '';
    Array.prototype.forEach.call(document.querySelectorAll('.fUse'), function (cb) {
      cb.checked = (laptop.use || []).indexOf(cb.value) !== -1;
    });
    paintPhoto();
    showForm(true);
  }

  function removeDevice(id) {
    if (!window.confirm('تحذف الجهاز ده من الكاتالوج؟')) return;
    store.laptops = store.laptops.filter(function (l) { return l.id !== id; });
    store.updated = new Date().toISOString().slice(0, 10);
    writeJSON(K_DRAFT, store);
    renderDevices();
    refreshDirty();
    toast('الجهاز اتشال — لسه محتاج تنشر');
  }

  /* ---------------- التشغيل ---------------- */
  function boot() {
    key = readKey();
    if (!/^[A-Za-z0-9_-]{16,80}$/.test(key)) {
      el('badLinkView').hidden = false;
      return;
    }
    el('appView').hidden = false;

    var draft = loadDraft();
    var live = GUARD.sanitizeStore(window.STORE_DATA || {});
    store = draft && draft.laptops.length ? draft : live;
    syncedJSON = serialize(live);
    renderDevices();
    refreshDirty();
    setState('الكاتالوج فيه ' + store.laptops.length + ' جهاز.');
  }

  /* ---- نشر / تحديث ---- */
  el('publishBtn').addEventListener('click', publish);
  el('pullBtn').addEventListener('click', function () {
    if (isDirty() && !window.confirm('في تعديلات متنشرة. التحديث هيلغي التعديلات دي. تكمل؟')) return;
    try { localStorage.removeItem(K_DRAFT); } catch (e) { /* ignore */ }
    location.reload();
  });

  /* ---- إضافة/تعديل جهاز ---- */
  el('addBtn').addEventListener('click', startAdd);
  el('cancelBtn').addEventListener('click', function () { showForm(false); });

  el('fPhoto').addEventListener('change', function (ev) {
    var file = ev.target.files && ev.target.files[0];
    ev.target.value = '';
    if (!file) return;
    if (ALLOWED_TYPES.indexOf(file.type) === -1) { toast('مسموح بـ JPG أو PNG أو WEBP بس'); return; }
    if (file.size > PHOTO_FILE_MAX) { toast('الصورة كبيرة أوي (الحد 8 ميجا)'); return; }
    var reader = new FileReader();
    reader.onerror = function () { toast('مش قادر أقرأ الملف'); };
    reader.onload = function () {
      var img = new Image();
      img.onerror = function () { toast('الملف مش صورة صالحة'); };
      img.onload = function () {
        if (!img.width || !img.height) { toast('الملف مش صورة صالحة'); return; }
        var maxW = 900;
        var scale = Math.min(1, maxW / img.width);
        var canvas = document.createElement('canvas');
        canvas.width = Math.max(1, Math.round(img.width * scale));
        canvas.height = Math.max(1, Math.round(img.height * scale));
        canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height);
        var data = canvas.toDataURL('image/jpeg', 0.82);
        if (data.length > PHOTO_MAX) data = canvas.toDataURL('image/jpeg', 0.6);
        if (data.length > PHOTO_MAX) data = canvas.toDataURL('image/jpeg', 0.45);
        if (data.length > PHOTO_MAX) { toast('الصورة لسه كبيرة، جرّب صورة أصغر'); return; }
        pendingPhoto = data;
        paintPhoto();
        toast('الصورة اتجهزت');
      };
      img.src = reader.result;
    };
    reader.readAsDataURL(file);
  });

  el('clearPhoto').addEventListener('click', function () { pendingPhoto = null; paintPhoto(); });

  el('deviceForm').addEventListener('submit', function (ev) {
    ev.preventDefault();
    var use = [];
    Array.prototype.forEach.call(document.querySelectorAll('.fUse'), function (cb) {
      if (cb.checked) use.push(cb.value);
    });

    var candidate = GUARD.sanitizeLaptop({
      id: editingId || '',
      brand: el('fBrand').value,
      model: el('fModel').value,
      tier: el('fTier').value,
      price: el('fPrice').value,
      cpu: el('fCpu').value,
      gpu: el('fGpu').value,
      gpuFamily: '',
      ram: el('fRam').value,
      ramGB: el('fRamGB').value,
      disk: el('fDisk').value,
      storageGB: el('fStorageGB').value,
      screen: el('fScreen').value,
      screenInch: el('fScreenInch').value,
      hz: el('fHz').value === '' ? null : el('fHz').value,
      photo: pendingPhoto || '',
      use: use
    });

    if (!candidate) {
      toast('الماركة والموديل والسعر مطلوبين (سعر أكبر من صفر)');
      return;
    }

    if (editingId) {
      var replaced = false;
      store.laptops = store.laptops.map(function (l) {
        if (l.id === editingId) { replaced = true; return candidate; }
        return l;
      });
      if (!replaced) store.laptops.push(candidate);
    } else {
      if (!candidate.number) candidate.number = store.laptops.length + 1;
      store.laptops.push(candidate);
    }

    store.updated = new Date().toISOString().slice(0, 10);
    var ok = writeJSON(K_DRAFT, store);
    if (!ok) {
      el('storageNote').hidden = false;
      el('storageNote').textContent = 'مساحة التخزين في المتصفح اتملّت (غالبًا بسبب صور كبيرة). انشر التغييرات أو احذف جهاز قديم.';
    }
    showForm(false);
    renderDevices();
    refreshDirty();
    toast(editingId ? 'الجهاز اتعدّل — لسه محتاج تنشر' : 'الجهاز اتضاف — لسه محتاج تنشر');
    editingId = null;
    pendingPhoto = null;
  });

  /* ---- تنزيل/رفع نسخة ---- */
  el('exportBtn').addEventListener('click', function () {
    var text = serialize(store);
    var blob = new Blob([text], { type: 'text/javascript;charset=utf-8' });
    var url = URL.createObjectURL(blob);
    var a = document.createElement('a');
    a.href = url;
    a.download = 'data.js';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(function () { URL.revokeObjectURL(url); }, 2000);
    toast('اتنزّلت نسخة data.js');
  });

  el('importBtn').addEventListener('click', function () { el('importFile').click(); });
  el('importFile').addEventListener('change', function (ev) {
    var file = ev.target.files && ev.target.files[0];
    ev.target.value = '';
    if (!file) return;
    if (file.size > 25 * 1024 * 1024) { toast('الملف كبير أوي'); return; }
    var reader = new FileReader();
    reader.onload = function () {
      var parsed = parseDataFile(String(reader.result || ''));
      if (!parsed) { toast('الملف مش ملف data.js صحيح'); return; }
      store = GUARD.sanitizeStore(parsed);
      writeJSON(K_DRAFT, store);
      renderDevices();
      refreshDirty();
      toast('الملف اتقرأ — لسه محتاج تنشر');
    };
    reader.readAsText(file);
  });

  boot();
})();
