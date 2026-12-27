/* Export Excel / PDF (khusus admin). Dipanggil dari tab Export di admin.html */

// Jenis order Minilab (urutan dan warna sama dengan halaman Hasil Order)
const X_ORDER_TYPES = [
  ['pas_photo', 'Pas Photo', [14, 59, 59]],
  ['job_application', 'Job Application', [196, 117, 90]],
  ['pas_photo_profile', 'Pas Photo Profile', [227, 178, 92]],
];
const isMinilabPos = (pos) => !!pos && pos.name.trim().toLowerCase() === 'minilab';
const avg1 = (n) => (Math.round(n * 10) / 10).toLocaleString('id-ID');

let xFmt = 'xlsx';
let xBound = false;

function initExportTab(peopleList, positionsList) {
  // Isi pilihan orang (urut posisi lalu nama)
  const sel = $('x-person');
  const current = sel.value;
  sel.innerHTML = '<option value="">Semua orang</option>' + positionsList.map((pos) => {
    const group = peopleList.filter((p) => p.position_id === pos.id)
      .sort((a, b) => a.name.localeCompare(b.name));
    if (!group.length) return '';
    return `<optgroup label="${escapeHtml(pos.name)}">`
      + group.map((p) => `<option value="${p.id}">${escapeHtml(p.name)}</option>`).join('')
      + '</optgroup>';
  }).join('');
  sel.value = current;

  if (xBound) return;
  xBound = true;

  $('x-fmt-xlsx').addEventListener('click', () => setXFormat('xlsx'));
  $('x-fmt-pdf').addEventListener('click', () => setXFormat('pdf'));
  document.querySelectorAll('[data-preset]').forEach((b) =>
    b.addEventListener('click', () => setPreset(b.dataset.preset))
  );
  $('x-all').addEventListener('change', () => {
    ['x-ringkasan', 'x-harian', 'x-promo'].forEach((id) => { $(id).checked = $('x-all').checked; });
  });
  ['x-ringkasan', 'x-harian', 'x-promo'].forEach((id) =>
    $(id).addEventListener('change', () => {
      $('x-all').checked = ['x-ringkasan', 'x-harian', 'x-promo'].every((i) => $(i).checked);
    })
  );
  $('x-run').addEventListener('click', runExport);
  setPreset('month');
}

function setXFormat(f) {
  xFmt = f;
  $('x-fmt-xlsx').classList.toggle('active', f === 'xlsx');
  $('x-fmt-pdf').classList.toggle('active', f === 'pdf');
  $('x-perorang-wrap').classList.toggle('hidden', f !== 'pdf');
}

function setPreset(p) {
  const today = todayISO();
  let from, to;
  if (p === 'today') { from = to = today; }
  else if (p === 'week') { from = weekStart(today); to = addDays(from, 6); }
  else if (p === 'lastmonth') { const m = addMonths(currentYM(), -1); from = monthStart(m); to = monthEnd(m); }
  else { from = monthStart(currentYM()); to = monthEnd(currentYM()); }
  $('x-from').value = from;
  $('x-to').value = to;
}

/* ---------- Pengumpulan data ---------- */
// Target periode = target bulanan dibagi proporsional jumlah hari yang masuk periode
function periodTarget(personId, from, to, tmap) {
  let total = 0;
  let ym = from.slice(0, 7);
  const last = to.slice(0, 7);
  while (ym <= last) {
    const t = tmap[`${ym}|${personId}`] || 0;
    if (t) {
      const s = from > monthStart(ym) ? from : monthStart(ym);
      const e = to < monthEnd(ym) ? to : monthEnd(ym);
      total += (t * (diffDays(s, e) + 1)) / daysInMonth(ym);
    }
    ym = addMonths(ym, 1);
  }
  return Math.round(total);
}

async function gatherExportData(from, to) {
  const [positions, people, sales, promoSales, promos, tg, orders] = await Promise.all([
    getPositions(),
    getPeople(),
    getSalesRange(from, to),
    getPromoSalesRange(from, to),
    getPromos(),
    db.from('person_targets').select('month,person_id,target')
      .gte('month', monthStart(from.slice(0, 7))).lte('month', monthStart(to.slice(0, 7))),
    // Pengerjaan order Minilab; kalau tabelnya belum ada, laporan sales tetap jalan
    fetchAll(() => db.from('minilab_orders').select('*').gte('work_date', from).lte('work_date', to).order('id')).catch(() => []),
  ]);
  if (tg.error) throw tg.error;

  const tmap = {};
  tg.data.forEach((t) => { tmap[`${t.month.slice(0, 7)}|${t.person_id}`] = Number(t.target); });

  const posMap = Object.fromEntries(positions.map((p) => [p.id, p]));
  const posOrder = Object.fromEntries(positions.map((p, i) => [p.id, i]));
  const promoMap = Object.fromEntries(promos.map((p) => [p.id, p]));

  const stats = {};
  people.forEach((p) => {
    stats[p.id] = {
      person: p, position: posMap[p.position_id],
      total: 0, daily: {}, salesRows: [],
      promoQty: 0, promoRows: [], promoByProduct: {},
      isMinilab: isMinilabPos(posMap[p.position_id]),
      orderTotal: 0, orderByType: {}, orderDaily: {}, workDays: 0, orderAvg: 0,
    };
  });

  sales.forEach((s) => {
    const st = stats[s.person_id];
    if (!st) return;
    const a = Number(s.amount);
    st.total += a;
    st.daily[s.sale_date] = (st.daily[s.sale_date] || 0) + a;
    st.salesRows.push({ date: s.sale_date, amount: a });
  });

  promoSales.forEach((r) => {
    const st = stats[r.person_id];
    if (!st) return;
    const q = Number(r.qty);
    const name = promoMap[r.promo_id] ? promoMap[r.promo_id].product_name : '-';
    st.promoQty += q;
    st.promoByProduct[name] = (st.promoByProduct[name] || 0) + q;
    st.promoRows.push({ date: r.sale_date, product: name, qty: q });
  });

  orders.forEach((o) => {
    const st = stats[o.person_id];
    if (!st) return;
    const q = Number(o.qty);
    st.orderTotal += q;
    st.orderByType[o.order_type] = (st.orderByType[o.order_type] || 0) + q;
    const day = (st.orderDaily[o.work_date] ||= {});
    day[o.order_type] = (day[o.order_type] || 0) + q;
  });

  Object.values(stats).forEach((st) => {
    // Hari kerja = hari yang ada input pengerjaan
    st.workDays = Object.keys(st.orderDaily).length;
    st.orderAvg = st.workDays ? st.orderTotal / st.workDays : 0;
    st.target = periodTarget(st.person.id, from, to, tmap);
    st.pct = pct(st.total, st.target);
    // Target harian rata-rata pada periode (target bulanan / jumlah hari)
    st.dailyTarget = Math.round(st.target / (diffDays(from, to) + 1));
  });

  // Peringkat berdasarkan realisasi (persentase terhadap target) pada periode
  const ranked = Object.values(stats).filter((st) => st.target > 0 && !st.isMinilab).sort((a, b) => b.pct - a.pct || b.total - a.total);
  ranked.forEach((st, i) => { st.rank = i + 1; });
  const rankedOrders = Object.values(stats).filter((st) => st.orderTotal > 0).sort((a, b) => b.orderTotal - a.orderTotal);
  rankedOrders.forEach((st, i) => { st.orderRank = i + 1; });

  const list = Object.values(stats)
    .filter((st) => st.total > 0 || st.target > 0 || st.promoQty > 0 || st.orderTotal > 0)
    .sort((a, b) =>
      (posOrder[a.person.position_id] ?? 99) - (posOrder[b.person.position_id] ?? 99)
      || a.person.name.localeCompare(b.person.name));

  return { from, to, positions, promos, promoMap, stats, list, tmap, rankedCount: ranked.length, orderRankedCount: rankedOrders.length };
}

function selectPeople(data, personId) {
  if (personId) {
    const st = data.stats[personId];
    return st ? [st] : [];
  }
  return data.list;
}

/* ---------- Proses utama ---------- */
async function runExport() {
  const from = $('x-from').value;
  const to = $('x-to').value;
  if (!from || !to) return showToast('Pilih periode dulu');
  if (to < from) return showToast('Tanggal akhir harus setelah tanggal awal');

  const opts = {
    ringkasan: $('x-ringkasan').checked,
    harian: $('x-harian').checked,
    promo: $('x-promo').checked,
    personId: $('x-person').value,
    perOrang: xFmt === 'pdf' && $('x-perorang').checked,
  };
  if (!opts.ringkasan && !opts.harian && !opts.promo) return showToast('Pilih minimal satu isi laporan');

  if (xFmt === 'xlsx' && typeof XLSX === 'undefined') return showToast('Library Excel belum termuat. Cek koneksi internet.');
  if (xFmt === 'pdf' && !(window.jspdf && window.jspdf.jsPDF)) return showToast('Library PDF belum termuat. Cek koneksi internet.');

  $('x-run').disabled = true;
  $('x-status').textContent = 'Memuat data...';
  try {
    const data = await gatherExportData(from, to);
    const sel = selectPeople(data, opts.personId);
    if (!sel.length) {
      $('x-status').textContent = 'Tidak ada data pada periode dan pilihan ini.';
      return;
    }
    if (xFmt === 'xlsx') {
      buildXlsx(data, opts, sel);
    } else {
      $('x-status').textContent = 'Menyusun PDF...';
      await buildPdf(data, opts, sel);
    }
    $('x-status').textContent = 'Selesai. File sudah diunduh.';
  } catch (e) {
    console.error(e);
    $('x-status').textContent = '';
    showToast('Gagal export: ' + (e.message || 'cek koneksi'));
  } finally {
    $('x-run').disabled = false;
  }
}

function fileSuffix(data, opts, sel) {
  const who = opts.personId && sel[0] ? '-' + slugify(sel[0].person.name) : '';
  return `${who}_${data.from}_${data.to}`;
}

/* ======================= EXCEL ======================= */
function addSheet(wb, name, rows, widths, fmts) {
  const ws = XLSX.utils.aoa_to_sheet(rows);
  ws['!cols'] = widths.map((w) => ({ wch: w }));
  for (let r = 1; r < rows.length; r++) {
    fmts.forEach((f, c) => {
      const cell = ws[XLSX.utils.encode_cell({ r, c })];
      if (cell && cell.t === 'n' && f) cell.z = f;
    });
  }
  XLSX.utils.book_append_sheet(wb, ws, name);
}

function buildXlsx(data, opts, sel) {
  const minilab = sel.filter((s) => s.isMinilab);
  sel = sel.filter((s) => !s.isMinilab);
  const wb = XLSX.utils.book_new();
  const periode = `${fmtDate(data.from)} - ${fmtDate(data.to)}`;

  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([
    ['Laporan', 'BANDA SALES ACHIEVEMENT'],
    ['Periode', periode],
    ['Dibuat', new Date().toLocaleString('id-ID')],
    ['Catatan', 'Target pada periode tidak penuh sebulan dihitung proporsional jumlah hari.'],
  ]), 'Info');

  if (opts.ringkasan && sel.length) {
    const rows = [['Nama', 'Posisi', 'Total Sales', 'Target Periode', 'Realisasi', 'Peringkat Sales', 'Qty Promo']];
    sel.forEach((st) => rows.push([
      st.person.name, st.position ? st.position.name : '-', st.total, st.target,
      st.target ? st.total / st.target : '', st.rank || '', st.promoQty,
    ]));
    const sumT = sel.reduce((a, s) => a + s.total, 0);
    const sumTg = sel.reduce((a, s) => a + s.target, 0);
    rows.push(['TOTAL', '', sumT, sumTg, sumTg ? sumT / sumTg : '', '', sel.reduce((a, s) => a + s.promoQty, 0)]);
    addSheet(wb, 'Ringkasan', rows, [20, 18, 16, 16, 10, 16, 10], [null, null, '#,##0', '#,##0', '0.0%', '0', '#,##0']);
  }

  if (opts.harian && sel.length) {
    const all = [];
    sel.forEach((st) => st.salesRows.forEach((r) => all.push({ ...r, st })));
    all.sort((a, b) => a.date.localeCompare(b.date) || a.st.person.name.localeCompare(b.st.person.name));
    const rows = [['Tanggal', 'Nama', 'Posisi', 'Nominal']];
    all.forEach((r) => rows.push([fmtDate(r.date), r.st.person.name, r.st.position ? r.st.position.name : '-', r.amount]));
    addSheet(wb, 'Penjualan', rows, [12, 20, 18, 16], [null, null, null, '#,##0']);

    // Rekap harian (tanggal x orang)
    const head = ['Tanggal', ...sel.map((s) => s.person.name), 'Total'];
    const rekap = [head];
    for (let d = data.from; d <= data.to; d = addDays(d, 1)) {
      const vals = sel.map((s) => s.daily[d] || 0);
      rekap.push([fmtDate(d), ...vals, vals.reduce((a, b) => a + b, 0)]);
    }
    const totals = sel.map((s) => s.total);
    rekap.push(['TOTAL', ...totals, totals.reduce((a, b) => a + b, 0)]);
    addSheet(wb, 'Rekap Harian', rekap, [12, ...sel.map(() => 14), 16], [null, ...sel.map(() => '#,##0'), '#,##0']);
  }

  if (opts.promo && sel.length) {
    const all = [];
    sel.forEach((st) => st.promoRows.forEach((r) => all.push({ ...r, st })));
    all.sort((a, b) => a.date.localeCompare(b.date) || a.st.person.name.localeCompare(b.st.person.name));
    const rows = [['Tanggal', 'Nama', 'Produk Promo', 'Qty']];
    all.forEach((r) => rows.push([fmtDate(r.date), r.st.person.name, r.product, r.qty]));
    addSheet(wb, 'Promo', rows, [12, 20, 26, 8], [null, null, null, '#,##0']);

    const byProd = {};
    all.forEach((r) => { byProd[r.product] = (byProd[r.product] || 0) + r.qty; });
    const rekap = [['Produk Promo', 'Berlaku', 'Target Qty', 'Qty Terjual (periode)']];
    Object.keys(byProd).forEach((name) => {
      const p = data.promos.find((x) => x.product_name === name);
      rekap.push([name, p ? `${fmtDate(p.start_date)} - ${fmtDate(p.end_date)}` : '-', p && p.target_qty ? p.target_qty : '', byProd[name]]);
    });
    addSheet(wb, 'Rekap Promo', rekap, [26, 24, 12, 20], [null, null, '#,##0', '#,##0']);
  }

  if (minilab.length && opts.ringkasan) {
    const rows = [['Nama', 'Hari Kerja', ...X_ORDER_TYPES.map((t) => t[1]), 'Total Order', 'Rata-rata per Hari Kerja']];
    minilab.forEach((st) => rows.push([st.person.name, st.workDays, ...X_ORDER_TYPES.map((t) => st.orderByType[t[0]] || 0), st.orderTotal, Math.round(st.orderAvg * 10) / 10]));
    const days = minilab.reduce((a, s) => a + s.workDays, 0);
    const tot = minilab.reduce((a, s) => a + s.orderTotal, 0);
    rows.push(['TOTAL', days, ...X_ORDER_TYPES.map((t) => minilab.reduce((a, s) => a + (s.orderByType[t[0]] || 0), 0)), tot, days ? Math.round(tot / days * 10) / 10 : '']);
    addSheet(wb, 'Pengerjaan Order', rows, [20, 12, 14, 16, 20, 12, 22], [null, '0', '#,##0', '#,##0', '#,##0', '#,##0', '0.0']);
  }
  if (minilab.length && opts.harian) {
    const all = [];
    minilab.forEach((st) => Object.entries(st.orderDaily).forEach(([date, types]) => X_ORDER_TYPES.forEach(([k, label]) => {
      if (types[k]) all.push({ date, name: st.person.name, label, qty: types[k] });
    })));
    all.sort((a, b) => a.date.localeCompare(b.date) || a.name.localeCompare(b.name));
    const rows = [['Tanggal', 'Nama', 'Jenis Order', 'Jumlah']];
    all.forEach((r) => rows.push([fmtDate(r.date), r.name, r.label, r.qty]));
    addSheet(wb, 'Order Harian', rows, [12, 20, 20, 10], [null, null, null, '#,##0']);
  }

  XLSX.writeFile(wb, `Laporan-Sales${fileSuffix(data, opts, [...sel, ...minilab])}.xlsx`);
}

/* ======================= PDF ======================= */
const PDF_TEAL = [14, 59, 59];
const PDF_SAND = [228, 214, 200];
const PDF_SOFT = [250, 246, 241];
const PDF_MUTED = [107, 128, 125];

// Rata kanan / tengah untuk kolom angka, termasuk judul dan baris total
function alignCells(right, center = []) {
  return {
    didParseCell: (h) => {
      if (right.includes(h.column.index)) h.cell.styles.halign = 'right';
      if (center.includes(h.column.index)) h.cell.styles.halign = 'center';
    },
  };
}

// Foto dari folder img/avatars (di GitHub), dikonversi jadi JPEG persegi
async function loadAvatarJPEG(name) {
  const slug = slugify(name);
  for (const ext of AVATAR_EXTS) {
    try {
      const res = await fetch(`img/avatars/${slug}.${ext}`);
      if (!res.ok) continue;
      const blob = await res.blob();
      if (!blob.type.startsWith('image/')) continue;
      return await blobToSquareJPEG(blob);
    } catch (e) { /* coba format berikutnya */ }
  }
  return null;
}

function blobToSquareJPEG(blob) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(blob);
    const img = new Image();
    img.onload = () => {
      const size = 400;
      const c = document.createElement('canvas');
      c.width = c.height = size;
      const ctx = c.getContext('2d');
      ctx.fillStyle = '#fff';
      ctx.fillRect(0, 0, size, size);
      ctx.beginPath();
      ctx.arc(size / 2, size / 2, size / 2, 0, Math.PI * 2);
      ctx.closePath();
      ctx.clip(); // foto dipotong bulat
      const s = Math.min(img.width, img.height);
      ctx.drawImage(img, (img.width - s) / 2, (img.height - s) / 2, s, s, 0, 0, size, size);
      URL.revokeObjectURL(url);
      resolve(c.toDataURL('image/jpeg', 0.9));
    };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('foto tidak terbaca')); };
    img.src = url;
  });
}

function pdfFooter(doc, label) {
  const n = doc.internal.getNumberOfPages();
  const W = doc.internal.pageSize.getWidth();
  const H = doc.internal.pageSize.getHeight();
  for (let i = 1; i <= n; i++) {
    doc.setPage(i);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(...PDF_MUTED);
    doc.text(label, 14, H - 8);
    doc.text(`Halaman ${i} dari ${n}`, W - 14, H - 8, { align: 'right' });
  }
}

async function buildPdf(data, opts, sel) {
  const { jsPDF } = window.jspdf;
  const periode = `${fmtDate(data.from)} - ${fmtDate(data.to)}`;
  const doc = new jsPDF({ orientation: opts.perOrang ? 'portrait' : 'landscape', unit: 'mm', format: 'a4' });

  if (opts.perOrang) await pdfPerPerson(doc, data, opts, sel, periode);
  else pdfReport(doc, data, opts, sel, periode);

  pdfFooter(doc, `BANDA SALES ACHIEVEMENT  |  Periode ${periode}  |  Dicetak ${new Date().toLocaleDateString('id-ID')}`);
  doc.save(`${opts.perOrang ? 'Pencapaian' : 'Laporan-Sales'}${fileSuffix(data, opts, sel)}.pdf`);
}

/* ---- PDF: laporan gabungan ---- */
function pdfReport(doc, data, opts, sel, periode) {
  const minilab = sel.filter((s) => s.isMinilab);
  sel = sel.filter((s) => !s.isMinilab);
  const W = doc.internal.pageSize.getWidth();
  doc.setFillColor(...PDF_TEAL);
  doc.rect(0, 0, W, 22, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(14);
  doc.text('BANDA SALES ACHIEVEMENT', 14, 11);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.text('Laporan Penjualan', 14, 17);
  doc.text(`Periode ${periode}`, W - 14, 14, { align: 'right' });

  let y = 30;
  const base = {
    theme: 'striped',
    margin: { left: 14, right: 14, bottom: 16 },
    headStyles: { fillColor: PDF_TEAL, textColor: 255, fontStyle: 'bold' },
    footStyles: { fillColor: PDF_SAND, textColor: PDF_TEAL, fontStyle: 'bold' },
    alternateRowStyles: { fillColor: PDF_SOFT },
    styles: { font: 'helvetica', fontSize: 9, cellPadding: 2 },
  };
  const title = (text) => {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(11);
    doc.setTextColor(...PDF_TEAL);
    doc.text(text, 14, y);
    y += 3;
  };

  if (opts.ringkasan && sel.length) {
    title('Ringkasan realisasi vs target');
    const body = sel.map((st) => [
      st.person.name, st.position ? st.position.name : '-', formatNumber(st.total), formatNumber(st.dailyTarget),
      st.target ? fmtPct(st.pct) : '-', st.rank ? '#' + st.rank : '-', formatNumber(st.promoQty),
    ]);
    const sumT = sel.reduce((a, s) => a + s.total, 0);
    const sumTg = sel.reduce((a, s) => a + s.target, 0);
    const sumDaily = sel.reduce((a, s) => a + s.dailyTarget, 0);
    doc.autoTable({
      ...base, startY: y,
      head: [['Nama', 'Posisi', 'Total Sales (Rp)', 'Target Harian (Rp)', 'Realisasi', 'Peringkat', 'Qty Promo']],
      body,
      foot: [['TOTAL', '', formatNumber(sumT), formatNumber(sumDaily), sumTg ? fmtPct(pct(sumT, sumTg)) : '-', '', formatNumber(sel.reduce((a, s) => a + s.promoQty, 0))]],
      ...alignCells([2, 3, 4, 6], [5]),
    });
    y = doc.lastAutoTable.finalY + 10;
  }

  if (opts.harian && sel.length) {
    if (y > 160) { doc.addPage(); y = 18; }
    title('Rekap penjualan harian (Rp)');
    const dates = [];
    for (let d = data.from; d <= data.to; d = addDays(d, 1)) dates.push(d);
    const head = [['Tanggal', ...sel.map((s) => s.person.name), 'Total']];
    const body = dates.map((d) => {
      const vals = sel.map((s) => s.daily[d] || 0);
      return [fmtDate(d), ...vals.map((v) => (v ? formatNumber(v) : '-')), formatNumber(vals.reduce((a, b) => a + b, 0))];
    });
    const totals = sel.map((s) => s.total);
    const cs = {};
    for (let i = 1; i <= sel.length + 1; i++) cs[i] = { halign: 'right' };
    doc.autoTable({
      ...base, startY: y, head, body,
      foot: [['TOTAL', ...totals.map(formatNumber), formatNumber(totals.reduce((a, b) => a + b, 0))]],
      ...alignCells(Object.keys(cs).map(Number)),
      styles: { ...base.styles, fontSize: sel.length > 8 ? 7 : 8 },
    });
    y = doc.lastAutoTable.finalY + 10;
  }

  if (minilab.length && (opts.ringkasan || opts.harian)) {
    if (y > 150) { doc.addPage(); y = 18; }
    title('Pengerjaan order Minilab');
    const days = minilab.reduce((a, s) => a + s.workDays, 0);
    const tot = minilab.reduce((a, s) => a + s.orderTotal, 0);
    doc.autoTable({
      ...base, startY: y,
      head: [['Nama', 'Hari kerja', ...X_ORDER_TYPES.map((t) => t[1]), 'Total order', 'Rata-rata / hari kerja']],
      body: minilab.map((st) => [st.person.name, st.workDays, ...X_ORDER_TYPES.map((t) => formatNumber(st.orderByType[t[0]] || 0)), formatNumber(st.orderTotal), avg1(st.orderAvg)]),
      foot: [['TOTAL', days, ...X_ORDER_TYPES.map((t) => formatNumber(minilab.reduce((a, s) => a + (s.orderByType[t[0]] || 0), 0))), formatNumber(tot), days ? avg1(tot / days) : '-']],
      ...alignCells([1, 2, 3, 4, 5, 6]),
    });
    y = doc.lastAutoTable.finalY + 10;
  }

  if (opts.promo && sel.length) {
    const all = [];
    sel.forEach((st) => st.promoRows.forEach((r) => all.push({ ...r, name: st.person.name })));
    all.sort((a, b) => a.date.localeCompare(b.date) || a.name.localeCompare(b.name));
    if (y > 150) { doc.addPage(); y = 18; }
    title('Penjualan produk promo');
    if (!all.length) {
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(9);
      doc.setTextColor(...PDF_MUTED);
      doc.text('Tidak ada penjualan promo pada periode ini.', 14, y + 6);
    } else {
      doc.autoTable({
        ...base, startY: y,
        head: [['Tanggal', 'Nama', 'Produk promo', 'Qty']],
        body: all.map((r) => [fmtDate(r.date), r.name, r.product, formatNumber(r.qty)]),
        foot: [['TOTAL', '', '', formatNumber(all.reduce((a, r) => a + r.qty, 0))]],
        ...alignCells([3]),
      });
    }
  }
}

/* ---- PDF: satu halaman per orang (lembar pencapaian) ---- */
function statBox(doc, x, y, w, label, value, sub) {
  doc.setDrawColor(239, 231, 222);
  doc.setFillColor(...PDF_SOFT);
  doc.roundedRect(x, y, w, 22, 3, 3, 'FD');
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.5);
  doc.setTextColor(...PDF_MUTED);
  doc.text(label.toUpperCase(), x + 4, y + 6.5);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12.5);
  doc.setTextColor(...PDF_TEAL);
  doc.text(value, x + 4, y + 14.5);
  if (sub) {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(...PDF_MUTED);
    doc.text(sub, x + 4, y + 19.5);
  }
}

async function pdfPerPerson(doc, data, opts, sel, periode) {
  const W = doc.internal.pageSize.getWidth();

  for (let i = 0; i < sel.length; i++) {
    const st = sel[i];
    if (i > 0) doc.addPage();
    $('x-status').textContent = `Menyusun PDF... (${i + 1}/${sel.length})`;

    // Header
    doc.setFillColor(...PDF_TEAL);
    doc.rect(0, 0, W, 24, 'F');
    doc.setTextColor(255, 255, 255);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(13);
    doc.text('BANDA SALES ACHIEVEMENT', 14, 11);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9);
    doc.text(st.isMinilab ? 'Lembar Pencapaian Pengerjaan Order' : 'Lembar Pencapaian Sales', 14, 17);
    doc.text(`Periode ${periode}`, W - 14, 14, { align: 'right' });

    // Foto atau inisial
    const photo = await loadAvatarJPEG(st.person.name);
    if (photo) {
      doc.addImage(photo, 'JPEG', 14, 32, 34, 34);
      doc.setDrawColor(...PDF_SAND);
      doc.setLineWidth(0.8);
      doc.circle(31, 49, 17, 'S'); // garis tepi lingkaran
    } else {
      doc.setFillColor(...PDF_SAND);
      doc.circle(31, 49, 17, 'F');
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(24);
      doc.setTextColor(107, 63, 38);
      doc.text(String(st.person.name).charAt(0).toUpperCase(), 31, 57, { align: 'center' });
    }

    // Identitas
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(18);
    doc.setTextColor(...PDF_TEAL);
    doc.text(st.person.name, 56, 42);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(10);
    doc.setTextColor(...PDF_MUTED);
    doc.text(st.position ? st.position.name : '-', 56, 49);
    doc.text(`Bergabung ${fmtDate(st.person.join_date)}`, 56, 55);
    if (st.isMinilab && st.orderRank) doc.text(`Peringkat pengerjaan #${st.orderRank} dari ${data.orderRankedCount} orang`, 56, 61);
    else if (!st.isMinilab && st.rank) doc.text(`Peringkat realisasi #${st.rank} dari ${data.rankedCount} orang`, 56, 61);

    let y = 72;
    if (st.isMinilab) {
      pdfMinilabBody(doc, opts, st, y, W);
      continue;
    }

    if (opts.ringkasan) {
      const gap = 4;
      const bw = (W - 28 - gap * 3) / 4;
      statBox(doc, 14, y, bw, 'Total sales', rupiah(st.total));
      statBox(doc, 14 + (bw + gap), y, bw, 'Target harian', st.dailyTarget ? rupiah(st.dailyTarget) : '-');
      statBox(doc, 14 + (bw + gap) * 2, y, bw, 'Realisasi', st.target ? fmtPct(st.pct) : '-');
      statBox(doc, 14 + (bw + gap) * 3, y, bw, 'Qty promo', `${formatNumber(st.promoQty)} pcs`);
      y += 28;

      // Bar realisasi
      doc.setFillColor(...PDF_SAND);
      doc.roundedRect(14, y, W - 28, 3.5, 1.7, 1.7, 'F');
      if (st.target) {
        doc.setFillColor(...PDF_TEAL);
        doc.roundedRect(14, y, Math.max(3.5, ((W - 28) * Math.min(st.pct, 100)) / 100), 3.5, 1.7, 1.7, 'F');
      }
      y += 12;
    }

    const base = {
      theme: 'striped',
      margin: { left: 14, right: 14, top: 18, bottom: 16 },
      headStyles: { fillColor: PDF_TEAL, textColor: 255, fontStyle: 'bold' },
      footStyles: { fillColor: PDF_SAND, textColor: PDF_TEAL, fontStyle: 'bold' },
      alternateRowStyles: { fillColor: PDF_SOFT },
      styles: { font: 'helvetica', fontSize: 9, cellPadding: 2 },
    };
    const title = (text) => {
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(11);
      doc.setTextColor(...PDF_TEAL);
      doc.text(text, 14, y);
      y += 3;
    };

    if (opts.harian) {
      title('Penjualan harian');
      const days = Object.keys(st.daily).sort();
      if (!days.length) {
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(9);
        doc.setTextColor(...PDF_MUTED);
        doc.text('Tidak ada penjualan pada periode ini.', 14, y + 6);
        y += 14;
      } else {
        const body = days.map((d) => {
          const ym = d.slice(0, 7);
          const mt = data.tmap[`${ym}|${st.person.id}`] || 0;
          const dt = mt / daysInMonth(ym);
          const wd = parseISO(d).toLocaleDateString('id-ID', { weekday: 'short' });
          return [`${wd}, ${fmtDate(d)}`, formatNumber(st.daily[d]), dt ? fmtPct(pct(st.daily[d], dt)) : '-'];
        });
        doc.autoTable({
          ...base, startY: y,
          head: [['Tanggal', 'Penjualan (Rp)', '% target harian']],
          body,
          foot: [['TOTAL', formatNumber(st.total), st.target ? fmtPct(st.pct) + ' dari target' : '']],
          ...alignCells([1, 2]),
        });
        y = doc.lastAutoTable.finalY + 10;
      }
    }

    if (opts.promo) {
      if (y > 235) { doc.addPage(); y = 20; }
      title('Penjualan produk promo');
      if (!st.promoRows.length) {
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(9);
        doc.setTextColor(...PDF_MUTED);
        doc.text('Tidak ada penjualan promo pada periode ini.', 14, y + 6);
      } else {
        const rows = [...st.promoRows].sort((a, b) => a.date.localeCompare(b.date));
        doc.autoTable({
          ...base, startY: y,
          head: [['Tanggal', 'Produk promo', 'Qty']],
          body: rows.map((r) => [fmtDate(r.date), r.product, formatNumber(r.qty)]),
          foot: [['TOTAL', '', formatNumber(st.promoQty)]],
          ...alignCells([2]),
        });
      }
    }
  }
}

/* ---- Isi lembar pencapaian untuk orang Minilab (bukan sales) ---- */
function pdfMinilabBody(doc, opts, st, y, W) {
  const base = {
    theme: 'striped',
    margin: { left: 14, right: 14, top: 18, bottom: 16 },
    headStyles: { fillColor: PDF_TEAL, textColor: 255, fontStyle: 'bold' },
    footStyles: { fillColor: PDF_SAND, textColor: PDF_TEAL, fontStyle: 'bold' },
    alternateRowStyles: { fillColor: PDF_SOFT },
    styles: { font: 'helvetica', fontSize: 9, cellPadding: 2 },
  };
  const muted = (text, x, yy) => {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9);
    doc.setTextColor(...PDF_MUTED);
    doc.text(text, x, yy);
  };

  if (opts.ringkasan) {
    const top = X_ORDER_TYPES.slice().sort((a, b) => (st.orderByType[b[0]] || 0) - (st.orderByType[a[0]] || 0))[0];
    const gap = 4;
    const bw = (W - 28 - gap * 3) / 4;
    statBox(doc, 14, y, bw, 'Total order', formatNumber(st.orderTotal));
    statBox(doc, 14 + (bw + gap), y, bw, 'Hari kerja', `${st.workDays} hari`, 'hari ada input');
    statBox(doc, 14 + (bw + gap) * 2, y, bw, 'Rata-rata / hari', st.workDays ? avg1(st.orderAvg) : '-', 'order per hari kerja');
    statBox(doc, 14 + (bw + gap) * 3, y, bw, 'Jenis terbanyak', st.orderTotal ? top[1] : '-', st.orderTotal ? `${formatNumber(st.orderByType[top[0]] || 0)} order` : '');
    y += 28;

    // Komposisi jenis order: satu batang bersegmen + keterangan
    const full = W - 28;
    doc.setFillColor(...PDF_SAND);
    doc.roundedRect(14, y, full, 3.5, 1.7, 1.7, 'F');
    let x = 14;
    X_ORDER_TYPES.forEach(([k, , color]) => {
      const v = st.orderByType[k] || 0;
      if (!v || !st.orderTotal) return;
      const w = (full * v) / st.orderTotal;
      doc.setFillColor(...color);
      doc.rect(x, y, w, 3.5, 'F');
      x += w;
    });
    y += 10;
    let lx = 14;
    X_ORDER_TYPES.forEach(([k, label, color]) => {
      const v = st.orderByType[k] || 0;
      doc.setFillColor(...color);
      doc.circle(lx + 1.5, y - 1, 1.5, 'F');
      const text = `${label}  ${formatNumber(v)}${st.orderTotal ? ` (${fmtPct(pct(v, st.orderTotal))})` : ''}`;
      muted(text, lx + 5, y);
      lx += 62;
    });
    y += 12;
  }

  if (opts.harian) {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(11);
    doc.setTextColor(...PDF_TEAL);
    doc.text('Pengerjaan harian', 14, y);
    y += 3;
    const days = Object.keys(st.orderDaily).sort();
    if (!days.length) {
      muted('Tidak ada pengerjaan order pada periode ini.', 14, y + 6);
    } else {
      const body = days.map((d) => {
        const t = st.orderDaily[d];
        const wd = parseISO(d).toLocaleDateString('id-ID', { weekday: 'short' });
        const sum = X_ORDER_TYPES.reduce((a, [k]) => a + (t[k] || 0), 0);
        return [`${wd}, ${fmtDate(d)}`, ...X_ORDER_TYPES.map(([k]) => (t[k] ? formatNumber(t[k]) : '-')), formatNumber(sum)];
      });
      doc.autoTable({
        ...base, startY: y,
        head: [['Tanggal', ...X_ORDER_TYPES.map((t) => t[1]), 'Total']],
        body,
        foot: [
          ['TOTAL', ...X_ORDER_TYPES.map(([k]) => formatNumber(st.orderByType[k] || 0)), formatNumber(st.orderTotal)],
          [`Rata-rata per hari kerja (${st.workDays} hari)`, ...X_ORDER_TYPES.map(([k]) => avg1((st.orderByType[k] || 0) / st.workDays)), avg1(st.orderAvg)],
        ],
        ...alignCells([1, 2, 3, 4]),
      });
    }
  }
}
