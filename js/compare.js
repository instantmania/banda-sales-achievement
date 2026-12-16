const MODES = { day: 'Hari', week: 'Minggu', month: 'Bulan' };
let mode = 'day';

function init() {
  renderNav('compare');
  $('c-date').value = todayISO();
  document.querySelectorAll('#c-mode button').forEach((b) =>
    b.addEventListener('click', () => {
      mode = b.dataset.mode;
      document.querySelectorAll('#c-mode button').forEach((x) =>
        x.classList.toggle('active', x === b));
      load();
    })
  );
  $('c-date').addEventListener('change', load);
  load();
}

const wdShort = (iso) => parseISO(iso).toLocaleDateString('id-ID', { weekday: 'short' });
function monthShort(ym) {
  const [y, m] = ym.split('-').map(Number);
  return new Date(y, m - 1, 1).toLocaleDateString('id-ID', { month: 'short', year: '2-digit' });
}

// Daftar periode (lama -> baru); yang terakhir adalah periode terpilih
function buildBuckets(ref) {
  const out = [];
  if (mode === 'day') {
    for (let i = 13; i >= 0; i--) {
      const d = addDays(ref, -i);
      out.push({ start: d, end: d, label: `${wdShort(d)} ${parseISO(d).getDate()}`, full: dateLabel(d) });
    }
  } else if (mode === 'week') {
    const ws = weekStart(ref);
    for (let i = 7; i >= 0; i--) {
      const s = addDays(ws, -7 * i);
      const e = addDays(s, 6);
      out.push({
        start: s, end: e, label: shortDate(s),
        full: `${shortDate(s)} - ${shortDate(e)} ${parseISO(e).getFullYear()}`,
      });
    }
  } else {
    const ym = ref.slice(0, 7);
    for (let i = 5; i >= 0; i--) {
      const m = addMonths(ym, -i);
      out.push({ start: monthStart(m), end: monthEnd(m), label: monthShort(m), full: monthLabel(m) });
    }
  }
  return out;
}

const sumRange = (list, a, b) =>
  list.reduce((t, e) => (e.sale_date >= a && e.sale_date <= b ? t + Number(e.amount) : t), 0);

async function load() {
  const ref = $('c-date').value;
  if (!ref) return;
  const bks = buildBuckets(ref);
  const from = bks[0].start;
  const to = bks[bks.length - 1].end;

  let positions, people, entries, targets = [], login;
  try {
    login = !!(await getRole());
    [positions, people, entries] = await Promise.all([getPositions(), getPeople(), loadSales(login, from, to)]);
    if (!login) targets = await loadTargets(false);
  } catch (e) {
    console.error(e);
    showToast('Gagal memuat data');
    return;
  }

  const last = bks.length - 1;
  const cur = bks[last];
  const prev = bks[last - 1];
  const today = todayISO();

  // Periode yang masih berjalan dibandingkan dengan jumlah hari yang setara
  const partial = today >= cur.start && today < cur.end;
  const curEnd = partial ? today : cur.end;
  const elapsed = diffDays(cur.start, curEnd) + 1;
  const len = diffDays(cur.start, cur.end) + 1;
  let prevEnd = partial ? addDays(prev.start, elapsed - 1) : prev.end;
  if (prevEnd > prev.end) prevEnd = prev.end;

  const curTotal = sumRange(entries, cur.start, curEnd);
  const prevTotal = sumRange(entries, prev.start, prevEnd);
  const prevFull = sumRange(entries, prev.start, prev.end);
  const mName = MODES[mode];

  // Target untuk rentang tanggal (target bulanan dibagi rata per hari); ids kosong = semua orang
  const targetFor = (a, b, ids) => {
    let total = 0;
    for (let d = a; d <= b; d = addDays(d, 1)) {
      const ym = d.slice(0, 7);
      targets.forEach((t) => {
        if (t.month.startsWith(ym) && (!ids || ids.has(t.person_id))) total += Number(t.target) / daysInMonth(ym);
      });
    }
    return total;
  };
  // Login: rupiah. Tanpa login: % realisasi terhadap target periode.
  const value = (v, a, b, ids) => {
    if (login) return rupiah(v);
    const t = targetFor(a, b, ids);
    return t ? fmtPct(pct(v, t)) : '-';
  };

  /* Kartu ringkasan */
  $('c-cards').innerHTML = `
    <div class="card accent">
      <div class="label">${mName} dipilih</div>
      <div class="stat">${value(curTotal, cur.start, cur.end)}</div>
      <div class="stat-sub">${escapeHtml(cur.full)}${partial ? ' · berjalan, hari ke-' + elapsed + ' dari ' + len : ''}</div>
    </div>
    <div class="card">
      <div class="label">${mName} sebelumnya</div>
      <div class="stat">${value(prevFull, prev.start, prev.end)}</div>
      <div class="stat-sub">${escapeHtml(prev.full)}${partial ? '<br>Setara ' + elapsed + ' hari pertama: ' + value(prevTotal, prev.start, prev.end) : ''}</div>
    </div>
    <div class="card">
      <div class="label">Perubahan${partial ? ' (setara)' : ''}</div>
      <div class="stat">${deltaHTML(curTotal, prevTotal)}</div>
      <div class="stat-sub">${login ? signedRp(curTotal - prevTotal) + ' ' : ''}dibanding ${mName.toLowerCase()} sebelumnya</div>
    </div>`;

  /* Grafik */
  const vals = bks.map((b, i) => (i === last ? curTotal : sumRange(entries, b.start, b.end)));
  // Tinggi batang: rupiah (login) atau % realisasi (tanpa login)
  const heights = login ? vals : bks.map((b, i) => pct(vals[i], targetFor(b.start, b.end)));
  const max = Math.max(...heights) || 1;
  $('c-chart-title').textContent = `Tren ${bks.length} ${mName.toLowerCase()} terakhir`;
  $('c-chart').innerHTML = bks.map((b, i) => {
    const h = Math.max(2, Math.round((heights[i] / max) * 120));
    return `
      <div class="col ${i === last ? 'current' : ''}" title="${escapeHtml(b.full)}: ${value(vals[i], b.start, b.end)}">
        <div class="val">${login ? compactRp(vals[i]) : value(vals[i], b.start, b.end)}</div>
        <div class="bar-v" style="height:${h}px"></div>
        <div class="lbl">${escapeHtml(b.label)}</div>
      </div>`;
  }).join('');

  /* Per orang */
  const peopleMap = Object.fromEntries(people.map((p) => [p.id, p]));
  const personRows = people.map((p) => {
    const mine = entries.filter((e) => e.person_id === p.id);
    return { person: p, ids: new Set([p.id]), cur: sumRange(mine, cur.start, curEnd), prev: sumRange(mine, prev.start, prevEnd) };
  }).filter((r) => r.cur || r.prev).sort((a, b) => b.cur - a.cur || a.person.name.localeCompare(b.person.name));

  const prevHead = `Sebelumnya${partial ? ' (setara)' : ''}`;

  /* Per posisi */
  const posRows = positions.map((pos) => {
    const ids = new Set(people.filter((p) => p.position_id === pos.id).map((p) => p.id));
    const mine = entries.filter((e) => ids.has(e.person_id));
    return { pos, ids, cur: sumRange(mine, cur.start, curEnd), prev: sumRange(mine, prev.start, prevEnd) };
  }).filter((r) => r.cur || r.prev);

  $('c-pos').innerHTML = posRows.length ? `
    <table>
      <thead><tr><th>Posisi</th><th class="num">${mName} ini</th><th class="num">${prevHead}</th><th>Perubahan</th><th>Realisasi</th></tr></thead>
      <tbody>
        ${posRows.map((r) => `
          <tr>
            <td>${escapeHtml(r.pos.name)}</td>
            <td class="num">${value(r.cur, cur.start, cur.end, r.ids)}</td>
            <td class="num">${value(r.prev, prev.start, prev.end, r.ids)}</td>
            <td>${deltaHTML(r.cur, r.prev)}</td>
            <td class="cell-bar"><div class="pct-text">${fmtPct(pct(r.cur, curTotal))}</div>${barHTML(pct(r.cur, curTotal))}</td>
          </tr>`).join('')}
      </tbody>
    </table>` : '<div class="empty">Belum ada data pada periode ini.</div>';

  $('c-people').innerHTML = personRows.length ? `
    <table>
      <thead>
        <tr><th>#</th><th>Nama</th><th>Posisi</th><th class="num">${mName} ini</th><th class="num">${prevHead}</th><th>Perubahan</th><th>Realisasi</th></tr>
      </thead>
      <tbody>
        ${personRows.map((r, i) => {
          const pos = positions.find((x) => x.id === r.person.position_id);
          return `
            <tr>
              <td><span class="rank ${i < 3 && r.cur ? 'top' : ''}">${i + 1}</span></td>
              <td><div class="who">${avatarHTML(r.person.name, 'sm')}<a href="history.html?person=${r.person.id}">${escapeHtml(r.person.name)}</a></div></td>
              <td><span class="badge">${escapeHtml(pos ? pos.name : '-')}</span></td>
              <td class="num">${value(r.cur, cur.start, cur.end, r.ids)}</td>
              <td class="num">${value(r.prev, prev.start, prev.end, r.ids)}</td>
              <td>${deltaHTML(r.cur, r.prev)}</td>
              <td class="cell-bar"><div class="pct-text">${fmtPct(pct(r.cur, curTotal))}</div>${barHTML(pct(r.cur, curTotal))}</td>
            </tr>`;
        }).join('')}
      </tbody>
    </table>` : '<div class="empty">Belum ada data pada periode ini.</div>';
}

init();
