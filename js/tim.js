const KPI = [
  ['absensi', 'Absensi', 'Kehadiran dan ketepatan waktu'],
  ['attitude', 'Attitude', 'Sikap kerja, sopan santun, patuh arahan'],
  ['komunikasi', 'Komunikasi', 'Menyampaikan info dengan jelas dan tepat'],
  ['teamwork', 'Teamwork', 'Membantu rekan dan bekerja sama'],
];
const dosaDate = (iso) => parseISO(iso).toLocaleDateString('id-ID', { weekday: 'short', day: 'numeric', month: 'short' });
let canRate = false;
let members = [];
const draft = {}; // nilai yang dipilih per orang
const notes = {}; // catatan per orang

async function init() {
  renderNav('tim');
  const role = await getRole();
  if (!role) return $('n-guest').classList.remove('hidden');
  $('n-area').classList.remove('hidden');
  canRate = role === 'admin';
  $('n-month').value = currentYM();

  const { data, error } = await db.rpc('list_leaders');
  if (error) return showToast(error.message);
  $('n-leader').innerHTML = data.map((x) => `<option value="${x.id}">${escapeHtml(x.name)}</option>`).join('');
  if (canRate) $('n-leader').parentElement.classList.add('hidden');
  $('n-month').addEventListener('change', load);
  $('n-leader').addEventListener('change', load);
  $('n-form').addEventListener('click', onClick);
  $('n-form').addEventListener('input', (e) => {
    if (e.target.matches('[data-note]')) notes[e.target.closest('[data-id]').dataset.id] = e.target.value;
  });
  load();
}

async function load() {
  const leader = $('n-leader').value;
  const ym = $('n-month').value;
  if (!leader || !ym) {
    $('n-form').innerHTML = '<div class="card empty">Belum ada tim.</div>';
    return;
  }
  try {
    const ms = monthStart(ym);
    const me = monthEnd(ym);
    const [people, positions, h, s, t, sales, dosaRes] = await Promise.all([
      getPeople(),
      getPositions(),
      db.from('team_history').select('*').eq('leader_id', leader),
      db.from('member_scores').select('*').eq('month', ms),
      db.from('person_targets').select('*').eq('month', ms),
      getSalesRange(ms, me),
      db.from('dosa_entries').select('*').gte('entry_date', ms).lte('entry_date', me).order('entry_date'),
    ]);
    const dosa = dosaRes.error ? [] : dosaRes.data; // tabel belum ada / tidak boleh dibaca: abaikan
    const error = h.error || s.error || t.error;
    if (error) throw error;

    // Anggota = yang berada di tim ini pada akhir bulan
    const ids = new Set(h.data.filter((m) => m.start_date <= me && (!m.end_date || m.end_date >= me)).map((m) => m.person_id));
    members = people.filter((p) => ids.has(p.id)).map((p) => {
      const pos = positions.find((x) => x.id === p.position_id) || {};
      const saved = s.data.find((x) => x.person_id === p.id);
      const target = Number((t.data.find((x) => x.person_id === p.id) || {}).target || 0);
      const total = sales.filter((e) => e.person_id === p.id).reduce((a, e) => a + Number(e.amount), 0);
      draft[p.id] = saved ? { ...saved.scores } : {};
      notes[p.id] = saved ? saved.note || '' : '';
      return {
        id: p.id, name: p.name, position: pos.name || '-',
        final: saved ? Number(saved.final) : null,
        dosa: dosa.filter((x) => x.person_id === p.id),
        info: pos.is_sales !== false && target ? 'Sales ' + fmtPct(pct(total, target)) : '',
      };
    });
    render();
  } catch (e) {
    console.error(e);
    showToast('Gagal memuat tim: ' + e.message);
  }
}

function render(openId) {
  if (!members.length) {
    $('n-form').innerHTML = '<div class="card empty">Belum ada anggota tim pada bulan ini.</div>';
    return;
  }
  const done = members.filter((m) => m.final !== null).length;
  $('n-form').innerHTML = `<p class="note">${done} dari ${members.length} sudah dinilai</p>`
    + members.map((m) => `
      <details class="card member" data-id="${m.id}" ${m.id === openId ? 'open' : ''}>
        <summary>
          <span class="who">${avatarHTML(m.name, 'md')}<span><strong>${escapeHtml(m.name)}</strong><br><small class="muted">${escapeHtml(m.position)}${m.info ? ' · ' + m.info : ''}${m.dosa.length ? ' · Dosa ' + m.dosa.length : ''}</small></span></span>
          <span>${m.final === null ? '<span class="muted">Belum dinilai</span>' : '<strong>' + m.final.toFixed(2) + '</strong>'}</span>
        </summary>
        ${KPI.map(([key, label, desc]) => `
          <div class="kpi">
            <div><strong>${label}</strong><div class="muted">${desc}</div></div>
            <div class="kpi-scale">${[1, 2, 3, 4].map((n) => `
              <button type="button" class="${draft[m.id][key] === n ? 'on' : ''}" data-kpi="${key}" data-score="${n}" ${canRate ? '' : 'disabled'}>${n}</button>`).join('')}</div>
          </div>`).join('')}
        <div class="dosa-box">
          <div class="dosa-head"><strong>Buku Dosa bulan ini</strong><span class="${m.dosa.length ? 'dosa-count on' : 'dosa-count'}">${m.dosa.length}</span></div>
          ${m.dosa.length ? m.dosa.map((e) => `<div class="dosa-item"><div class="dosa-date">${dosaDate(e.entry_date)}</div><div><div class="dosa-text">${escapeHtml(e.note)}</div><small class="muted">oleh ${escapeHtml(e.recorded_name)}</small></div></div>`).join('') : '<p class="muted">Tidak ada catatan.</p>'}
          <a class="note" href="dosa.html">Lihat atau tambah di Buku Dosa</a>
        </div>
        <div class="field"><label>Catatan (opsional)</label>
          <input type="text" data-note maxlength="300" value="${escapeHtml(notes[m.id] || '')}" ${canRate ? '' : 'disabled'}></div>
        ${canRate ? '<button type="button" class="btn block" data-save>Simpan</button>' : ''}
      </details>`).join('');
}

async function onClick(e) {
  const b = e.target.closest('button');
  if (!b) return;
  const id = Number(b.closest('[data-id]').dataset.id);
  if (b.dataset.kpi) {
    draft[id][b.dataset.kpi] = Number(b.dataset.score);
    b.parentElement.querySelectorAll('button').forEach((x) => x.classList.toggle('on', x === b));
    return;
  }
  if (KPI.some(([key]) => !draft[id][key])) return showToast('Isi semua nilai dulu');
  const final = KPI.reduce((a, [key]) => a + draft[id][key], 0) / KPI.length;
  b.disabled = true;
  const { error } = await db.from('member_scores').upsert({
    month: monthStart($('n-month').value),
    person_id: id,
    leader_id: $('n-leader').value,
    scores: draft[id],
    final,
    note: (notes[id] || '').trim(),
    updated_at: new Date().toISOString(),
  });
  b.disabled = false;
  if (error) return showToast(error.message);
  members.find((m) => m.id === id).final = final;
  render();
  showToast('Penilaian tersimpan');
}

init();
