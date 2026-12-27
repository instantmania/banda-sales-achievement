const TYPES = [
  ['pas_photo', 'Pas Photo', '#0e3b3b'],
  ['job_application', 'Job Application', '#c4755a'],
  ['pas_photo_profile', 'Pas Photo Profile', '#e3b25c'],
];
const SECTIONS = {
  input: ['Input Order', 'Catat order yang kamu kerjakan hari ini. Hari ada input dihitung sebagai hari masuk kerja.'],
  hasil: ['Hasil Order', 'Hasil pengerjaan order tim Minilab. Hari kerja dihitung dari hari ada input.'],
};
let people = [];
let login = false;
let type = TYPES[0][0];
let charts = [];
const PALETTE = ['#0e3b3b', '#c4755a', '#e3b25c', '#5f9e87', '#7a6a9e', '#4f86a8', '#a8574f', '#8a9a5b'];

async function init() {
  renderNav('minilab');
  $('o-date').value = todayISO();
  $('o-month').value = currentYM();
  $('o-type').innerHTML = TYPES.map(([key, label]) =>
    `<button type="button" data-type="${key}" class="${key === type ? 'active' : ''}">${label}</button>`).join('');
  $('o-type').addEventListener('click', (e) => {
    const b = e.target.closest('[data-type]');
    if (!b) return;
    type = b.dataset.type;
    $('o-type').querySelectorAll('button').forEach((x) => x.classList.toggle('active', x === b));
  });

  try {
    const [positions, plist] = await Promise.all([getPositions(), getPeople()]);
    const minilab = positions.find((p) => p.name.trim().toLowerCase() === 'minilab');
    people = plist;
    const staff = minilab ? plist.filter((p) => p.position_id === minilab.id && isActiveOn(p, todayISO())) : [];
    $('o-person').innerHTML = staff.length
      ? '<option value="">Pilih nama…</option>' + staff.map((p) => `<option value="${p.id}">${escapeHtml(p.name)}</option>`).join('')
      : '<option value="">Belum ada orang berposisi Minilab</option>';
  } catch (e) {
    console.error(e);
    return showToast('Gagal memuat data');
  }

  $('o-form').addEventListener('submit', submit);
  $('o-month').addEventListener('change', loadReport);
  $('o-list').addEventListener('click', removeRow);
  $('o-date').addEventListener('change', loadInputList);
  login = !!(await getRole());
  window.addEventListener('hashchange', showSection);
  showSection();
}

// Bagian halaman dipilih dari sidebar (minilab.html#input, #hasil)
function showSection() {
  const name = location.hash === '#hasil' ? 'hasil' : 'input';
  $('sec-input').classList.toggle('hidden', name !== 'input');
  $('sec-hasil').classList.toggle('hidden', name !== 'hasil');
  $('page-title').textContent = SECTIONS[name][0];
  $('page-sub').textContent = SECTIONS[name][1];
  const key = name === 'hasil' ? 'hasil' : 'order';
  document.querySelectorAll('.sb-link').forEach((l) =>
    l.classList.toggle('active', l.getAttribute('href') === 'minilab.html#' + name));
  document.body.classList.remove('sb-open');
  if (name === 'input') loadInputList();
  if (name === 'hasil') loadReport();
}

async function submit(e) {
  e.preventDefault();
  const person = Number($('o-person').value);
  const qty = Math.floor(Number($('o-qty').value));
  if (!person) return showToast('Pilih nama dulu');
  if (!qty || qty < 1) return showToast('Isi jumlah order');
  $('o-submit').disabled = true;
  const { error } = await db.from('minilab_orders').insert({
    person_id: person, work_date: $('o-date').value, order_type: type, qty,
  });
  $('o-submit').disabled = false;
  if (error) {
    console.error(error);
    return showToast('Gagal menyimpan. Coba lagi.');
  }
  const label = TYPES.find((t) => t[0] === type)[1];
  showToast(`Tersimpan: ${label} x ${qty}`);
  $('o-qty').value = '';
  loadInputList();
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
  } catch (e) {
    console.error(e);
    showToast('Gagal memuat laporan');
  }
}

const nameOf = (id) => (people.find((p) => p.id === id) || {}).name || '-';
// Ava + nama (foto dari img/avatars/<nama>.jpg, kalau tidak ada tampil huruf pertama)
const who = (id) => `<div class="who">${avatarHTML(nameOf(id), 'sm')}<span>${escapeHtml(nameOf(id))}</span></div>`;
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
          <tr><td>${who(p.id)}</td><td class="num">${p.days.size}</td>${cells(p.types)}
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

  // Donat: komposisi pengerjaan per orang, lengkap dengan persentase
  const totalAll = list.reduce((a, p) => a + p.total, 0);
  drawChart('ch-donut', {
    type: 'doughnut',
    data: {
      labels: list.map((p) => `${nameOf(p.id)}: ${formatNumber(p.total)} (${fmtPct(pct(p.total, totalAll))})`),
      datasets: [{ data: list.map((p) => p.total), backgroundColor: list.map((_, i) => PALETTE[i % PALETTE.length]), borderWidth: 2 }],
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

// Riwayat input pada tanggal yang dipilih (gaya sama dengan halaman Input sales)
async function loadInputList() {
  const date = $('o-date').value;
  if (!date) return;
  $('o-list-title').textContent = 'Input ' + dateLabel(date);
  const { data, error } = await db.from('minilab_orders').select('*').eq('work_date', date).order('id', { ascending: false });
  if (error) {
    console.error(error);
    $('o-list').innerHTML = '<div class="empty">Gagal memuat data.</div>';
    return;
  }
  if (!data.length) {
    $('o-list').innerHTML = '<div class="empty">Belum ada input di tanggal ini.</div>';
    return;
  }
  const total = data.reduce((a, r) => a + Number(r.qty), 0);
  $('o-list').innerHTML = `
    <table>
      <thead><tr><th>Nama</th><th>Jenis</th><th class="num">Jumlah</th>${login ? '<th></th>' : ''}</tr></thead>
      <tbody>
        ${data.map((r) => `
          <tr>
            <td>${who(r.person_id)}</td>
            <td><span class="badge">${escapeHtml((TYPES.find((t) => t[0] === r.order_type) || [])[1] || r.order_type)}</span></td>
            <td class="num">${formatNumber(r.qty)} pcs</td>
            ${login ? `<td><button type="button" class="btn ghost small" data-del="${r.id}">Hapus</button></td>` : ''}
          </tr>`).join('')}
        <tr>
          <td colspan="2"><strong>Total hari ini</strong></td>
          <td class="num"><strong>${formatNumber(total)} pcs</strong></td>
          ${login ? '<td></td>' : ''}
        </tr>
      </tbody>
    </table>`;
}

async function removeRow(e) {
  const id = e.target.dataset.del;
  if (!id || !confirm('Hapus input ini? Dipakai hanya untuk memperbaiki salah input.')) return;
  const { error } = await db.from('minilab_orders').delete().eq('id', id);
  if (error) return showToast(error.message);
  loadInputList();
}


init();
