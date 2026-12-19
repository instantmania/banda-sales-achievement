/* Export penilaian Leader (tab Export di admin.html) */
(() => {
  $('xl-from').value = $('xl-to').value = currentYM();

  async function run(fmt) {
    const from = $('xl-from').value;
    const to = $('xl-to').value;
    if (!from || !to || to < from) return showToast('Periksa periode bulan');
    try {
      const [l, k, s] = await Promise.all([
        db.rpc('list_leaders'),
        db.from('kpi_items').select('*').order('sort'),
        db.from('leader_scores').select('*').gte('month', monthStart(from)).lte('month', monthStart(to)).order('month'),
      ]);
      const error = l.error || k.error || s.error;
      if (error) throw error;
      if (!s.data.length) return showToast('Belum ada penilaian pada periode ini');

      const names = Object.fromEntries(l.data.map((x) => [x.id, x.name]));
      const head = ['Bulan', 'Leader', ...k.data.map((i) => `${i.name} (${Number(i.weight)}%)`), 'Nilai akhir', 'Catatan'];
      const rows = s.data.map((r) => [
        monthLabel(r.month.slice(0, 7)), names[r.leader_id] || '-',
        ...k.data.map((i) => r.scores[i.id] || '-'), Number(r.final), r.note || '',
      ]);
      const file = `Penilaian-Leader_${from}_${to}`;

      if (fmt === 'xlsx') {
        const wb = XLSX.utils.book_new();
        const ws = XLSX.utils.aoa_to_sheet([head, ...rows]);
        ws['!cols'] = head.map((h, i) => ({ wch: i === head.length - 1 ? 40 : Math.max(12, h.length) }));
        XLSX.utils.book_append_sheet(wb, ws, 'Penilaian');
        XLSX.writeFile(wb, file + '.xlsx');
      } else {
        const doc = new window.jspdf.jsPDF({ orientation: 'landscape' });
        doc.setFontSize(13);
        doc.text('BANDA SALES ACHIEVEMENT - Penilaian Leader', 14, 14);
        doc.autoTable({
          startY: 20, head: [head], body: rows,
          headStyles: { fillColor: [14, 59, 59] }, styles: { fontSize: 8 },
        });
        doc.save(file + '.pdf');
      }
    } catch (e) {
      console.error(e);
      showToast('Gagal export: ' + e.message);
    }
  }

  function download(fmt, title, file, head, rows) {
    if (fmt === 'xlsx') {
      const wb = XLSX.utils.book_new();
      const ws = XLSX.utils.aoa_to_sheet([head, ...rows]);
      ws['!cols'] = head.map((h) => ({ wch: Math.max(14, h.length) }));
      XLSX.utils.book_append_sheet(wb, ws, 'Penilaian');
      XLSX.writeFile(wb, file + '.xlsx');
    } else {
      const doc = new window.jspdf.jsPDF({ orientation: 'landscape' });
      doc.setFontSize(13);
      doc.text('BANDA SALES ACHIEVEMENT - ' + title, 14, 14);
      doc.autoTable({ startY: 20, head: [head], body: rows, headStyles: { fillColor: [14, 59, 59] }, styles: { fontSize: 8 } });
      doc.save(file + '.pdf');
    }
  }

  async function runTeam(fmt) {
    const from = $('xl-from').value;
    const to = $('xl-to').value;
    if (!from || !to || to < from) return showToast('Periksa periode bulan');
    try {
      const [l, s, people] = await Promise.all([
        db.rpc('list_leaders'),
        db.from('member_scores').select('*').gte('month', monthStart(from)).lte('month', monthStart(to)).order('month'),
        getPeople(),
      ]);
      if (l.error || s.error) throw l.error || s.error;
      if (!s.data.length) return showToast('Belum ada penilaian pada periode ini');
      const leaders = Object.fromEntries(l.data.map((x) => [x.id, x.name]));
      const names = Object.fromEntries(people.map((x) => [x.id, x.name]));
      download(fmt, 'Penilaian Tim', `Penilaian-Tim_${from}_${to}`,
        ['Bulan', 'Leader', 'Nama', 'Absensi', 'Attitude', 'Komunikasi', 'Teamwork', 'Nilai akhir', 'Catatan'],
        s.data.map((r) => [monthLabel(r.month.slice(0, 7)), leaders[r.leader_id] || '-', names[r.person_id] || '-',
          r.scores.absensi, r.scores.attitude, r.scores.komunikasi, r.scores.teamwork, Number(r.final), r.note || '']));
    } catch (e) {
      console.error(e);
      showToast('Gagal export: ' + e.message);
    }
  }

  document.querySelectorAll('[data-xt]').forEach((b) => b.addEventListener('click', () => runTeam(b.dataset.xt)));
  document.querySelectorAll('[data-xl]').forEach((b) => b.addEventListener('click', () => run(b.dataset.xl)));
})();
