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

  // Hasil Performance Ranking per bulan (sama dengan halaman Performance Ranking)
  async function rankData(p) {
    const [people, positions, hist, conf] = await Promise.all([
      getPeople(), getPositions(),
      db.from('team_history').select('*'),
      db.from('rank_config').select('*').maybeSingle(),
    ]);
    if (hist.error) return [];
    const cfg = conf.data || { w_tim: 50, w_dosa: 20, w_vote: 30, dosa_scores: [4, 3, 2, 1] };
    const out = [];
    for (let ym = p.from; ym <= p.to; ym = addMonths(ym, 1)) {
      const ms = monthStart(ym);
      const me = monthEnd(ym);
      const [tim, dosa, info] = await Promise.all([
        db.rpc('rank_tim_scores', { p_month: ms }),
        db.from('dosa_entries').select('person_id').gte('entry_date', ms).lte('entry_date', me),
        db.rpc('rank_vote_info', { p_month: ms }),
      ]);
      if (tim.error || info.error || !tim.data || !tim.data.length || !info.data) continue;
      const ids = new Set(hist.data.filter((m) => m.start_date <= me && (!m.end_date || m.end_date >= me)).map((m) => m.person_id));
      const timMap = Object.fromEntries(tim.data.map((t) => [t.person_id, Number(t.final)]));
      const dosaCount = {};
      (dosa.error ? [] : dosa.data).forEach((d) => { dosaCount[d.person_id] = (dosaCount[d.person_id] || 0) + 1; });
      const net = Object.fromEntries((info.data.totals || []).map((t) => [t.person_id, Number(t.net)]));
      const voters = info.data.voters;
      const wt = Number(cfg.w_tim), wd = Number(cfg.w_dosa), wv = voters > 0 ? Number(cfg.w_vote) : 0;
      const ranked = people.filter((x) => ids.has(x.id) && timMap[x.id] != null).map((x) => {
        const count = dosaCount[x.id] || 0;
        const dosaScore = cfg.dosa_scores[Math.min(count, cfg.dosa_scores.length - 1)];
        const vote = voters > 0 ? Math.max(1, Math.min(4, 2.5 + 1.5 * ((net[x.id] || 0) / (3 * voters)))) : null;
        const total = (timMap[x.id] * wt + dosaScore * wd + (vote == null ? 0 : vote * wv)) / (wt + wd + wv);
        const pos = positions.find((q) => q.id === x.position_id);
        return { name: x.name, position: pos ? pos.name : '-', tim: timMap[x.id], count, vote, total };
      }).sort((a, b) => b.total - a.total || b.tim - a.tim || a.count - b.count || a.name.localeCompare(b.name));
      const top = ranked.slice(0, 3);
      const bottom = ranked.slice(top.length).slice(-3).reverse();
      out.push({ ym, label: monthLabel(ym), voters, leaders: info.data.leaders, cfg, ranked, top, bottom });
    }
    return out;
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

  // Halaman Performance Ranking: Top 3 di kiri, Bottom 3 di kanan, satu blok per bulan
  function pdfRanks(doc, ranks, p) {
    doc.addPage();
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(20);
    doc.setTextColor(...INK);
    doc.text('Performance Ranking', MX, 22);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(10);
    doc.setTextColor(...MUTE);
    doc.text(p.label, MX, 29);
    let y = 44;
    const colW = (PW - 2 * MX - 14) / 2;
    ranks.forEach((r) => {
      const need = 24 + Math.max(r.top.length, r.bottom.length) * 13;
      if (y > PH - 20 - need) {
        doc.addPage();
        y = 24;
      }
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(11);
      doc.setTextColor(...INK);
      doc.text(r.label, MX, y);
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8);
      doc.setTextColor(...MUTE);
      doc.text(`Voting: ${r.voters} dari ${r.leaders} Leader  |  Skor = Nilai Tim ${Number(r.cfg.w_tim)}% + Buku Dosa ${Number(r.cfg.w_dosa)}% + Voting ${Number(r.cfg.w_vote)}%`, PW - MX, y, { align: 'right' });
      doc.setDrawColor(...LINE);
      doc.line(MX, y + 3, PW - MX, y + 3);
      y += 11;
      [[r.top, 'TOP 3', RGB[4], MX], [r.bottom, 'BOTTOM 3', RGB[1], MX + colW + 14]].forEach(([list, title, color, x]) => {
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(7.5);
        doc.setTextColor(...MUTE);
        doc.text(title, x, y);
        list.forEach((it, i) => {
          const yy = y + 9 + i * 13;
          doc.setFillColor(...color);
          doc.circle(x + 3.5, yy - 1, 3.5, 'F');
          doc.setTextColor(255, 255, 255);
          doc.setFontSize(8);
          doc.text(String(i + 1), x + 3.5, yy + 0.2, { align: 'center' });
          doc.setTextColor(...INK);
          doc.setFont('helvetica', 'bold');
          doc.setFontSize(10.5);
          doc.text(it.name, x + 11, yy - 1.2);
          doc.setFont('helvetica', 'normal');
          doc.setFontSize(7.5);
          doc.setTextColor(...MUTE);
          doc.text(`${it.position}  |  Tim ${num(it.tim)}  |  Dosa ${it.count}  |  Voting ${num(it.vote)}`, x + 11, yy + 3);
          doc.setFont('helvetica', 'bold');
          doc.setFontSize(12);
          doc.setTextColor(...INK);
          doc.text(num(it.total), x + colW, yy + 0.8, { align: 'right' });
        });
        if (!list.length) {
          doc.setFont('helvetica', 'normal');
          doc.setFontSize(9);
          doc.setTextColor(...MUTE);
          doc.text('Belum cukup data.', x, y + 9);
        }
      });
      y += 9 + Math.max(r.top.length, r.bottom.length, 1) * 13 + 8;
    });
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
    if (d.ranks && d.ranks.length) pdfRanks(doc, d.ranks, p);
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

  const r2 = (v) => (v == null ? null : Number(v.toFixed(2)));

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
    if (d.ranks && d.ranks.length) {
      const top = wb.addWorksheet('Performance Ranking');
      top.addRow(['Bulan', 'Kategori', 'Peringkat', 'Nama', 'Posisi', 'Buku Dosa (jumlah)', 'Nilai Tim', 'Voting', 'Skor akhir']);
      d.ranks.forEach((r) => {
        r.top.forEach((it, i) => top.addRow([r.label, 'Top', i + 1, it.name, it.position, it.count, r2(it.tim), r2(it.vote), r2(it.total)]));
        r.bottom.forEach((it, i) => top.addRow([r.label, 'Bottom', i + 1, it.name, it.position, it.count, r2(it.tim), r2(it.vote), r2(it.total)]));
      });
      sheetStyle(top, [16, 11, 11, 22, 18, 17, 12, 12, 12]);
      colorScores(top, 7, 9);
      const all = wb.addWorksheet('Peringkat Lengkap');
      all.addRow(['Bulan', 'Peringkat', 'Nama', 'Posisi', 'Buku Dosa (jumlah)', 'Nilai Tim', 'Voting', 'Skor akhir']);
      d.ranks.forEach((r) => r.ranked.forEach((it, i) => all.addRow([r.label, i + 1, it.name, it.position, it.count, r2(it.tim), r2(it.vote), r2(it.total)])));
      sheetStyle(all, [16, 11, 22, 18, 17, 12, 12, 12]);
      colorScores(all, 6, 8);
    }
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
      if (kind === 'team') d.ranks = await rankData(p).catch(() => []);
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
