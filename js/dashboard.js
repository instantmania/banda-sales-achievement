function init() {
  renderNav('dashboard');
  $('d-date').value = toISODate(new Date());
  $('d-date').addEventListener('change', load);
  $('d-today').addEventListener('click', () => {
    $('d-date').value = toISODate(new Date());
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
    const [positions, people, entries, tg] = await Promise.all([
      getPositions(),
      getPeople(),
      getSalesRange(ms, me),
      db.from('person_targets').select('*').eq('month', ms),
    ]);
    if (tg.error) throw tg.error;
    render({ date, ym, positions, people, entries, targets: tg.data });
  } catch (e) {
    console.error(e);
    showToast('Gagal memuat dashboard');
  }
}

function render({ date, ym, positions, people, entries, targets }) {
  const nDays = daysInMonth(ym);
  const peopleMap = Object.fromEntries(people.map((p) => [p.id, p]));

  // Hitung statistik per orang
  const stats = {};
  const ensure = (id) => (stats[id] ||= { id, month: 0, day: 0, dayReg: 0, dayPromo: 0, target: 0 });
  targets.forEach((t) => { ensure(t.person_id).target = Number(t.target); });

  let dayReg = 0, dayPromo = 0, monthTotal = 0;
  entries.forEach((e) => {
    const a = Number(e.amount);
    const s = ensure(e.person_id);
    s.month += a;
    monthTotal += a;
    if (e.sale_date === date) {
      s.day += a;
      if (e.is_promo) { s.dayPromo += a; dayPromo += a; }
      else { s.dayReg += a; dayReg += a; }
    }
  });

  const list = Object.values(stats)
    .map((s) => ({ ...s, person: peopleMap[s.id] }))
    .filter((s) => s.person)
    .sort((a, b) => b.month - a.month || a.person.name.localeCompare(b.person.name));

  const monthTarget = list.reduce((a, s) => a + s.target, 0);
  const dayTotal = dayReg + dayPromo;

  /* Subjudul */
  $('d-sub').textContent = dateLabel(date);

  /* Ringkasan */
  const monthPct = pct(monthTotal, monthTarget);
  const showElapsed = ym === currentYM();
  const elapsed = new Date().getDate();
  $('summary').innerHTML = `
    <div class="card accent">
      <div class="label">Sales hari ini · ${dateLabel(date)}</div>
      <div class="stat">${rupiah(dayTotal)}</div>
      ${splitHTML(dayReg, dayPromo)}
      <div class="stat-sub">Reguler ${fmtPct(pct(dayReg, dayTotal))} · Promo ${fmtPct(pct(dayPromo, dayTotal))}</div>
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
          <tr><th>#</th><th>Nama</th><th class="num">Sales bulan ini</th><th class="num">Target</th><th>Capaian</th></tr>
        </thead>
        <tbody>
          ${list.map((s, i) => {
            const pos = positions.find((x) => x.id === s.person.position_id);
            const p = pct(s.month, s.target);
            return `
              <tr>
                <td><span class="rank ${i < 3 ? 'top' : ''}">${i + 1}</span></td>
                <td>${escapeHtml(s.person.name)} <span class="badge">${escapeHtml(pos ? pos.name : '-')}</span></td>
                <td class="num">${rupiah(s.month)}</td>
                <td class="num">${s.target ? rupiah(s.target) : '-'}</td>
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
            <th>Nama</th><th class="num">Sales hari ini</th><th class="num">Target harian</th>
            <th>% target harian</th><th>Reguler / Promo</th>
          </tr>
        </thead>
        <tbody>
          ${daily.map((s) => {
            const dt = s.target / nDays;
            const p = pct(s.day, dt);
            return `
              <tr>
                <td>${escapeHtml(s.person.name)}</td>
                <td class="num">${rupiah(s.day)}</td>
                <td class="num">${dt ? rupiah(dt) : '-'}</td>
                <td class="cell-bar"><div class="pct-text">${dt ? fmtPct(p) : '-'}</div>${barHTML(p)}</td>
                <td class="cell-bar">
                  <div class="pct-text">${s.day ? fmtPct(pct(s.dayReg, s.day)) + ' / ' + fmtPct(pct(s.dayPromo, s.day)) : '-'}</div>
                  ${splitHTML(s.dayReg, s.dayPromo)}
                </td>
              </tr>`;
          }).join('')}
        </tbody>
      </table>`;
  }
}

init();
