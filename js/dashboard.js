function init() {
  renderNav('dashboard');
  $('d-date').value = todayISO();
  $('d-date').addEventListener('change', load);
  $('d-today').addEventListener('click', () => {
    $('d-date').value = todayISO();
    load();
  });
  load();
}

async function load() {
  const date = $('d-date').value;
  if (!date) return;
  const ym = date.slice(0, 7);
  const ms = monthStart(ym);
  const me = monthEnd(ym);

  try {
    const showTarget = !!(await getRole()); // nominal target hanya untuk yang login
    const [positions, people, entries, promoSales, promos, tg] = await Promise.all([
      getPositions(),
      getPeople(),
      getSalesRange(ms, me),
      getPromoSalesRange(ms, me),
      getPromos(),
      db.from('person_targets').select('*').eq('month', ms),
    ]);
    if (tg.error) throw tg.error;

    // Promo yang berlaku pada tanggal terpilih + total quantity terjual (semua tanggal)
    const activePromos = promos.filter((p) => promoStatus(p, date) === 'aktif');
    const promoTotals = {};
    if (activePromos.length) {
      const rows = await fetchAll(() =>
        db.from('promo_sales').select('promo_id,qty')
          .in('promo_id', activePromos.map((p) => p.id)).order('id'));
      rows.forEach((r) => { promoTotals[r.promo_id] = (promoTotals[r.promo_id] || 0) + Number(r.qty); });
    }

    render({ date, ym, positions, people, entries, promoSales, activePromos, promoTotals, targets: tg.data, showTarget });
  } catch (e) {
    console.error(e);
    showToast('Gagal memuat dashboard');
  }
}

function render({ date, ym, positions, people, entries, promoSales, activePromos, promoTotals, targets, showTarget }) {
  const nDays = daysInMonth(ym);
  const peopleMap = Object.fromEntries(people.map((p) => [p.id, p]));

  // Statistik per orang
  const stats = {};
  const ensure = (id) => (stats[id] ||= { id, month: 0, day: 0, dayPromo: 0, target: 0 });
  targets.forEach((t) => { ensure(t.person_id).target = Number(t.target); });

  let dayTotal = 0, monthTotal = 0, dayInputs = 0;
  entries.forEach((e) => {
    const a = Number(e.amount);
    const s = ensure(e.person_id);
    s.month += a;
    monthTotal += a;
    if (e.sale_date === date) { s.day += a; dayTotal += a; dayInputs++; }
  });
  promoSales.forEach((r) => {
    if (r.sale_date === date) ensure(r.person_id).dayPromo += Number(r.qty);
  });

  const list = Object.values(stats)
    .map((s) => ({ ...s, person: peopleMap[s.id] }))
    .filter((s) => s.person)
    .sort((a, b) => b.month - a.month || a.person.name.localeCompare(b.person.name));

  const monthTarget = list.reduce((a, s) => a + s.target, 0);

  $('d-sub').textContent = dateLabel(date);

  /* Ringkasan */
  const monthPct = pct(monthTotal, monthTarget);
  const showElapsed = ym === currentYM();
  const elapsed = new Date().getDate();
  $('summary').innerHTML = `
    <div class="card accent">
      <div class="label">Sales hari ini · ${dateLabel(date)}</div>
      <div class="stat">${rupiah(dayTotal)}</div>
      <div class="stat-sub">${dayInputs} input penjualan</div>
    </div>
    <div class="card">
      <div class="label">Sales ${monthLabel(ym)}</div>
      <div class="stat">${rupiah(monthTotal)}</div>
      <div class="progress"><span style="width:${Math.min(monthPct, 100)}%"></span></div>
      <div class="stat-sub">
        ${monthTarget ? fmtPct(monthPct) + ' dari target' : 'Target belum ditetapkan'}
        ${showElapsed ? ' · hari ke-' + elapsed + ' dari ' + nDays : ''}
      </div>
    </div>`;

  /* Promo aktif (satu card berisi semua produk) */
  $('promo-section').classList.toggle('hidden', !activePromos.length);
  $('promos').innerHTML = activePromos.length ? `
    <table>
      <thead>
        <tr><th>Produk promo</th><th>Berlaku s/d</th><th class="num">Terjual</th><th class="num">Target</th><th>Realisasi</th></tr>
      </thead>
      <tbody>
        ${activePromos.map((p) => {
          const sold = promoTotals[p.id] || 0;
          const left = diffDays(date, p.end_date);
          const pp = pct(sold, p.target_qty || 0);
          return `
            <tr>
              <td>${escapeHtml(p.product_name)}</td>
              <td>${fmtDate(p.end_date)} <span class="muted">(sisa ${left} hari)</span></td>
              <td class="num">${formatNumber(sold)} pcs</td>
              <td class="num">${p.target_qty ? formatNumber(p.target_qty) + ' pcs' : '-'}</td>
              <td class="cell-bar">${p.target_qty
                ? `<div class="pct-text">${fmtPct(pp)}</div>${barHTML(pp)}`
                : '<span class="muted">-</span>'}</td>
            </tr>`;
        }).join('')}
      </tbody>
    </table>` : '';

  /* Per posisi */
  const posCards = positions.map((pos) => {
    const group = list.filter((s) => s.person.position_id === pos.id);
    if (!group.length) return '';
    const sales = group.reduce((a, s) => a + s.month, 0);
    const target = group.reduce((a, s) => a + s.target, 0);
    const p = pct(sales, target);
    return `
      <div class="card">
        <div class="label">${escapeHtml(pos.name)} · ${group.length} orang</div>
        <div class="stat">${rupiah(sales)}</div>
        <div class="progress"><span style="width:${Math.min(p, 100)}%"></span></div>
        <div class="stat-sub">${target ? fmtPct(p) + ' dari target posisi' : 'Target belum ditetapkan'}</div>
      </div>`;
  }).join('');
  $('positions').innerHTML = posCards || '<div class="card empty">Belum ada data.</div>';

  /* Ranking */
  if (!list.length) {
    $('ranking').innerHTML = '<div class="empty">Belum ada data di bulan ini.</div>';
  } else {
    $('ranking').innerHTML = `
      <table>
        <thead>
          <tr><th>#</th><th>Nama</th><th class="num">Sales bulan ini</th>${showTarget ? '<th class="num">Target</th>' : ''}<th>Realisasi</th></tr>
        </thead>
        <tbody>
          ${list.map((s, i) => {
            const pos = positions.find((x) => x.id === s.person.position_id);
            const p = pct(s.month, s.target);
            return `
              <tr>
                <td><span class="rank ${i < 3 ? 'top' : ''}">${i + 1}</span></td>
                <td>
                  <div class="who">
                    ${avatarHTML(s.person.name, 'sm')}
                    <a href="history.html?person=${s.person.id}">${escapeHtml(s.person.name)}</a>
                    <span class="badge">${escapeHtml(pos ? pos.name : '-')}</span>
                  </div>
                </td>
                <td class="num">${rupiah(s.month)}</td>
                ${showTarget ? `<td class="num">${s.target ? rupiah(s.target) : '-'}</td>` : ''}
                <td class="cell-bar"><div class="pct-text">${s.target ? fmtPct(p) : '-'}</div>${barHTML(p)}</td>
              </tr>`;
          }).join('')}
        </tbody>
      </table>`;
  }

  /* Harian per orang */
  $('daily-title').textContent = 'Sales harian per orang · ' + dateLabel(date);
  const daily = [...list].sort((a, b) => b.day - a.day || a.person.name.localeCompare(b.person.name));
  if (!daily.length) {
    $('daily').innerHTML = '<div class="empty">Belum ada data.</div>';
  } else {
    $('daily').innerHTML = `
      <table>
        <thead>
          <tr>
            <th>Nama</th><th class="num">Sales hari ini</th>${showTarget ? '<th class="num">Target harian</th>' : ''}
            <th>% target harian</th><th class="num">Qty promo</th>
          </tr>
        </thead>
        <tbody>
          ${daily.map((s) => {
            const dt = s.target / nDays;
            const p = pct(s.day, dt);
            return `
              <tr>
                <td><div class="who">${avatarHTML(s.person.name, 'sm')}<span>${escapeHtml(s.person.name)}</span></div></td>
                <td class="num">${rupiah(s.day)}</td>
                ${showTarget ? `<td class="num">${dt ? rupiah(dt) : '-'}</td>` : ''}
                <td class="cell-bar"><div class="pct-text">${dt ? fmtPct(p) : '-'}</div>${barHTML(p)}</td>
                <td class="num">${s.dayPromo ? formatNumber(s.dayPromo) + ' pcs' : '-'}</td>
              </tr>`;
          }).join('')}
        </tbody>
      </table>`;
  }
}

init();
