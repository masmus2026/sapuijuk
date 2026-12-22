/* SAPUIJUK — frontend (GitHub Pages). Semua data lewat API Apps Script.
 * Keamanan tampilan: semua isi dari data ditulis dengan textContent (bukan innerHTML),
 * jadi teks berbahaya tidak dijalankan sebagai kode. Hak akses tetap ditegakkan di server. */
(function () {
  'use strict';

  var CFG = window.SAPUIJUK_CONFIG || {};
  var TOKEN_KEY = 'sapuijuk_sesi';
  var STATUS_LABEL = { BELUM_MULAI: 'Belum mulai', BERJALAN: 'Berjalan', SELESAI: 'Selesai', TERTUNDA: 'Tertunda',
    MENUNGGU: 'Menunggu', DISETUJUI: 'Disetujui', PERLU_REVISI: 'Perlu revisi', DITOLAK: 'Ditolak' };

  var state = { token: null, profile: null, units: [], data: null, currentActivity: null };

  function $(id) { return document.getElementById(id); }
  function el(tag, opts, children) {
    var e = document.createElement(tag);
    opts = opts || {};
    if (opts.text !== undefined && opts.text !== null) e.textContent = String(opts.text);
    if (opts.cls) e.className = opts.cls;
    if (opts.title) e.title = opts.title;
    if (opts.onClick) e.addEventListener('click', opts.onClick);
    if (opts.type) e.type = opts.type;
    (children || []).forEach(function (c) { if (c) e.appendChild(c); });
    return e;
  }
  function td(text, cls) { return el('td', { text: text === '' || text === undefined || text === null ? '-' : text, cls: cls }); }
  function tdNode(node) { var t = el('td'); t.appendChild(node); return t; }
  function pill(status) { return el('span', { cls: 'pill st-' + status, text: STATUS_LABEL[status] || status }); }
  function btn(label, onClick, cls) { return el('button', { text: label, cls: 'btn btn-sm ' + (cls || 'btn-secondary'), type: 'button', onClick: onClick }); }
  function clear(node) { while (node.firstChild) node.removeChild(node.firstChild); }
  function emptyRow(tbody, cols, msg) { var tr = el('tr'); var c = el('td', { text: msg, cls: 'empty' }); c.colSpan = cols; tr.appendChild(c); tbody.appendChild(tr); }
  function todayWib() { return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jakarta' }).format(new Date()); }
  function fmtTime(iso) {
    if (!iso) return '-';
    var d = new Date(iso);
    if (isNaN(d)) return iso;
    return new Intl.DateTimeFormat('id-ID', { timeZone: 'Asia/Jakarta', dateStyle: 'medium', timeStyle: 'short' }).format(d) + ' WIB';
  }
  function fmtDate(s) {
    if (!s) return '-';
    var p = String(s).split('-');
    if (p.length !== 3) return s;
    var bulan = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
    return Number(p[2]) + ' ' + bulan[Number(p[1]) - 1] + ' ' + p[0];
  }
  function unitName(id) {
    var u = state.units.filter(function (x) { return x.unit_id === id; })[0];
    return u ? u.name : (id || '-');
  }
  function isLate(a) { return a.status !== 'SELESAI' && a.target_end_date && a.target_end_date < todayWib(); }
  function role() { return state.profile ? state.profile.role : ''; }
  function isUnit() { return role() === 'UNIT'; }

  // ---------------- Notifikasi ----------------
  var noticeTimer = null;
  function notice(msg, kind) {
    var n = $('globalNotice');
    n.textContent = msg;
    n.className = 'alert ' + (kind || '');
    clearTimeout(noticeTimer);
    if (kind === 'ok') noticeTimer = setTimeout(function () { n.classList.add('hidden'); }, 5000);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }
  function busy(on) { $('busy').classList.toggle('hidden', !on); }

  // ---------------- API ----------------
  function api(action, payload) {
    busy(true);
    return fetch(CFG.API_URL, {
      method: 'POST',
      // text/plain menghindari preflight CORS yang tidak didukung Apps Script
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify({ action: action, token: state.token, payload: payload || {} }),
      redirect: 'follow'
    }).then(function (r) {
      if (!r.ok) throw new Error('Server membalas ' + r.status);
      return r.json();
    }).then(function (res) {
      busy(false);
      if (res.ok) return res.data;
      var e = new Error(res.error ? res.error.message : 'Gagal.');
      e.code = res.error ? res.error.code : 'ERROR';
      if (e.code === 'UNAUTHENTICATED') endSession(e.message);
      throw e;
    }, function (err) {
      busy(false);
      throw new Error('Tidak bisa menghubungi server: ' + err.message);
    });
  }

  // ---------------- Login ----------------
  function showLogin(msg) {
    $('loginView').classList.remove('hidden');
    $('appView').classList.add('hidden');
    $('topbar').classList.add('hidden');
    $('loginPass').value = '';
    var m = $('loginMessage');
    m.textContent = msg || '';
    m.classList.toggle('hidden', !msg);
  }
  function setToken(token) {
    state.token = token;
    sessionStorage.setItem(TOKEN_KEY, token);
  }
  function login() {
    $('btnLogin').disabled = true;
    api('auth.login', { username: $('loginUser').value.trim(), password: $('loginPass').value }).then(function (res) {
      setToken(res.token);
      $('formLogin').reset();
      return start();
    }).catch(function (e) { showLogin(e.message); })
      .then(function () { $('btnLogin').disabled = false; });
  }
  // Bersihkan sisa data pengguna sebelumnya (penting di komputer yang dipakai bergantian).
  function clearScreen() {
    ['unitSummaryBody', 'attentionBody', 'programsBody', 'activitiesBody', 'evalBody', 'auditBody',
      'historyBody', 'attachList', 'actProgram'].forEach(function (id) { clear($(id)); });
    ['statPrograms', 'statActivities', 'statDone', 'statLate', 'statAvg', 'statPending', 'userRoleBadge',
      'profUsername', 'profRole', 'profAccess', 'detailTitle', 'globalNotice'].forEach(function (id) { $(id).textContent = ''; });
    $('globalNotice').classList.add('hidden');
    resetProgramForm(); resetActivityForm(); $('formPassword').reset();
    $('actSearch').value = ''; $('actFilterStatus').value = '';
    state.currentActivity = null;
    window.SAPUIJUK_CHARTS.reset();
    switchTab('dashboard');
  }
  function endSession(msg) {
    state.token = null; state.profile = null; state.data = null;
    sessionStorage.removeItem(TOKEN_KEY);
    document.querySelectorAll('dialog').forEach(function (d) { if (d.open) d.close(); });
    clearScreen();
    showLogin(msg);
  }
  function logout() {
    var done = function () { endSession(); };
    api('auth.logout').then(done, done);
  }
  function init() {
    if (!CFG.API_URL || CFG.API_URL.indexOf('TEMPEL_') === 0) {
      showLogin('Aplikasi belum dikonfigurasi: isi API_URL di config.js.');
      return;
    }
    var saved = sessionStorage.getItem(TOKEN_KEY);
    if (saved) { state.token = saved; start(); } else showLogin();
  }

  function start() {
    return api('me').then(function (res) {
      state.profile = res.profile;
      state.units = res.units;
      $('loginView').classList.add('hidden');
      $('appView').classList.remove('hidden');
      $('topbar').classList.remove('hidden');
      $('userRoleBadge').textContent = res.profile.display_name;
      $('profUsername').textContent = res.profile.username;
      $('profRole').textContent = res.profile.display_name;
      $('profAccess').textContent = isUnit() ? 'Unit sendiri' : (role() === 'SEKBID' ? 'Semua unit, memutuskan evaluasi' : 'Semua unit, baca saja');
      document.querySelectorAll('.unit-only').forEach(function (n) { n.classList.toggle('hidden', !isUnit()); });
      $('tabBtnAudit').classList.toggle('hidden', ['SEKBID', 'KABID'].indexOf(role()) < 0);
      $('unitSummaryCard').classList.toggle('hidden', isUnit());
      $('evalHint').textContent = role() === 'SEKBID'
        ? 'Sebagai Sekbid, Anda memutuskan pengajuan yang berstatus Menunggu.'
        : (isUnit() ? 'Ajukan evaluasi dari tab Program & Kegiatan untuk kegiatan yang sudah Selesai.' : 'Tampilan baca saja.');
      fillUnitSelects();
      return loadData();
    }).catch(function (e) {
      if (e.code !== 'UNAUTHENTICATED') showLogin(e.message);
    });
  }

  function fillUnitSelects() {
    [['dashUnit', 'Semua unit'], ['actFilterUnit', 'Semua unit']].forEach(function (pair) {
      var s = $(pair[0]); clear(s);
      s.disabled = isUnit();
      if (isUnit()) {
        var o = el('option', { text: unitName(state.profile.unit_id) }); o.value = state.profile.unit_id; s.appendChild(o);
      } else {
        var all = el('option', { text: pair[1] }); all.value = ''; s.appendChild(all);
        state.units.filter(function (u) { return u.unit_type !== 'PIMPINAN'; }).forEach(function (u) {
          var opt = el('option', { text: u.name }); opt.value = u.unit_id; s.appendChild(opt);
        });
      }
    });
  }

  function loadData() {
    return api('data.load').then(function (d) {
      state.data = d;
      renderAll();
      return true;
    }).catch(function (e) { notice(e.message, 'error'); return false; });
  }

  function refresh() {
    $('btnRefresh').disabled = true;
    loadData().then(function (ok) {
      $('btnRefresh').disabled = false;
      if (!ok) return;
      if (!$('tab-audit').classList.contains('hidden')) loadAudit();
      notice('Data sudah diperbarui.', 'ok');
    });
  }

  // ---------------- Render ----------------
  function renderAll() {
    renderDashboard();
    renderPrograms();
    renderProgramOptions();
    renderActivities();
    renderEvaluations();
  }

  function latestEval(activityId) {
    var reqs = state.data.evalRequests.filter(function (r) { return r.activity_id === activityId; })
      .sort(function (a, b) { return b.round_no - a.round_no; });
    return reqs[0] || null;
  }

  function renderDashboard() {
    var unit = $('dashUnit').value;
    var acts = state.data.activities.filter(function (a) { return !unit || a.unit_id === unit; });
    var progs = state.data.programs.filter(function (p) { return !unit || p.unit_id === unit; });
    $('statPrograms').textContent = progs.length;
    $('statActivities').textContent = acts.length;
    $('statDone').textContent = acts.filter(function (a) { return a.status === 'SELESAI'; }).length;
    $('statLate').textContent = acts.filter(isLate).length;
    $('statAvg').textContent = (acts.length ? Math.round(acts.reduce(function (s, a) { return s + Number(a.progress || 0); }, 0) / acts.length) : 0) + '%';
    $('statPending').textContent = state.data.evalRequests.filter(function (r) { return r.status === 'MENUNGGU' && (!unit || r.unit_id === unit); }).length;

    drawCharts(acts);

    var sb = $('unitSummaryBody'); clear(sb);
    state.units.filter(function (u) { return u.unit_type !== 'PIMPINAN'; }).forEach(function (u) {
      var ua = state.data.activities.filter(function (a) { return a.unit_id === u.unit_id; });
      var avg = ua.length ? Math.round(ua.reduce(function (s, a) { return s + Number(a.progress || 0); }, 0) / ua.length) : 0;
      sb.appendChild(el('tr', {}, [td(u.name), td(ua.length), td(ua.filter(function (a) { return a.status === 'SELESAI'; }).length),
        td(ua.filter(isLate).length), tdNode(progressNode(avg))]));
    });

    var ab = $('attentionBody'); clear(ab);
    var att = acts.filter(function (a) { return isLate(a) || a.status === 'TERTUNDA'; })
      .sort(function (a, b) { return (a.target_end_date || '').localeCompare(b.target_end_date || ''); });
    if (!att.length) emptyRow(ab, 6, 'Tidak ada kegiatan yang terlambat atau tertunda.');
    att.forEach(function (a) {
      var tr = el('tr', { cls: isLate(a) ? 'late' : '' }, [td(unitName(a.unit_id)), td(a.name), tdNode(pill(a.status)),
        tdNode(progressNode(a.progress)), td(fmtDate(a.target_end_date)), td(a.notes)]);
      ab.appendChild(tr);
    });
  }

  function drawCharts(acts) {
    var C = window.SAPUIJUK_CHARTS;
    if ($('tab-dashboard').classList.contains('hidden')) return; // digambar saat tab dibuka
    if (isUnit() || $('dashUnit').value) C.barActivities(acts, STATUS_LABEL);
    else C.barUnits(state.units.filter(function (u) { return u.unit_type !== 'PIMPINAN'; }), acts);
    C.line(acts, state.data.progressHistory, todayWib());
  }

  function progressNode(p) {
    var wrap = el('div', { text: (Number(p) || 0) + '%' });
    var bar = el('div', { cls: 'bar' }); var fill = el('span'); fill.style.width = Math.max(0, Math.min(100, Number(p) || 0)) + '%';
    bar.appendChild(fill); wrap.appendChild(bar); return wrap;
  }

  function renderPrograms() {
    var tb = $('programsBody'); clear(tb);
    var progs = state.data.programs.slice().sort(function (a, b) { return (a.unit_id + a.name).localeCompare(b.unit_id + b.name); });
    if (!progs.length) emptyRow(tb, 5, isUnit() ? 'Belum ada program. Tambahkan lewat formulir di atas.' : 'Belum ada program.');
    progs.forEach(function (p) {
      var count = state.data.activities.filter(function (a) { return a.program_id === p.id; }).length;
      var actions = el('td');
      if (isUnit()) {
        actions.appendChild(btn('Ubah', function () { editProgram(p); }));
        actions.appendChild(btn('Hapus', function () { deleteProgram(p); }, 'btn-danger'));
      } else actions.textContent = '-';
      tb.appendChild(el('tr', {}, [td(unitName(p.unit_id)), td(p.name), td(fmtDate(p.start_date) + ' – ' + fmtDate(p.target_end_date)), td(count), actions]));
    });
  }

  function renderProgramOptions() {
    var s = $('actProgram'); var cur = s.value; clear(s);
    state.data.programs.forEach(function (p) { var o = el('option', { text: p.name }); o.value = p.id; s.appendChild(o); });
    if (cur) s.value = cur;
  }

  function renderActivities() {
    var unit = $('actFilterUnit').value, status = $('actFilterStatus').value, q = $('actSearch').value.trim().toLowerCase();
    var progMap = {}; state.data.programs.forEach(function (p) { progMap[p.id] = p.name; });
    var tb = $('activitiesBody'); clear(tb);
    var acts = state.data.activities.filter(function (a) {
      return (!unit || a.unit_id === unit) && (!status || a.status === status) && (!q || String(a.name).toLowerCase().indexOf(q) >= 0);
    }).sort(function (a, b) { return (a.target_end_date || '').localeCompare(b.target_end_date || ''); });
    if (!acts.length) emptyRow(tb, 8, 'Tidak ada kegiatan.');
    acts.forEach(function (a) {
      var ev = latestEval(a.id);
      var evCell = ev ? tdNode(pill(ev.status)) : td('-');
      var actions = el('td');
      actions.appendChild(btn('Detail', function () { openDetail(a); }));
      if (isUnit()) {
        actions.appendChild(btn('Ubah', function () { editActivity(a); }));
        if (a.status === 'SELESAI' && (!ev || ev.status === 'PERLU_REVISI' || ev.status === 'DITOLAK')) {
          actions.appendChild(btn('Ajukan evaluasi', function () { submitEval(a); }, 'btn-primary'));
        }
        actions.appendChild(btn('Hapus', function () { deleteActivity(a); }, 'btn-danger'));
      }
      var tr = el('tr', { cls: isLate(a) ? 'late' : '' }, [td(unitName(a.unit_id)), td(progMap[a.program_id]), td(a.name),
        tdNode(pill(a.status)), tdNode(progressNode(a.progress)), td(fmtDate(a.target_end_date) + (isLate(a) ? ' (terlambat)' : '')), evCell, actions]);
      tb.appendChild(tr);
    });
  }

  function renderEvaluations() {
    var tb = $('evalBody'); clear(tb);
    var actMap = {}; state.data.activities.forEach(function (a) { actMap[a.id] = a.name; });
    var decByReq = {}; state.data.evalDecisions.forEach(function (d) { decByReq[d.request_id] = d; });
    var reqs = state.data.evalRequests.slice().sort(function (a, b) {
      if (a.status === 'MENUNGGU' && b.status !== 'MENUNGGU') return -1;
      if (b.status === 'MENUNGGU' && a.status !== 'MENUNGGU') return 1;
      return String(b.submitted_at).localeCompare(String(a.submitted_at));
    });
    if (!reqs.length) emptyRow(tb, 7, 'Belum ada pengajuan evaluasi.');
    reqs.forEach(function (r) {
      var dec = decByReq[r.id];
      var actions = el('td');
      if (role() === 'SEKBID' && r.status === 'MENUNGGU') {
        actions.appendChild(btn('Setujui', function () { decide(r, 'DISETUJUI'); }, 'btn-primary'));
        actions.appendChild(btn('Perlu revisi', function () { decide(r, 'PERLU_REVISI'); }));
        actions.appendChild(btn('Tolak', function () { decide(r, 'DITOLAK'); }, 'btn-danger'));
      } else actions.textContent = '-';
      tb.appendChild(el('tr', {}, [td(unitName(r.unit_id)), td(actMap[r.activity_id] || '(kegiatan dihapus)'), td('Putaran ' + r.round_no),
        tdNode(pill(r.status)), td(r.submit_note), td(dec ? dec.decision_note : ''), actions]));
    });
  }

  // ---------------- Program ----------------
  function resetProgramForm() {
    $('formProgram').reset(); $('progId').value = '';
    $('programFormTitle').textContent = 'Tambah program kerja';
    $('btnProgCancel').classList.add('hidden');
  }
  function editProgram(p) {
    switchTab('kegiatan');
    $('progId').value = p.id; $('progName').value = p.name; $('progStart').value = p.start_date;
    $('progEnd').value = p.target_end_date; $('progDesc').value = p.description || '';
    $('programFormTitle').textContent = 'Ubah program: ' + p.name;
    $('btnProgCancel').classList.remove('hidden');
    $('programFormCard').scrollIntoView({ behavior: 'smooth' });
  }
  function deleteProgram(p) {
    if (!confirm('Hapus program "' + p.name + '"? Data tetap tersimpan sebagai arsip.')) return;
    api('program.delete', { id: p.id }).then(function () { notice('Program dihapus.', 'ok'); return loadData(); })
      .catch(function (e) { notice(e.message, 'error'); });
  }

  // ---------------- Kegiatan ----------------
  function resetActivityForm() {
    $('formActivity').reset(); $('actId').value = ''; $('actProgress').value = 0;
    $('activityFormTitle').textContent = 'Tambah kegiatan';
    $('btnActCancel').classList.add('hidden');
    syncStatus();
  }
  function editActivity(a) {
    switchTab('kegiatan');
    $('actId').value = a.id; $('actProgram').value = a.program_id; $('actName').value = a.name;
    $('actPic').value = a.pic_name || ''; $('actStart').value = a.start_date || ''; $('actEnd').value = a.target_end_date;
    $('actStatus').value = a.status; $('actProgress').value = a.progress; $('actActual').value = a.actual_end_date || '';
    $('actNotes').value = a.notes || '';
    $('activityFormTitle').textContent = 'Ubah kegiatan: ' + a.name;
    $('btnActCancel').classList.remove('hidden');
    syncStatus(true);
    $('activityFormCard').scrollIntoView({ behavior: 'smooth' });
  }
  function syncStatus(keepValues) {
    var s = $('actStatus').value, p = $('actProgress'), act = $('actActual');
    p.disabled = false; act.disabled = s !== 'SELESAI';
    if (s === 'BELUM_MULAI') { p.value = 0; p.disabled = true; }
    if (s === 'SELESAI') { p.value = 100; p.disabled = true; if (!act.value) act.value = todayWib(); }
    if (s !== 'SELESAI') act.value = '';
    if (s === 'BERJALAN' && !keepValues && (Number(p.value) < 1 || Number(p.value) > 99)) p.value = 1;
    $('actNotes').required = s === 'TERTUNDA';
  }
  function deleteActivity(a) {
    if (!confirm('Hapus kegiatan "' + a.name + '"? Data tetap tersimpan sebagai arsip.')) return;
    api('activity.delete', { id: a.id }).then(function () { notice('Kegiatan dihapus.', 'ok'); return loadData(); })
      .catch(function (e) { notice(e.message, 'error'); });
  }

  // ---------------- Dialog catatan ----------------
  function askNote(title, hint, required) {
    return new Promise(function (resolve) {
      var dlg = $('noteDialog');
      $('noteTitle').textContent = title; $('noteHint').textContent = hint || ''; $('noteText').value = '';
      $('noteText').required = !!required;
      dlg.returnValue = '';
      dlg.onclose = function () { resolve(dlg.returnValue === 'ok' ? $('noteText').value.trim() : null); };
      dlg.showModal();
    });
  }
  function submitEval(a) {
    askNote('Ajukan evaluasi: ' + a.name, 'Catatan untuk Sekbid (boleh kosong).', false).then(function (note) {
      if (note === null) return;
      api('eval.submit', { activity_id: a.id, submit_note: note }).then(function () { notice('Pengajuan evaluasi terkirim ke Sekbid.', 'ok'); return loadData(); })
        .catch(function (e) { notice(e.message, 'error'); });
    });
  }
  function decide(r, decision) {
    var label = STATUS_LABEL[decision];
    askNote('Keputusan: ' + label, decision === 'DISETUJUI' ? 'Catatan (boleh kosong).' : 'Catatan wajib diisi.', decision !== 'DISETUJUI').then(function (note) {
      if (note === null) return;
      api('eval.decide', { request_id: r.id, decision: decision, decision_note: note }).then(function () { notice('Keputusan ' + label + ' tersimpan.', 'ok'); return loadData(); })
        .catch(function (e) { notice(e.message, 'error'); });
    });
  }

  // ---------------- Detail: lampiran & riwayat ----------------
  function openDetail(a) {
    state.currentActivity = a;
    $('detailTitle').textContent = a.name;
    $('uploadBox').classList.toggle('hidden', !(isUnit() && state.profile.unit_id === a.unit_id));
    $('fileInput').value = '';
    renderAttachments();
    var hb = $('historyBody'); clear(hb); emptyRow(hb, 5, 'Memuat…');
    $('detailDialog').showModal();
    api('activity.history', { id: a.id }).then(function (rows) {
      clear(hb);
      if (!rows.length) emptyRow(hb, 5, 'Belum ada riwayat.');
      rows.forEach(function (h) { hb.appendChild(el('tr', {}, [td(fmtTime(h.changed_at)), tdNode(pill(h.status)), td(h.progress + '%'), td(h.notes), td(h.changed_by)])); });
    }).catch(function (e) { clear(hb); emptyRow(hb, 5, e.message); });
  }
  function renderAttachments() {
    var a = state.currentActivity, list = $('attachList'); clear(list);
    var atts = state.data.attachments.filter(function (x) { return x.activity_id === a.id; });
    if (!atts.length) list.appendChild(el('li', { text: 'Belum ada lampiran.', cls: 'muted' }));
    atts.forEach(function (x) {
      var right = el('span');
      right.appendChild(btn('Unduh', function () { downloadAttachment(x); }));
      if (isUnit() && state.profile.unit_id === x.unit_id) right.appendChild(btn('Hapus', function () { deleteAttachment(x); }, 'btn-danger'));
      list.appendChild(el('li', {}, [el('span', { text: x.file_name + ' (' + Math.ceil(x.size_bytes / 1024) + ' KB, ' + fmtTime(x.uploaded_at) + ')' }), right]));
    });
  }
  function uploadAttachment() {
    var f = $('fileInput').files[0];
    if (!f) { alert('Pilih berkas dulu.'); return; }
    if (f.size > 5 * 1024 * 1024) { alert('Berkas lebih dari 5 MB.'); return; }
    var reader = new FileReader();
    reader.onload = function () {
      var b64 = String(reader.result).split(',')[1] || '';
      var ext = (f.name.split('.').pop() || '').toLowerCase();
      var byExt = { pdf: 'application/pdf', jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png',
        docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
        xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation' };
      api('attach.upload', { activity_id: state.currentActivity.id, file_name: f.name, mime_type: byExt[ext] || f.type, data_base64: b64 })
        .then(function () { return loadData(); })
        .then(function () { $('fileInput').value = ''; renderAttachments(); })
        .catch(function (e) { alert(e.message); });
    };
    reader.readAsDataURL(f);
  }
  function downloadAttachment(x) {
    api('attach.get', { id: x.id }).then(function (f) {
      var bin = atob(f.data_base64), bytes = new Uint8Array(bin.length);
      for (var i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
      var url = URL.createObjectURL(new Blob([bytes], { type: f.mime_type }));
      var link = el('a'); link.href = url; link.download = f.file_name; document.body.appendChild(link); link.click();
      setTimeout(function () { URL.revokeObjectURL(url); link.remove(); }, 1000);
    }).catch(function (e) { alert(e.message); });
  }
  function deleteAttachment(x) {
    if (!confirm('Hapus lampiran "' + x.file_name + '"?')) return;
    api('attach.delete', { id: x.id }).then(function () { return loadData(); }).then(renderAttachments).catch(function (e) { alert(e.message); });
  }

  // ---------------- Audit ----------------
  function loadAudit() {
    api('audit.list').then(function (rows) {
      var tb = $('auditBody'); clear(tb);
      if (!rows.length) emptyRow(tb, 5, 'Belum ada log.');
      rows.forEach(function (r) { tb.appendChild(el('tr', {}, [td(fmtTime(r.at)), td(r.actor), td(r.action), td(r.entity), td(r.detail)])); });
    }).catch(function (e) { notice(e.message, 'error'); });
  }

  // ---------------- Ekspor CSV ----------------
  function exportCsv() {
    var progMap = {}; state.data.programs.forEach(function (p) { progMap[p.id] = p.name; });
    var unit = $('dashUnit').value;
    var rows = [['Unit', 'Program', 'Kegiatan', 'PIC', 'Mulai', 'Target selesai', 'Selesai aktual', 'Status', 'Progres (%)', 'Keterangan', 'Terlambat']];
    state.data.activities.filter(function (a) { return !unit || a.unit_id === unit; }).forEach(function (a) {
      rows.push([unitName(a.unit_id), progMap[a.program_id] || '', a.name, a.pic_name, a.start_date, a.target_end_date, a.actual_end_date,
        STATUS_LABEL[a.status] || a.status, a.progress, a.notes, isLate(a) ? 'Ya' : 'Tidak']);
    });
    var csv = rows.map(function (r) {
      return r.map(function (v) {
        var s = v === null || v === undefined ? '' : String(v);
        if (/^[=+\-@]/.test(s)) s = "'" + s; // cegah formula saat dibuka di Excel
        return '"' + s.replace(/"/g, '""') + '"';
      }).join(',');
    }).join('\r\n');
    var url = URL.createObjectURL(new Blob(['\ufeff' + csv], { type: 'text/csv;charset=utf-8' }));
    var link = el('a'); link.href = url; link.download = 'SAPUIJUK_kegiatan_' + todayWib() + '.csv';
    document.body.appendChild(link); link.click();
    setTimeout(function () { URL.revokeObjectURL(url); link.remove(); }, 1000);
  }

  // ---------------- Tab ----------------
  function switchTab(name) {
    document.querySelectorAll('.tab-btn').forEach(function (b) { b.classList.toggle('active', b.dataset.tab === name); });
    ['dashboard', 'kegiatan', 'evaluasi', 'audit', 'profil'].forEach(function (t) { $('tab-' + t).classList.toggle('hidden', t !== name); });
    if (name === 'audit') loadAudit();
    if (name === 'dashboard' && state.data) renderDashboard();
  }

  // ---------------- Event ----------------
  document.querySelectorAll('.tab-btn').forEach(function (b) { b.addEventListener('click', function () { switchTab(b.dataset.tab); }); });
  $('btnLogout').addEventListener('click', function () { logout(); });
  $('btnRefresh').addEventListener('click', refresh);
  var resizeTimer = null;
  window.addEventListener('resize', function () {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(function () { if (state.data) renderDashboard(); }, 200);
  });
  $('btnExport').addEventListener('click', exportCsv);
  $('dashUnit').addEventListener('change', renderDashboard);
  ['actFilterUnit', 'actFilterStatus'].forEach(function (id) { $(id).addEventListener('change', renderActivities); });
  $('actSearch').addEventListener('input', renderActivities);
  $('actStatus').addEventListener('change', function () { syncStatus(false); });
  $('btnProgCancel').addEventListener('click', resetProgramForm);
  $('btnActCancel').addEventListener('click', resetActivityForm);
  $('btnDetailClose').addEventListener('click', function () { $('detailDialog').close(); });
  $('btnUpload').addEventListener('click', uploadAttachment);

  $('formProgram').addEventListener('submit', function (e) {
    e.preventDefault();
    var payload = { id: $('progId').value || undefined, name: $('progName').value, start_date: $('progStart').value,
      target_end_date: $('progEnd').value, description: $('progDesc').value };
    api('program.save', payload).then(function () { notice('Program tersimpan.', 'ok'); resetProgramForm(); return loadData(); })
      .catch(function (err) { notice(err.message, 'error'); });
  });

  $('formActivity').addEventListener('submit', function (e) {
    e.preventDefault();
    var status = $('actStatus').value;
    if (status === 'TERTUNDA' && !$('actNotes').value.trim()) { notice('Status Tertunda wajib mengisi kendala.', 'error'); return; }
    var payload = { id: $('actId').value || undefined, program_id: $('actProgram').value, name: $('actName').value,
      pic_name: $('actPic').value, start_date: $('actStart').value, target_end_date: $('actEnd').value, status: status,
      progress: Number($('actProgress').value), actual_end_date: $('actActual').value, notes: $('actNotes').value };
    api('activity.save', payload).then(function () { notice('Kegiatan tersimpan.', 'ok'); resetActivityForm(); return loadData(); })
      .catch(function (err) { notice(err.message, 'error'); });
  });

  $('formLogin').addEventListener('submit', function (e) { e.preventDefault(); login(); });

  $('formPassword').addEventListener('submit', function (e) {
    e.preventDefault();
    if ($('passNew').value !== $('passNew2').value) { notice('Ulangan password baru tidak sama.', 'error'); return; }
    api('auth.changePassword', { old_password: $('passOld').value, new_password: $('passNew').value }).then(function (res) {
      setToken(res.token); $('formPassword').reset(); notice('Password sudah diganti.', 'ok');
    }).catch(function (err) { notice(err.message, 'error'); });
  });

  syncStatus();
  init();
})();
