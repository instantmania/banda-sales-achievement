let people = [];
let positions = [];
let entries = [];
let targets = {}; // { "2026-12": 12000000 }

async function init() {
  renderNav('history');
  $('h-month').value = currentYM();

  try {
    positions = await getPositions();
    people = await getPeople();
  } catch (e) {
    console.error(e);
    showToast('Gagal memuat data');
    return;
  }

  if (!people.length) {
    $('h-summary').innerHTML = '<div class="card empty" style="grid-column: 1 / -1">Belum ada orang terdaftar.</div>';
    return;
  }

  $('h-person').innerHTML = positions.map((pos) => {
    const group = people.filter((p) => p.position_id === pos.id);
    if (!group.length) return '';
    return `<optgroup label="${escapeHtml(pos.name)}">`
      + group.map((p) => `<option value="${p.id}">${escapeHtml(p.name)}</option>`).join('')
      + '</optgroup>';
  }).join('');

  $('h-person').addEventListener('change', loadPerson);
  $('h-month').addEventListener('change', renderMonth);
  $('h-months').addEventListener('click', (e) => {
    const row = e.target.closest('[data-ym]');
    if (!row) return;
    $('h-month').value = row.dataset.ym;
    renderMonth();
    $('h-daily-title').scrollIntoView({ behavior: 'smooth', block: 'start' });
  });

  loadPerson();
}

async function fetchPersonSales(pid) {
  const all = [];
  const size = 1000;
  for (let start = 0; ; start += size) {
    const { data, error } = await db.from('sales_entries').select('*')
      .eq('person_id', pid).order('sale_date').order('id')
      .range(start, start + size - 1);
    if (error) throw error;
    all.push(...data);
    if (data.length < size) break;
  }
  return all;
}

async function loadPerson() {
  const pid = Number($('h-person').value);
  if (!pid) return;
  try {
    const [rows, tg] = await Promise.all([
      fetchPersonSales(pid),
      db.from('person_targets').select('month,target').eq('person_id', pid),
    ]);
    if (tg.error) throw tg.error;
    entries = rows;
    targets = {};
    tg.data.forEach((t) => { targets[t.month.slice(0, 7)] = Number(t.target); });
    renderMonths();
    renderMonth();
  } catch (e) {
    console.error(e);
    showToast('Gagal memuat history');
  }
}

function aggregate(ym) {
  let reg = 0, promo = 0;
  entries.forEach((e) => {
    if (!e.sale_date.startsWith(ym)) return;
    if (e.is_promo) promo += Number(e.amount);
    else reg += Number(e.amount);
  });
  return { reg, promo, total: reg + promo };
}

function renderMonths() {
  const set = new Set(entries.map((e) => e.sale_date.slice(0, 7)));
  Object.keys(targets).forEach((k) => set.add(k));
  const months = [...set].sort().reverse();

  if (!months.length) {
    $('h-months').innerHTML = '<div class="empty">Belum ada data.</div>';
    return;
  }

  $('h-months').innerHTML = `
    <table>
      <thead>
        <tr><th>Bulan</th><th class="num">Reguler</th><th class="num">Promo</th><th class="num">Total</th><th class="num">Target</th><th>Capaian</th></tr>
      </thead>
      <tbody>
        ${months.map((ym) => {
          const a = aggregate(ym);
          const t = targets[ym] || 0;
          const p = pct(a.total, t);
          return `
            <tr class="clickable" data-ym="${ym}">
              <td>${monthLabel(ym)}</td>
              <td class="num">${rupiah(a.reg)}</td>
              <td class="num">${rupiah(a.promo)}</td>
              <td class="num">${rupiah(a.total)}</td>
              <td class="num">${t ? rupiah(t) : '-'}</td>
              <td class="cell-bar"><div class="pct-text">${t ? fmtPct(p) : '-'}</div>${barHTML(p)}</td>
            </tr>`;
        }).join('')}
      </tbody>
    </table>`;
}

function renderMonth() {
  const ym = $('h-month').value;
  if (!ym) return;
  const a = aggregate(ym);
  const t = targets[ym] || 0;
  const p = pct(a.total, t);
  const nDays = daysInMonth(ym);

  /* Ringkasan bulan terpilih */
  $('h-summary').innerHTML = `
    <div class="card accent">
      <div class="label">Total sales · ${monthLabel(ym)}</div>
      <div class="stat">${rupiah(a.total)}</div>
      <div class="stat-sub">${t ? 'Target ' + rupiah(t) : 'Target belum ditetapkan'}</div>
    </div>
    <div class="card">
      <div class="label">Capaian target</div>
      <div class="stat">${t ? fmtPct(p) : '-'}</div>
      <div class="progress"><span style="width:${Math.min(p, 100)}%"></span></div>
    </div>
    <div class="card">
      <div class="label">Reguler vs Promo</div>
      <div class="stat">${fmtPct(pct(a.reg, a.total))} / ${fmtPct(pct(a.promo, a.total))}</div>
      ${splitHTML(a.reg, a.promo)}
      <div class="stat-sub">${rupiah(a.reg)} reguler · ${rupiah(a.promo)} promo</div>
    </div>`;

  /* Detail harian */
  $('h-daily-title').textContent = 'Detail harian · ' + monthLabel(ym);
  const isCurrent = ym === currentYM();
  const lastDay = ym > currentYM() ? 0 : (isCurrent ? new Date().getDate() : nDays);

  const byDay = {};
  entries.forEach((e) => {
    if (!e.sale_date.startsWith(ym)) return;
    const d = Number(e.sale_date.slice(8, 10));
    byDay[d] ||= { reg: 0, promo: 0 };
    if (e.is_promo) byDay[d].promo += Number(e.amount);
    else byDay[d].reg += Number(e.amount);
  });

  const dailyTarget = t / nDays;
  const [y, m] = ym.split('-').map(Number);
  const rows = [];
  for (let d = lastDay; d >= 1; d--) {
    const v = byDay[d] || { reg: 0, promo: 0 };
    const total = v.reg + v.promo;
    const dp = pct(total, dailyTarget);
    const label = new Date(y, m - 1, d).toLocaleDateString('id-ID', { weekday: 'short', day: 'numeric', month: 'short' });
    rows.push(`
      <tr class="${total ? '' : 'muted-row'}">
        <td>${label}</td>
        <td class="num">${rupiah(v.reg)}</td>
        <td class="num">${rupiah(v.promo)}</td>
        <td class="num">${rupiah(total)}</td>
        <td class="cell-bar"><div class="pct-text">${t ? fmtPct(dp) : '-'}</div>${barHTML(dp)}</td>
        <td class="cell-bar">
          <div class="pct-text">${total ? fmtPct(pct(v.reg, total)) + ' / ' + fmtPct(pct(v.promo, total)) : '-'}</div>
          ${splitHTML(v.reg, v.promo)}
        </td>
      </tr>`);
  }

  $('h-daily').innerHTML = rows.length
    ? `<table>
        <thead>
          <tr><th>Tanggal</th><th class="num">Reguler</th><th class="num">Promo</th><th class="num">Total</th><th>% target harian</th><th>Reguler / Promo</th></tr>
        </thead>
        <tbody>${rows.join('')}</tbody>
      </table>`
    : '<div class="empty">Belum ada hari yang berjalan di bulan ini.</div>';
}

init();
