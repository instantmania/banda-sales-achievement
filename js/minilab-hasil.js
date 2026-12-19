const TYPES = [
  ['pas_photo', 'Pas Photo', '#0e3b3b'],
  ['job_application', 'Job Application', '#c4755a'],
  ['pas_photo_profile', 'Pas Photo Profile', '#e3b25c'],
];
let people = [];
let charts = [];

async function init() {
  renderNav('hasil');
  $('o-month').value = currentYM();
  if (!(await getRole())) return;
  $('o-guest').classList.add('hidden');
  $('o-report').classList.remove('hidden');
  try {
    people = await getPeople();
  } catch (e) {
    console.error(e);
    return showToast('Gagal memuat data');
  }
  $('o-month').addEventListener('change', loadReport);
  $('o-list').addEventListener('click', removeRow);
  loadReport();
}

async function loadReport() {
  const ym = $('o-month').value;
  if (!ym) return;
  try {
    const rows = await fetchAll(() => db.from('minilab_orders').select('*')
      .gte('work_date', monthStart(ym)).lte('work_date', monthEnd(ym)).order('work_date').order('id'));
    const stats = calc(rows);
    renderCards(stats);
    renderAvg(stats);
    renderCharts(rows, stats, ym);
    renderList(rows);
  } catch (e) {
    console.error(e);
    showToast('Gagal memuat laporan');
  }
}

const nameOf = (id) => (people.find((p) => p.id === id) || {}).name || '-';
const avgText = (n) => (Math.round(n * 10) / 10).toLocaleString('id-ID');

// Hari kerja = hari ada input. Satu orang di satu hari dihitung satu.
function calc(rows) {
  const per = {};
  const all = { total: 0, personDays: 0, types: {}, dates: new Set() };
  rows.forEach((r) => {
    const q = Number(r.qty);
    const p = (per[r.person_id] ||= { id: r.person_id, days: new Set(), total: 0, types: {} });
    p.days.add(r.work_date);
    p.total += q;
    p.types[r.order_type] = (p.types[r.order_type] || 0) + q;
    all.total += q;
    all.types[r.order_type] = (all.types[r.order_type] || 0) + q;
    all.dates.add(r.work_date);
  });
  const list = Object.values(per).sort((a, b) => b.total - a.total);
  all.personDays = list.reduce((a, p) => a + p.days.size, 0);
  return { list, all };
}

function renderCards({ all }) {
  $('o-cards').innerHTML = `
    <div class="card accent"><div class="label">Total order bulan ini</div><div class="stat">${formatNumber(all.total)}</div></div>
    <div class="card"><div class="label">Total hari kerja</div><div class="stat">${formatNumber(all.personDays)}</div>
      <div class="stat-sub">hari ada input, semua orang</div></div>
    <div class="card"><div class="label">Rata-rata per hari kerja</div>
      <div class="stat">${all.personDays ? avgText(all.total / all.personDays) : '-'}</div>
      <div class="stat-sub">order per orang per hari</div></div>`;
}

function renderAvg({ list, all }) {
  if (!list.length) {
    $('o-avg').innerHTML = '<div class="empty">Belum ada input di bulan ini.</div>';
    return;
  }
  const head = TYPES.map((t) => `<th class="num">${t[1]}</th>`).join('');
  const cells = (types, div) => TYPES.map(([k]) => `<td class="num">${div ? avgText((types[k] || 0) / div) : formatNumber(types[k] || 0)}</td>`).join('');
  $('o-avg').innerHTML = `
    <table>
      <thead><tr><th>Nama</th><th class="num">Hari kerja</th>${head}<th class="num">Total</th><th class="num">Rata-rata / hari</th></tr></thead>
      <tbody>
        ${list.map((p) => `
          <tr><td>${escapeHtml(nameOf(p.id))}</td><td class="num">${p.days.size}</td>${cells(p.types)}
          <td class="num">${formatNumber(p.total)}</td><td class="num">${avgText(p.total / p.days.size)}</td></tr>`).join('')}
        <tr><td><strong>Seluruh tim</strong></td><td class="num"><strong>${all.personDays}</strong></td>${cells(all.types)}
          <td class="num"><strong>${formatNumber(all.total)}</strong></td><td class="num"><strong>${avgText(all.total / all.personDays)}</strong></td></tr>
        <tr><td colspan="2"><strong>Rata-rata per hari kerja</strong></td>${cells(all.types, all.personDays)}
          <td class="num"></td><td class="num"><strong>${avgText(all.total / all.personDays)}</strong></td></tr>
      </tbody>
    </table>`;
}

function drawChart(id, config) {
  charts.push(new Chart($(id), config));
}

function renderCharts(rows, { list }, ym) {
  charts.forEach((c) => c.destroy());
  charts = [];
  const sum = (fn) => rows.reduce((a, r) => a + (fn(r) ? Number(r.qty) : 0), 0);
  const base = { responsive: true, maintainAspectRatio: false };

  drawChart('ch-donut', {
    type: 'doughnut',
    data: {
      labels: TYPES.map(([k, l]) => `${l}: ${formatNumber(sum((r) => r.order_type === k))}`),
      datasets: [{ data: TYPES.map(([k]) => sum((r) => r.order_type === k)), backgroundColor: TYPES.map((t) => t[2]), borderWidth: 2 }],
    },
    options: { ...base, cutout: '62%', plugins: { legend: { position: 'bottom' } } },
  });

  const n = daysInMonth(ym);
  drawChart('ch-day', {
    type: 'bar',
    data: {
      labels: Array.from({ length: n }, (_, i) => i + 1),
      datasets: TYPES.map(([k, l, color]) => ({
        label: l, backgroundColor: color,
        data: Array.from({ length: n }, (_, i) => sum((r) => r.order_type === k && r.work_date === `${ym}-${pad(i + 1)}`)),
      })),
    },
    options: { ...base, scales: { x: { stacked: true }, y: { stacked: true, beginAtZero: true, ticks: { precision: 0 } } }, plugins: { legend: { position: 'bottom' } } },
  });

  drawChart('ch-person', {
    type: 'bar',
    data: {
      labels: list.map((p) => nameOf(p.id)),
      datasets: TYPES.map(([k, l, color]) => ({ label: l, backgroundColor: color, data: list.map((p) => p.types[k] || 0) })),
    },
    options: { ...base, indexAxis: 'y', scales: { x: { stacked: true, beginAtZero: true, ticks: { precision: 0 } }, y: { stacked: true } }, plugins: { legend: { position: 'bottom' } } },
  });
}

function renderList(rows) {
  const list = [...rows].reverse().slice(0, 50);
  $('o-list').innerHTML = list.length ? `
    <table>
      <thead><tr><th>Tanggal</th><th>Nama</th><th>Jenis order</th><th class="num">Jumlah</th><th></th></tr></thead>
      <tbody>${list.map((r) => `
        <tr><td>${fmtDate(r.work_date)}</td><td>${escapeHtml(nameOf(r.person_id))}</td>
        <td>${escapeHtml((TYPES.find((t) => t[0] === r.order_type) || [])[1] || r.order_type)}</td>
        <td class="num">${formatNumber(r.qty)}</td>
        <td><button type="button" class="btn ghost small" data-del="${r.id}">Hapus</button></td></tr>`).join('')}
      </tbody>
    </table>${rows.length > 50 ? '<p class="note">Menampilkan 50 input terbaru.</p>' : ''}`
    : '<div class="empty">Belum ada input di bulan ini.</div>';
}

async function removeRow(e) {
  const id = e.target.dataset.del;
  if (!id || !confirm('Hapus input ini? Dipakai hanya untuk memperbaiki salah input.')) return;
  const { error } = await db.from('minilab_orders').delete().eq('id', id);
  if (error) return showToast(error.message);
  loadReport();
}

init();
