let canRate = false;
let items = [];
let scores = {};
let autoInfo = '';

async function init() {
  renderNav('nilai');
  const role = await getRole();
  if (!role) return $('n-guest').classList.remove('hidden');
  $('n-area').classList.remove('hidden');
  canRate = role === 'spv' || role === 'deploy';
  $('n-month').value = currentYM();

  const [l, k] = await Promise.all([
    db.rpc('list_leaders'),
    db.from('kpi_items').select('*').order('sort'),
  ]);
  if (l.error || k.error) return showToast((l.error || k.error).message);
  items = k.data;
  $('n-leader').innerHTML = l.data.map((x) => `<option value="${x.id}">${escapeHtml(x.name)}</option>`).join('');
  $('n-month').addEventListener('change', load);
  $('n-leader').addEventListener('change', load);
  $('n-form').addEventListener('click', onClick);
  $('n-recap').addEventListener('click', (e) => {
    const row = e.target.closest('[data-leader]');
    if (!row) return;
    $('n-leader').value = row.dataset.leader;
    load();
  });
  load();
}

// Realisasi tim: sales & target anggota hanya selama ada di tim leader ini
async function teamPercent(leader, ms, me) {
  const [h, t, sales] = await Promise.all([
    db.from('team_history').select('*').eq('leader_id', leader),
    db.from('person_targets').select('*').eq('month', ms),
    getSalesRange(ms, me),
  ]);
  if (h.error || t.error) throw h.error || t.error;
  let total = 0, target = 0;
  h.data.forEach((m) => {
    const from = m.start_date > ms ? m.start_date : ms;
    const to = m.end_date && m.end_date < me ? m.end_date : me;
    if (from > to) return;
    sales.forEach((e) => {
      if (e.person_id === m.person_id && e.sale_date >= from && e.sale_date <= to) total += Number(e.amount);
    });
    const month = t.data.find((x) => x.person_id === m.person_id);
    if (month) target += Number(month.target) * (diffDays(from, to) + 1) / (diffDays(ms, me) + 1);
  });
  return target ? pct(total, target) : null;
}

async function load() {
  const leader = $('n-leader').value;
  const ym = $('n-month').value;
  if (!leader || !ym) {
    $('n-form').innerHTML = '<div class="card empty">Belum ada akun Leader.</div>';
    return;
  }
  loadRecap();
  try {
    const ms = monthStart(ym);
    const [saved, percent] = await Promise.all([
      db.from('leader_scores').select('*').eq('leader_id', leader).eq('month', ms).maybeSingle(),
      teamPercent(leader, ms, monthEnd(ym)),
    ]);
    if (saved.error) throw saved.error;
    scores = saved.data ? { ...saved.data.scores } : {};
    autoInfo = percent === null ? 'Belum ada target tim' : 'Realisasi ' + fmtPct(percent);
    items.filter((i) => i.thresholds).forEach((i) => {
      // Batas [100,90,80,70] = nilai 5,4,3,2; di bawahnya 1
      const at = percent === null ? -1 : i.thresholds.findIndex((x) => percent >= Number(x));
      if (percent === null) delete scores[i.id];
      else scores[i.id] = at === -1 ? 1 : 5 - at;
    });
    render(saved.data ? saved.data.note || '' : '');
  } catch (e) {
    console.error(e);
    showToast('Gagal memuat penilaian: ' + e.message);
  }
}

// Hasil yang sudah disimpan pada bulan terpilih
async function loadRecap() {
  const { data, error } = await db.from('leader_scores').select('leader_id,final,note')
    .eq('month', monthStart($('n-month').value));
  if (error) return showToast(error.message);
  const rows = [...$('n-leader').options].map((o) => ({ id: o.value, name: o.text, s: (data || []).find((x) => x.leader_id === o.value) }))
    .sort((a, b) => (b.s ? Number(b.s.final) : 0) - (a.s ? Number(a.s.final) : 0));
  $('n-recap').innerHTML = `
    <div class="card">
      <h2>Hasil penilaian ${monthLabel($('n-month').value)}</h2>
      <div class="table-wrap"><table>
        <thead><tr><th>Leader</th><th class="num">Nilai akhir</th><th>Catatan</th></tr></thead>
        <tbody>${rows.map((r) => `
          <tr class="clickable" data-leader="${r.id}">
            <td>${escapeHtml(r.name)}</td>
            <td class="num">${r.s ? Number(r.s.final).toFixed(2) : 'Belum dinilai'}</td>
            <td>${escapeHtml((r.s && r.s.note) || '-')}</td>
          </tr>`).join('')}</tbody>
      </table></div>
    </div>`;
}

function finalScore() {
  const filled = items.filter((i) => scores[i.id]);
  const weight = filled.reduce((a, i) => a + Number(i.weight), 0);
  return weight ? filled.reduce((a, i) => a + scores[i.id] * Number(i.weight), 0) / weight : 0;
}

function render(note) {
  $('n-form').innerHTML = `
    <div class="card">
      <div class="label">Nilai akhir</div>
      <div class="stat">${finalScore() ? finalScore().toFixed(2) : '-'}</div>
      ${items.map((i) => `
        <div class="kpi">
          <div><strong>${escapeHtml(i.name)}</strong>
            <div class="muted">${Number(i.weight)}%${i.thresholds ? ' · otomatis · ' + autoInfo : ''}</div></div>
          <div class="kpi-scale">${[1, 2, 3, 4, 5].map((n) => `
            <button type="button" class="${scores[i.id] === n ? 'on' : ''}" data-item="${i.id}" data-score="${n}"
              ${!canRate || i.thresholds ? 'disabled' : ''}>${n}</button>`).join('')}</div>
        </div>`).join('')}
      <div class="field"><label for="n-note">Catatan (opsional)</label>
        <input type="text" id="n-note" maxlength="300" value="${escapeHtml(note)}" ${canRate ? '' : 'disabled'}></div>
      ${canRate ? '<button type="button" class="btn block" id="n-save">Simpan</button>' : ''}
    </div>`;
}

async function onClick(e) {
  const b = e.target.closest('button');
  if (!b) return;
  if (b.dataset.item) {
    scores[b.dataset.item] = Number(b.dataset.score);
    return render($('n-note').value);
  }
  if (b.id !== 'n-save') return;
  if (items.some((i) => !i.thresholds && !scores[i.id])) return showToast('Isi semua nilai dulu');
  b.disabled = true;
  const { error } = await db.from('leader_scores').upsert({
    month: monthStart($('n-month').value),
    leader_id: $('n-leader').value,
    scores,
    final: Math.round(finalScore() * 100) / 100,
    note: $('n-note').value.trim(),
    updated_at: new Date().toISOString(),
  });
  b.disabled = false;
  showToast(error ? error.message : 'Penilaian tersimpan');
  loadRecap();
}

init();
