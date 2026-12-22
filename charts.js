/* SAPUIJUK — grafik Dashboard (SVG, tanpa pustaka luar). Semua teks memakai textContent. */
window.SAPUIJUK_CHARTS = (function () {
  'use strict';
  var NS = 'http://www.w3.org/2000/svg';
  var STATUS = [['SELESAI', 'Selesai'], ['BERJALAN', 'Berjalan'], ['TERTUNDA', 'Tertunda'], ['BELUM_MULAI', 'Belum mulai']];
  var BULAN = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];

  function $(id) { return document.getElementById(id); }
  function clear(n) { while (n.firstChild) n.removeChild(n.firstChild); }
  function svg(tag, attrs, text) {
    var e = document.createElementNS(NS, tag);
    Object.keys(attrs || {}).forEach(function (k) { e.setAttribute(k, attrs[k]); });
    if (text !== undefined) e.textContent = String(text);
    return e;
  }
  function potong(s, n) { s = String(s || ''); return s.length > n ? s.slice(0, n - 1).trim() + '…' : s; }
  function legend(id, items) {
    var box = $(id); clear(box);
    items.forEach(function (it) {
      var s = document.createElement('span'), i = document.createElement('i');
      i.className = it[0]; s.appendChild(i); s.appendChild(document.createTextNode(it[1])); box.appendChild(s);
    });
  }
  function kosong(box, msg) { var p = document.createElement('p'); p.className = 'muted'; p.textContent = msg; box.appendChild(p); }

  // ---------- Keterangan saat disentuh ----------
  function showTip(x, y, text) {
    var t = $('chartTip');
    t.textContent = text; t.classList.remove('hidden');
    var w = t.offsetWidth, h = t.offsetHeight;
    t.style.left = Math.max(8, Math.min(window.innerWidth - w - 8, x + 14)) + 'px';
    t.style.top = Math.max(8, y - h - 12 < 8 ? y + 18 : y - h - 12) + 'px';
  }
  function hideTip() { $('chartTip').classList.add('hidden'); }
  function hover(node, text) {
    node.addEventListener('pointermove', function (e) { showTip(e.clientX, e.clientY, text); });
    node.addEventListener('pointerleave', hideTip);
    node.addEventListener('focus', function () { var r = node.getBoundingClientRect(); showTip(r.left + r.width / 2, r.top, text); });
    node.addEventListener('blur', hideTip);
    node.setAttribute('tabindex', '0'); node.setAttribute('role', 'img'); node.setAttribute('aria-label', text.replace(/\n/g, ', '));
  }
  // Batang dengan ujung kanan membulat
  function batang(x, y, w, h, bulat) {
    var r = bulat ? Math.min(4, w / 2) : 0;
    return 'M' + x + ' ' + y + 'H' + (x + w - r) + (r ? 'Q' + (x + w) + ' ' + y + ' ' + (x + w) + ' ' + (y + r) + 'V' + (y + h - r) + 'Q' + (x + w) + ' ' + (y + h) + ' ' + (x + w - r) + ' ' + (y + h) : 'V' + (y + h)) + 'H' + x + 'Z';
  }

  // ---------- Diagram batang ----------
  // rows: [{ label, full, segments: [[kelas, nilai]], total, max, value, tip }]
  function bars(box, rows, max, judul) {
    var W = Math.max(300, Math.round(box.clientWidth || 480)), LW = Math.min(190, Math.round(W * 0.4)), RW = 44, H = 34;
    var s = svg('svg', { viewBox: '0 0 ' + W + ' ' + (rows.length * H + 4), role: 'group', 'aria-label': judul });
    var skala = (W - LW - RW) / (max || 1), huruf = Math.floor(LW / 6.6);
    rows.forEach(function (r, i) {
      var y = i * H + 8, x = LW;
      s.appendChild(svg('text', { x: 0, y: y + 13, class: 'lbl' }, potong(r.label, huruf)));
      var isi = r.segments.filter(function (g) { return g[1] > 0; });
      isi.forEach(function (g, j) {
        var w = g[1] * skala, akhir = j === isi.length - 1;
        s.appendChild(svg('path', { d: batang(x, y, Math.max(1, w - (akhir ? 0 : 2)), 18, akhir), class: 'c-' + g[0] }));
        x += w;
      });
      s.appendChild(svg('text', { x: x + 7, y: y + 13, class: 'val' }, r.value));
      var hit = svg('rect', { x: 0, y: i * H + 1, width: W, height: H - 2, rx: 6, class: 'hit' });
      hover(hit, r.tip); s.appendChild(hit);
    });
    s.appendChild(svg('line', { x1: LW, x2: LW, y1: 2, y2: rows.length * H, stroke: '#c3cedc' }));
    box.appendChild(s);
  }

  function pendek(nama) { return String(nama).replace(/^Departemen /, '').replace(/^Biro /, '').replace(/^Pembinaan Hubungan/, 'Hubungan').replace(' Tenaga Kerja', ''); }

  function barUnits(units, acts) {
    $('barTitle').textContent = 'Kegiatan per unit menurut status';
    legend('barLegend', STATUS.map(function (s) { return ['c-' + s[0], s[1]]; }));
    var box = $('barChart'); clear(box);
    var max = 0;
    var rows = units.map(function (u) {
      var mine = acts.filter(function (a) { return a.unit_id === u.unit_id; });
      max = Math.max(max, mine.length);
      var seg = STATUS.map(function (s) { return [s[0], mine.filter(function (a) { return a.status === s[0]; }).length]; });
      return { label: pendek(u.name), segments: seg, value: mine.length,
        tip: u.name + '\n' + STATUS.map(function (s, i) { return s[1] + ': ' + seg[i][1]; }).join('\n') };
    });
    if (!acts.length) return kosong(box, 'Belum ada kegiatan.');
    bars(box, rows, max, 'Jumlah kegiatan per unit menurut status');
  }

  function barActivities(acts, labels) {
    $('barTitle').textContent = 'Progres tiap kegiatan';
    legend('barLegend', STATUS.slice(0, 3).map(function (s) { return ['c-' + s[0], s[1]]; }));
    var box = $('barChart'); clear(box);
    if (!acts.length) return kosong(box, 'Belum ada kegiatan.');
    var urut = acts.slice().sort(function (a, b) { return b.progress - a.progress || String(a.name).localeCompare(b.name); });
    bars(box, urut.slice(0, 12).map(function (a) {
      return { label: a.name, segments: [[a.status, Number(a.progress) || 0]], value: (Number(a.progress) || 0) + '%',
        tip: a.name + '\n' + (labels[a.status] || a.status) + ', ' + (Number(a.progress) || 0) + '%' };
    }), 100, 'Progres tiap kegiatan');
    if (urut.length > 12) kosong(box, 'Menampilkan 12 dari ' + urut.length + ' kegiatan.');
  }

  // ---------- Deret waktu ----------
  var HARI = 86400000;
  function hari(s) { return Date.parse(String(s).slice(0, 10) + 'T00:00:00Z'); }
  function iso(t) { return new Date(t).toISOString().slice(0, 10); }
  function tgl(t) { var d = new Date(t); return d.getUTCDate() + ' ' + BULAN[d.getUTCMonth()] + ' ' + d.getUTCFullYear(); }

  // Rencana: tiap kegiatan dianggap naik merata dari tanggal mulai sampai target selesai.
  function rencana(acts, t) {
    return acts.reduce(function (sum, a) {
      var e = hari(a.target_end_date), b = a.start_date ? hari(a.start_date) : e;
      return sum + (t >= e ? 100 : t <= b ? 0 : (t - b) / (e - b) * 100);
    }, 0) / acts.length;
  }
  // Realisasi: rata-rata progres terakhir tiap kegiatan pada akhir hari itu, dari riwayat progres.
  function realisasi(acts, history, today) {
    var ada = {}; acts.forEach(function (a) { ada[a.id] = true; });
    var h = history.filter(function (x) { return ada[x.activity_id]; })
      .sort(function (a, b) { return a.changed_at < b.changed_at ? -1 : 1; });
    var kini = {}, titik = [];
    h.forEach(function (x) {
      kini[x.activity_id] = Number(x.progress) || 0;
      var d = hari(x.changed_at), jumlah = 0;
      Object.keys(kini).forEach(function (k) { jumlah += kini[k]; });
      var p = { t: d, v: jumlah / acts.length };
      if (titik.length && titik[titik.length - 1].t === d) titik[titik.length - 1] = p; else titik.push(p);
    });
    var sekarang = acts.reduce(function (n, a) { return n + (Number(a.progress) || 0); }, 0) / acts.length;
    if (titik.length && titik[titik.length - 1].t >= today) titik[titik.length - 1].v = sekarang; else titik.push({ t: today, v: sekarang });
    return titik;
  }

  function line(acts, history, todayIso) {
    var box = $('lineChart'); clear(box);
    legend('lineLegend', [['garis c-rencana', 'Rencana'], ['garis c-BERJALAN', 'Realisasi']]);
    $('lineNote').textContent = '';
    acts = acts.filter(function (a) { return a.target_end_date; });
    if (!acts.length) return kosong(box, 'Belum ada kegiatan.');
    var today = hari(todayIso), real = realisasi(acts, history || [], today);
    var t0 = real[0].t, t1 = today;
    acts.forEach(function (a) { t0 = Math.min(t0, hari(a.start_date || a.target_end_date)); t1 = Math.max(t1, hari(a.target_end_date)); });
    var a0 = new Date(t0), a1 = new Date(t1);
    t0 = Date.UTC(a0.getUTCFullYear(), a0.getUTCMonth(), 1); t1 = Date.UTC(a1.getUTCFullYear(), a1.getUTCMonth() + 1, 1);

    var W = Math.max(300, Math.round(box.clientWidth || 480)), H = 270, L = 38, R = 12, T = 10, B = 26;
    var X = function (t) { return L + (t - t0) / (t1 - t0) * (W - L - R); };
    var Y = function (v) { return T + (100 - v) / 100 * (H - T - B); };
    var s = svg('svg', { viewBox: '0 0 ' + W + ' ' + H, role: 'img', tabindex: '0',
      'aria-label': 'Rata-rata progres hari ini ' + Math.round(real[real.length - 1].v) + '%, rencana ' + Math.round(rencana(acts, today)) + '%' });
    [0, 25, 50, 75, 100].forEach(function (v) {
      s.appendChild(svg('line', { x1: L, x2: W - R, y1: Y(v), y2: Y(v), stroke: v ? '#e7edf5' : '#c3cedc' }));
      s.appendChild(svg('text', { x: L - 7, y: Y(v) + 4, 'text-anchor': 'end' }, v + '%'));
    });
    var bulan = [], d = new Date(t0);
    while (d.getTime() < t1) { bulan.push(d.getTime()); d = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 1)); }
    var langkah = Math.max(1, Math.ceil(bulan.length / Math.floor((W - L - R) / 46)));
    bulan.forEach(function (t, i) {
      if (i % langkah) return;
      var m = new Date(t);
      s.appendChild(svg('text', { x: X(t), y: H - 7 }, BULAN[m.getUTCMonth()] + (i === 0 || m.getUTCMonth() < langkah ? ' ' + String(m.getUTCFullYear()).slice(2) : '')));
    });

    var r = [], step = Math.max(HARI, Math.round((t1 - t0) / HARI / 120) * HARI);
    for (var t = t0; t <= t1; t += step) r.push([t, rencana(acts, t)]);
    s.appendChild(svg('polyline', { points: r.map(function (p) { return X(p[0]).toFixed(1) + ',' + Y(p[1]).toFixed(1); }).join(' '),
      fill: 'none', stroke: '#8a99ad', 'stroke-width': 2, 'stroke-dasharray': '6 5' }));

    // Progres bertahan sampai ada pembaruan berikutnya, jadi garisnya bertangga.
    var jalur = '', terakhir = real[real.length - 1];
    real.forEach(function (p, i) { jalur += i ? 'H' + X(p.t).toFixed(1) + 'V' + Y(p.v).toFixed(1) : 'M' + X(p.t).toFixed(1) + ' ' + Y(p.v).toFixed(1); });
    s.appendChild(svg('path', { d: jalur + 'V' + Y(0) + 'H' + X(real[0].t).toFixed(1) + 'Z', fill: '#1456a1', 'fill-opacity': 0.1 }));
    s.appendChild(svg('path', { d: jalur, fill: 'none', stroke: '#1456a1', 'stroke-width': 2.5, 'stroke-linejoin': 'round' }));
    s.appendChild(svg('circle', { cx: X(today), cy: Y(terakhir.v), r: 5, fill: '#1456a1', stroke: '#fff', 'stroke-width': 2 }));
    var kanan = X(today) > W - 110;
    s.appendChild(svg('text', { x: X(today) + (kanan ? -9 : 9), y: Math.max(T + 12, Y(terakhir.v) - 18), class: 'val', 'text-anchor': kanan ? 'end' : 'start' }, 'Hari ini ' + Math.round(terakhir.v) + '%'));

    var garis = svg('line', { y1: T, y2: H - B, stroke: '#5a6b84', 'stroke-width': 1, visibility: 'hidden' });
    s.appendChild(garis);
    var area = svg('rect', { x: L, y: T, width: W - L - R, height: H - T - B, fill: 'transparent' });
    area.addEventListener('pointermove', function (e) {
      var k = s.getBoundingClientRect(), t = t0 + ((e.clientX - k.left) * W / k.width - L) / (W - L - R) * (t1 - t0);
      t = hari(iso(Math.max(t0, Math.min(t1, t))));
      var nyata = null; real.forEach(function (p) { if (p.t <= t) nyata = p.v; });
      garis.setAttribute('x1', X(t)); garis.setAttribute('x2', X(t)); garis.setAttribute('visibility', 'visible');
      showTip(e.clientX, e.clientY, tgl(t) + '\nRencana: ' + Math.round(rencana(acts, t)) + '%' + (nyata !== null && t <= today ? '\nRealisasi: ' + Math.round(nyata) + '%' : ''));
    });
    area.addEventListener('pointerleave', function () { garis.setAttribute('visibility', 'hidden'); hideTip(); });
    s.appendChild(area); box.appendChild(s);
    $('lineNote').textContent = 'Rencana dihitung merata dari tanggal mulai sampai target selesai tiap kegiatan.';
  }

  function reset() {
    ['barLegend', 'barChart', 'lineLegend', 'lineChart'].forEach(function (id) { clear($(id)); });
    $('barTitle').textContent = ''; $('lineNote').textContent = ''; hideTip();
  }
  return { barUnits: barUnits, barActivities: barActivities, line: line, reset: reset };
})();
