/* Laporan penilaian (tab Export di admin.html): PDF ringkas satu halaman & Excel berwarna */
(() => {
  // Satu warna untuk tiap nilai 1-4
  const RGB = { 1: [196, 117, 90], 2: [227, 178, 92], 3: [95, 158, 135], 4: [14, 59, 59] };
  const HEX = { 1: 'FFC4755A', 2: 'FFE3B25C', 3: 'FF5F9E87', 4: 'FF0E3B3B' };
  const INK = [14, 59, 59];
  const MUTE = [140, 150, 150];
  const LINE = [232, 226, 218];
  const tone = (v) => (v < 1.5 ? 1 : v < 2.5 ? 2 : v < 3.5 ? 3 : 4);
  const num = (v) => (v == null ? '-' : v.toFixed(2).replace('.', ','));
  const short = (name) => name.split(' ')[0];
  const mean = (a) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : null);

  $('xl-from').value = $('xl-to').value = currentYM();

  function period() {
    const from = $('xl-from').value;
    const to = $('xl-to').value;
    if (!from || !to || to < from) {
      showToast('Periksa periode bulan');
      return null;
    }
    const label = from === to ? monthLabel(from) : `${monthLabel(from)} - ${monthLabel(to)}`;
    return { from, to, label, file: `${from}_${to}` };
  }

  /* ---------- Data ---------- */
  // Rata-rata nilai tiap KPI dari beberapa bulan
  function aggregate(list, keys) {
    const scores = {};
    keys.forEach((k) => { scores[k] = mean(list.map((r) => r.scores[k]).filter((v) => v));  });
    return { scores, final: mean(list.map((r) => Number(r.final))), months: list.length };
  }

  async function leaderData(p) {
    const [l, k, s] = await Promise.all([
      db.rpc('list_leaders'),
      db.from('kpi_items').select('*').order('sort'),
      db.from('leader_scores').select('*').gte('month', monthStart(p.from)).lte('month', monthStart(p.to)).order('month'),
    ]);
    const error = l.error || k.error || s.error;
    if (error) throw error;
    if (!s.data.length) return null;
    const names = Object.fromEntries(l.data.map((x) => [x.id, x.name]));
    const keys = k.data.map((i) => String(i.id));
    const groups = {};
    s.data.forEach((r) => (groups[r.leader_id] ||= []).push(r));
    const items = Object.entries(groups).map(([id, rows]) => ({ name: names[id] || '-', rows, ...aggregate(rows, keys) }))
      .sort((a, b) => b.final - a.final);
    return { kpis: k.data.map((i) => ({ key: String(i.id), name: i.name })), items, rows: s.data, names };
  }

  const TEAM_KPI = [['absensi', 'Absensi'], ['attitude', 'Attitude'], ['komunikasi', 'Komunikasi'], ['teamwork', 'Teamwork']];

  async function teamData(p) {
    const [l, s, people] = await Promise.all([
      db.rpc('list_leaders'),
      db.from('member_scores').select('*').gte('month', monthStart(p.from)).lte('month', monthStart(p.to)).order('month'),
      getPeople(),
    ]);
    if (l.error || s.error) throw l.error || s.error;
    if (!s.data.length) return null;
    const leaders = Object.fromEntries(l.data.map((x) => [x.id, x.name]));
    const names = Object.fromEntries(people.map((x) => [x.id, x.name]));
    const keys = TEAM_KPI.map((k) => k[0]);
    const byPerson = {};
    s.data.forEach((r) => (byPerson[r.person_id] ||= []).push(r));
    const members = Object.entries(byPerson).map(([id, rows]) => {
      const last = rows[rows.length - 1];
      return { name: names[id] || '-', leader: leaders[last.leader_id] || '-', rows, ...aggregate(rows, keys) };
    });
    const teams = {};
    members.forEach((m) => (teams[m.leader] ||= []).push(m));
    const items = Object.entries(teams).map(([leader, list]) => ({
      name: leader, members: list.sort((a, b) => b.final - a.final), final: mean(list.map((m) => m.final)),
    })).sort((a, b) => b.final - a.final);
    return { kpis: TEAM_KPI.map(([key, name]) => ({ key, name })), items, rows: s.data, names, leaders };
  }

  /* ---------- PDF ---------- */
  const MX = 16;
  const PW = 297;
  const PH = 210;

  function pdfHead(doc, title, p, kpis, x0, gap, big) {
    doc.setTextColor(...INK);
    doc.setFont('helvetica', 'bold');
    if (big) {
      doc.setFontSize(20);
      doc.text(title, MX, 22);
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(10);
      doc.setTextColor(...MUTE);
      doc.text(p.label, MX, 29);
      [[1, '1'], [2, '2'], [3, '3'], [4, '4']].forEach(([t, txt], i) => {
        const x = PW - MX - 66 + i * 22;
        doc.setFillColor(...RGB[t]);
        doc.circle(x, 22, 1.8, 'F');
        doc.text(txt, x + 4, 23.4);
      });
    }
    const y = big ? 42 : 20;
    doc.setFontSize(7.5);
    doc.setTextColor(...MUTE);
    doc.setFont('helvetica', 'bold');
    doc.text('NAMA', MX + 10, y);
    kpis.forEach((k, i) => doc.text(short(k.name).toUpperCase(), x0 + i * gap, y, { align: 'center' }));
    doc.text('NILAI AKHIR', PW - MX - 44, y);
    doc.setDrawColor(...LINE);
    doc.line(MX, y + 3, PW - MX, y + 3);
    return y + 11;
  }

  function chip(doc, x, y, v) {
    if (v == null) {
      doc.setTextColor(...LINE);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(9);
      doc.text('-', x, y + 1, { align: 'center' });
      return;
    }
    const t = tone(v);
    doc.setFillColor(...RGB[t]);
    doc.circle(x, y - 0.8, 4, 'F');
    doc.setTextColor(...(t === 2 ? INK : [255, 255, 255]));
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8);
    doc.text(v.toFixed(1).replace('.', ','), x, y + 0.5, { align: 'center' });
  }

  function bar(doc, y, v) {
    const x = PW - MX - 44;
    doc.setFillColor(...LINE);
    doc.roundedRect(x, y - 2.4, 30, 2.6, 1.3, 1.3, 'F');
    doc.setFillColor(...INK);
    if (v) doc.roundedRect(x, y - 2.4, Math.max(2.6, 30 * v / 4), 2.6, 1.3, 1.3, 'F');
    doc.setTextColor(...INK);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(11);
    doc.text(num(v), PW - MX, y + 0.8, { align: 'right' });
  }

  function footer(doc) {
    const n = doc.getNumberOfPages();
    for (let i = 1; i <= n; i++) {
      doc.setPage(i);
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7.5);
      doc.setTextColor(...MUTE);
      doc.text('BANDA SALES ACHIEVEMENT', MX, PH - 10);
      doc.text(`${fmtDate(todayISO())}  |  ${i}/${n}`, PW - MX, PH - 10, { align: 'right' });
    }
  }

  function rowLine(doc, y, extra = 0) {
    doc.setDrawColor(...LINE);
    doc.line(MX, y + 5 + extra, PW - MX, y + 5 + extra);
  }

  // Catatan: maksimal 2 baris di bawah nama, dipotong dengan ... bila panjang
  const noteOf = (rows) => rows.filter((r) => r.note)
    .map((r) => (rows.length > 1 ? monthLabel(r.month.slice(0, 7)) + ': ' : '') + r.note).join('  |  ');

  function noteLines(doc, text) {
    if (!text) return [];
    doc.setFont('helvetica', 'italic');
    doc.setFontSize(8);
    let lines = doc.splitTextToSize('Catatan: ' + text, PW - 2 * MX - 12);
    if (lines.length > 2) lines = [lines[0], lines[1].replace(/.{0,3}$/, '...')];
    return lines;
  }

  function drawNotes(doc, y, lines) {
    doc.setFont('helvetica', 'italic');
    doc.setFontSize(8);
    doc.setTextColor(...MUTE);
    lines.forEach((t, i) => doc.text(t, MX + 10, y + 7.6 + i * 3.6));
    return lines.length ? lines.length * 3.6 + 2.4 : 0;
  }

  function pdfLeader(d, p) {
    const doc = new window.jspdf.jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
    const gap = 20;
    const x0 = MX + 86;
    let y = pdfHead(doc, 'Penilaian Leader', p, d.kpis, x0, gap, true);
    const line = (name, rank, scores, final, text) => {
      const notes = noteLines(doc, text);
      if (y > PH - 24 - notes.length * 4) {
        doc.addPage();
        y = pdfHead(doc, '', p, d.kpis, x0, gap, false);
      }
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(9);
      doc.setTextColor(...MUTE);
      if (rank) doc.text(String(rank), MX + 2, y + 0.5);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(10.5);
      doc.setTextColor(...INK);
      doc.text(name, MX + 10, y + 0.5);
      d.kpis.forEach((k, i) => chip(doc, x0 + i * gap, y, scores[k.key]));
      bar(doc, y, final);
      const extra = drawNotes(doc, y, notes);
      rowLine(doc, y, extra);
      y += 12 + extra;
    };
    d.items.forEach((it, i) => line(it.name, i + 1, it.scores, it.final, noteOf(it.rows)));
    const avg = {};
    d.kpis.forEach((k) => { avg[k.key] = mean(d.items.map((it) => it.scores[k.key]).filter((v) => v)); });
    doc.setDrawColor(...INK);
    doc.line(MX, y - 6, PW - MX, y - 6);
    line('Rata-rata', null, avg, mean(d.items.map((it) => it.final)));
    footer(doc);
    doc.save(`Penilaian-Leader_${p.file}.pdf`);
  }

  function pdfTeam(d, p) {
    const doc = new window.jspdf.jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
    const gap = 26;
    const x0 = MX + 100;
    let y = pdfHead(doc, 'Penilaian Tim', p, d.kpis, x0, gap, true);
    const room = (h) => {
      if (y > PH - 24 - h) {
        doc.addPage();
        y = pdfHead(doc, '', p, d.kpis, x0, gap, false);
      }
    };
    d.items.forEach((team) => {
      room(24);
      doc.setFillColor(246, 242, 236);
      doc.roundedRect(MX, y - 6, PW - 2 * MX, 9, 2, 2, 'F');
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(10);
      doc.setTextColor(...INK);
      doc.text(`Tim ${team.name}`, MX + 4, y);
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8.5);
      doc.setTextColor(...MUTE);
      doc.text(`${team.members.length} anggota  |  rata-rata ${num(team.final)}`, x0 - 12, y);
      y += 11;
      team.members.forEach((m) => {
        const notes = noteLines(doc, noteOf(m.rows));
        room(12 + notes.length * 4);
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(10);
        doc.setTextColor(...INK);
        doc.text(m.name, MX + 10, y + 0.5);
        d.kpis.forEach((k, i) => chip(doc, x0 + i * gap, y, m.scores[k.key]));
        bar(doc, y, m.final);
        const extra = drawNotes(doc, y, notes);
        rowLine(doc, y, extra);
        y += 11 + extra;
      });
      y += 3;
    });
    footer(doc);
    doc.save(`Penilaian-Tim_${p.file}.pdf`);
  }

  /* ---------- Excel ---------- */
  function sheetStyle(ws, widths) {
    widths.forEach((w, i) => { ws.getColumn(i + 1).width = w; });
    ws.views = [{ state: 'frozen', ySplit: 1, showGridLines: false }];
    const head = ws.getRow(1);
    head.height = 24;
    head.eachCell((c) => {
      c.font = { bold: true, color: { argb: 'FFFFFFFF' }, size: 10 };
      c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF0E3B3B' } };
      c.alignment = { vertical: 'middle', horizontal: 'center' };
    });
    ws.eachRow((r, n) => {
      if (n > 1) {
        r.height = 20;
        r.eachCell((c) => {
          c.alignment = { vertical: 'middle', horizontal: c.col <= 2 ? 'left' : 'center', wrapText: true };
          c.border = { bottom: { style: 'hair', color: { argb: 'FFD9D2C7' } } };
        });
      }
    });
  }

  function colorScores(ws, fromCol, toCol) {
    ws.eachRow((r, n) => {
      if (n === 1) return;
      for (let c = fromCol; c <= toCol; c++) {
        const cell = r.getCell(c);
        if (typeof cell.value !== 'number') continue;
        const t = tone(cell.value);
        cell.numFmt = '0.00';
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: HEX[t] } };
        cell.font = { bold: true, color: { argb: t === 2 ? 'FF0E3B3B' : 'FFFFFFFF' } };
      }
    });
  }

  async function save(wb, name) {
    const buf = await wb.xlsx.writeBuffer();
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([buf], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }));
    a.download = name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  }

  const r2 = (v) => (v == null ? null : Math.round(v * 100) / 100);

  async function xlsxLeader(d, p) {
    const wb = new ExcelJS.Workbook();
    const sum = wb.addWorksheet('Ringkasan');
    sum.addRow(['Peringkat', 'Leader', ...d.kpis.map((k) => k.name), 'Nilai akhir', 'Catatan']);
    d.items.forEach((it, i) => sum.addRow([i + 1, it.name, ...d.kpis.map((k) => r2(it.scores[k.key])), r2(it.final), noteOf(it.rows)]));
    sheetStyle(sum, [11, 22, ...d.kpis.map(() => 16), 13, 50]);
    colorScores(sum, 3, 3 + d.kpis.length);
    sum.eachRow((row, n) => { if (n > 1) row.getCell(4 + d.kpis.length).alignment = { vertical: 'middle', horizontal: 'left', wrapText: true }; });

    const det = wb.addWorksheet('Per bulan');
    det.addRow(['Bulan', 'Leader', ...d.kpis.map((k) => k.name), 'Nilai akhir', 'Catatan']);
    d.rows.forEach((r) => det.addRow([monthLabel(r.month.slice(0, 7)), d.names[r.leader_id] || '-',
      ...d.kpis.map((k) => r.scores[k.key] || null), Number(r.final), r.note || '']));
    sheetStyle(det, [16, 22, ...d.kpis.map(() => 16), 13, 44]);
    colorScores(det, 3, 3 + d.kpis.length);
    det.eachRow((row, n) => { if (n > 1) row.getCell(4 + d.kpis.length).alignment = { vertical: 'middle', horizontal: 'left', wrapText: true }; });
    await save(wb, `Penilaian-Leader_${p.file}.xlsx`);
  }

  async function xlsxTeam(d, p) {
    const wb = new ExcelJS.Workbook();
    const sum = wb.addWorksheet('Ringkasan');
    sum.addRow(['Leader', 'Nama', ...d.kpis.map((k) => k.name), 'Nilai akhir', 'Catatan']);
    d.items.forEach((t) => t.members.forEach((m) => sum.addRow([t.name, m.name, ...d.kpis.map((k) => r2(m.scores[k.key])), r2(m.final), noteOf(m.rows)])));
    sheetStyle(sum, [20, 22, ...d.kpis.map(() => 14), 13, 50]);
    colorScores(sum, 3, 3 + d.kpis.length);
    sum.eachRow((row, n) => { if (n > 1) row.getCell(4 + d.kpis.length).alignment = { vertical: 'middle', horizontal: 'left', wrapText: true }; });

    const det = wb.addWorksheet('Per bulan');
    det.addRow(['Bulan', 'Leader', 'Nama', ...d.kpis.map((k) => k.name), 'Nilai akhir', 'Catatan']);
    d.rows.forEach((r) => det.addRow([monthLabel(r.month.slice(0, 7)), d.leaders[r.leader_id] || '-', d.names[r.person_id] || '-',
      ...d.kpis.map((k) => r.scores[k.key] || null), Number(r.final), r.note || '']));
    sheetStyle(det, [16, 20, 22, ...d.kpis.map(() => 14), 13, 44]);
    colorScores(det, 4, 4 + d.kpis.length);
    await save(wb, `Penilaian-Tim_${p.file}.xlsx`);
  }

  /* ---------- Tombol ---------- */
  async function run(kind, fmt, btn) {
    const p = period();
    if (!p) return;
    btn.disabled = true;
    try {
      const d = await (kind === 'leader' ? leaderData(p) : teamData(p));
      if (!d) return showToast('Belum ada penilaian pada periode ini');
      if (kind === 'leader') await (fmt === 'pdf' ? pdfLeader(d, p) : xlsxLeader(d, p));
      else await (fmt === 'pdf' ? pdfTeam(d, p) : xlsxTeam(d, p));
    } catch (e) {
      console.error(e);
      showToast('Gagal export: ' + e.message);
    } finally {
      btn.disabled = false;
    }
  }

  document.querySelectorAll('[data-xl]').forEach((b) => b.addEventListener('click', () => run('leader', b.dataset.xl, b)));
  document.querySelectorAll('[data-xt]').forEach((b) => b.addEventListener('click', () => run('team', b.dataset.xt, b)));
})();
