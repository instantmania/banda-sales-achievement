let people = [];
let positions = [];
let promos = [];
let sales = [];
let psales = [];
let targets = {}; // { "2026-12": 12000000 }
let showTarget = false; // nominal target hanya untuk yang login

async function init() {
  renderNav('history');
  $('h-month').value = currentYM();

  try {
    positions = await getPositions();
    people = await getPeople();
    promos = await getPromos();
  } catch (e) {
    console.error(e);
    showToast('Gagal memuat data');
    return;
  }

  if (!people.length) {
    $('h-hero').innerHTML = '<div class="empty">Belum ada orang terdaftar.</div>';
    return;
  }

  $('h-person').innerHTML = positions.map((pos) => {
    const group = people.filter((p) => p.position_id === pos.id);
    if (!group.length) return '';
    return `<optgroup label="${escapeHtml(pos.name)}">`
      + group.map((p) => `<option value="${p.id}">${escapeHtml(p.name)}</option>`).join('')
      + '</optgroup>';
  }).join('');

  // Bisa dibuka langsung untuk satu orang: history.html?person=ID
  const wanted = new URLSearchParams(location.search).get('person');
  if (wanted && people.some((p) => String(p.id) === wanted)) $('h-person').value = wanted;

  showTarget = !!(await getRole());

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

async function loadPerson() {
  const pid = Number($('h-person').value);
  if (!pid) return;
  try {
    const [rows, prows, tg] = await Promise.all([
      fetchAll(() => db.from('sales_entries').select('*').eq('person_id', pid).order('sale_date').order('id')),
      fetchAll(() => db.from('promo_sales').select('*').eq('person_id', pid).order('sale_date').order('id')),
      db.from('person_targets').select('month,target').eq('person_id', pid),
    ]);
    if (tg.error) throw tg.error;
    sales = rows;
    psales = prows;
    targets = {};
    tg.data.forEach((t) => { targets[t.month.slice(0, 7)] = Number(t.target); });
    renderHero();
    renderMonths();
    renderMonth();
  } catch (e) {
    console.error(e);
    showToast('Gagal memuat history');
  }
}

function renderHero() {
  const p = people.find((x) => x.id === Number($('h-person').value));
  if (!p) return;
  const pos = positions.find((x) => x.id === p.position_id);
  const aktif = isActiveOn(p, todayISO());
  $('h-hero').innerHTML = `
    <div class="hero">
      ${avatarHTML(p.name, 'lg')}
      <div>
        <h2>${escapeHtml(p.name)}</h2>
        <div class="meta">
          <span class="badge">${escapeHtml(pos ? pos.name : '-')}</span>
          <span class="muted" style="font-size: 13px">Bergabung ${fmtDate(p.join_date)}</span>
          ${aktif ? '' : '<span class="badge off">Tidak aktif</span>'}
        </div>
      </div>
    </div>`;
}

function aggregate(ym) {
  let total = 0, qty = 0;
  sales.forEach((e) => { if (e.sale_date.startsWith(ym)) total += Number(e.amount); });
  psales.forEach((e) => { if (e.sale_date.startsWith(ym)) qty += Number(e.qty); });
  return { total, qty };
}

function renderMonths() {
  const set = new Set([...sales, ...psales].map((e) => e.sale_date.slice(0, 7)));
  Object.keys(targets).forEach((k) => set.add(k));
  const months = [...set].sort().reverse();

  if (!months.length) {
    $('h-months').innerHTML = '<div class="empty">Belum ada data.</div>';
    return;
  }

  $('h-months').innerHTML = `
    <table>
      <thead>
        <tr><th>Bulan</th><th class="num">Total sales</th>${showTarget ? '<th class="num">Target</th>' : ''}<th>Realisasi</th><th class="num">Qty promo</th></tr>
      </thead>
      <tbody>
        ${months.map((ym) => {
          const a = aggregate(ym);
          const t = targets[ym] || 0;
          const p = pct(a.total, t);
          return `
            <tr class="clickable" data-ym="${ym}">
              <td>${monthLabel(ym)}</td>
              <td class="num">${rupiah(a.total)}</td>
              ${showTarget ? `<td class="num">${t ? rupiah(t) : '-'}</td>` : ''}
              <td class="cell-bar"><div class="pct-text">${t ? fmtPct(p) : '-'}</div>${barHTML(p)}</td>
              <td class="num">${a.qty ? formatNumber(a.qty) + ' pcs' : '-'}</td>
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
      <div class="stat-sub">${showTarget ? (t ? 'Target ' + rupiah(t) : 'Target belum ditetapkan') : 'Total penjualan bulan ini'}</div>
    </div>
    <div class="card">
      <div class="label">Realisasi target</div>
      <div class="stat">${t ? fmtPct(p) : '-'}</div>
      <div class="progress"><span style="width:${Math.min(p, 100)}%"></span></div>
    </div>
    <div class="card">
      <div class="label">Quantity promo</div>
      <div class="stat">${formatNumber(a.qty)} <span class="muted" style="font-size: 14px; font-weight: 500">pcs</span></div>
      <div class="stat-sub">Total pada bulan ini</div>
    </div>`;

  /* Data per hari */
  const byDay = {};
  sales.forEach((e) => {
    if (!e.sale_date.startsWith(ym)) return;
    const d = Number(e.sale_date.slice(8, 10));
    byDay[d] ||= { total: 0, promo: [] };
    byDay[d].total += Number(e.amount);
  });
  const promoName = Object.fromEntries(promos.map((x) => [x.id, x.product_name]));
  psales.forEach((e) => {
    if (!e.sale_date.startsWith(ym)) return;
    const d = Number(e.sale_date.slice(8, 10));
    byDay[d] ||= { total: 0, promo: [] };
    byDay[d].promo.push(`${promoName[e.promo_id] || '-'} x ${e.qty}`);
  });

  $('h-daily-title').textContent = 'Detail harian · ' + monthLabel(ym);
  const lastDay = ym > currentYM() ? 0 : (ym === currentYM() ? new Date().getDate() : nDays);
  const dailyTarget = t / nDays;
  const [y, m] = ym.split('-').map(Number);

  const rows = [];
  for (let d = lastDay; d >= 1; d--) {
    const v = byDay[d] || { total: 0, promo: [] };
    const dp = pct(v.total, dailyTarget);
    const label = new Date(y, m - 1, d).toLocaleDateString('id-ID', { weekday: 'short', day: 'numeric', month: 'short' });
    rows.push(`
      <tr class="${v.total || v.promo.length ? '' : 'muted-row'}">
        <td>${label}</td>
        <td class="num">${rupiah(v.total)}</td>
        <td class="cell-bar"><div class="pct-text">${t ? fmtPct(dp) : '-'}</div>${barHTML(dp)}</td>
        <td>${v.promo.length ? escapeHtml(v.promo.join(', ')) : '-'}</td>
      </tr>`);
  }

  $('h-daily').innerHTML = rows.length
    ? `<table>
        <thead><tr><th>Tanggal</th><th class="num">Sales</th><th>% target harian</th><th>Promo</th></tr></thead>
        <tbody>${rows.join('')}</tbody>
      </table>`
    : '<div class="empty">Belum ada hari yang berjalan di bulan ini.</div>';

  /* Rekap promo bulan ini per produk */
  $('h-promo-title').textContent = 'Penjualan promo · ' + monthLabel(ym);
  const byProduct = {};
  psales.forEach((e) => {
    if (!e.sale_date.startsWith(ym)) return;
    const k = e.promo_id;
    byProduct[k] ||= { qty: 0, days: new Set() };
    byProduct[k].qty += Number(e.qty);
    byProduct[k].days.add(e.sale_date);
  });
  const keys = Object.keys(byProduct);
  $('h-promo').innerHTML = keys.length
    ? `<table>
        <thead><tr><th>Produk promo</th><th class="num">Quantity</th><th class="num">Jumlah hari</th></tr></thead>
        <tbody>
          ${keys.map((k) => `
            <tr>
              <td>${escapeHtml(promoName[k] || '-')}</td>
              <td class="num">${formatNumber(byProduct[k].qty)} pcs</td>
              <td class="num">${byProduct[k].days.size}</td>
            </tr>`).join('')}
        </tbody>
      </table>`
    : '<div class="empty">Belum ada penjualan promo di bulan ini.</div>';
}

init();
