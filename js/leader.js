let people = [];
let history = [];
let accounts = [];
let role = null;

async function init() {
  renderNav('leader');
  role = await getRole();
  if (!role) return $('l-guest').classList.remove('hidden');
  $('l-area').classList.remove('hidden');
  $('l-month').value = currentYM();
  $('m-date').value = monthStart(currentYM());
  $('l-month').addEventListener('change', load);

  if (role === 'deploy') {
    $('l-manage').classList.remove('hidden');
    $('move-form').addEventListener('submit', move);
    $('m-history').addEventListener('click', removeRow);
    $('m-roles').addEventListener('change', setRole);
    await loadAccounts();
  }
  load();
}

async function loadAccounts() {
  const { data, error } = await db.functions.invoke('manage-users', { body: { action: 'list' } });
  if (error) return showToast('Gagal memuat daftar akun');
  accounts = data.users;
  const label = (u) => u.name || u.email.split('@')[0];
  $('m-leader').innerHTML = '<option value="">Keluarkan dari tim</option>'
    + accounts.filter((u) => u.role === 'admin')
      .map((u) => `<option value="${u.id}" data-name="${escapeHtml(label(u))}">${escapeHtml(label(u))}</option>`).join('');
  $('m-roles').innerHTML = `<table><tbody>${accounts.filter((u) => u.role !== 'deploy').map((u) => `
    <tr><td>${escapeHtml(label(u))}</td><td><select data-user="${u.id}">
      <option value="admin" ${u.role === 'admin' ? 'selected' : ''}>Leader</option>
      <option value="spv" ${u.role === 'spv' ? 'selected' : ''}>Supervisor</option>
    </select></td></tr>`).join('')}</tbody></table>`;
}

async function load() {
  const ym = $('l-month').value;
  if (!ym) return;
  const ms = monthStart(ym);
  const me = monthEnd(ym);
  try {
    const [plist, hist, sales, targets] = await Promise.all([
      getPeople(),
      db.from('team_history').select('*').order('start_date'),
      getSalesRange(ms, me),
      db.from('person_targets').select('*').eq('month', ms),
    ]);
    if (hist.error || targets.error) throw hist.error || targets.error;
    people = plist;
    history = hist.data;
    renderSummary(ms, me, sales, targets.data);
    if (role === 'deploy') renderHistory();
  } catch (e) {
    console.error(e);
    showToast('Gagal memuat tim: ' + e.message);
  }
}

const personName = (id) => (people.find((p) => p.id === id) || {}).name || '-';

// Sales & target anggota dihitung hanya untuk hari selama ia ada di tim itu
function renderSummary(ms, me, sales, targets) {
  const teams = {};
  history.forEach((h) => {
    const from = h.start_date > ms ? h.start_date : ms;
    const to = h.end_date && h.end_date < me ? h.end_date : me;
    if (from > to) return;
    const total = sales.filter((e) => e.person_id === h.person_id && e.sale_date >= from && e.sale_date <= to)
      .reduce((a, e) => a + Number(e.amount), 0);
    const month = targets.find((t) => t.person_id === h.person_id);
    const target = month ? Number(month.target) * (diffDays(from, to) + 1) / (diffDays(ms, me) + 1) : 0;
    const team = (teams[h.leader_id] ||= { name: h.leader_name, rows: [] });
    team.name = h.leader_name;
    team.rows.push({ name: personName(h.person_id), from, to, total, target });
  });

  const cards = Object.values(teams).map((t) => {
    const total = t.rows.reduce((a, r) => a + r.total, 0);
    const target = t.rows.reduce((a, r) => a + r.target, 0);
    return `
      <div class="card section">
        <h2>Tim ${escapeHtml(t.name)}</h2>
        <div class="stat">${target ? fmtPct(pct(total, target)) : '-'}</div>
        <div class="stat-sub">${rupiah(total)} dari ${rupiah(target)}</div>
        <div class="table-wrap"><table>
          <thead><tr><th>Anggota</th><th>Periode</th><th class="num">Sales</th><th>Realisasi</th></tr></thead>
          <tbody>${t.rows.map((r) => `
            <tr><td>${escapeHtml(r.name)}</td><td>${shortDate(r.from)} - ${shortDate(r.to)}</td>
            <td class="num">${rupiah(r.total)}</td><td>${r.target ? fmtPct(pct(r.total, r.target)) : '-'}</td></tr>`).join('')}
          </tbody></table></div>
      </div>`;
  }).join('');
  $('l-summary').innerHTML = cards || '<div class="card empty">Belum ada tim pada bulan ini.</div>';
}

function renderHistory() {
  const selected = $('m-person').value;
  $('m-person').innerHTML = '<option value="">Pilih nama…</option>'
    + people.filter((p) => isActiveOn(p, todayISO()))
      .map((p) => `<option value="${p.id}">${escapeHtml(p.name)}</option>`).join('');
  $('m-person').value = selected;
  $('m-history').innerHTML = `<table>
    <thead><tr><th>Anggota</th><th>Leader</th><th>Mulai</th><th>Selesai</th><th></th></tr></thead>
    <tbody>${[...history].reverse().map((h) => `
      <tr><td>${escapeHtml(personName(h.person_id))}</td><td>${escapeHtml(h.leader_name)}</td>
      <td>${fmtDate(h.start_date)}</td><td>${fmtDate(h.end_date)}</td>
      <td><button type="button" class="btn ghost small" data-del="${h.id}">Hapus</button></td></tr>`).join('')}
    </tbody></table>`;
}

async function move(e) {
  e.preventDefault();
  const opt = $('m-leader').selectedOptions[0];
  const { error } = await db.rpc('move_member', {
    p_person: Number($('m-person').value),
    p_leader: opt.value || null,
    p_name: opt.dataset.name || null,
    p_date: $('m-date').value,
  });
  if (error) return showToast(error.message);
  showToast('Tim diperbarui');
  load();
}

async function removeRow(e) {
  const id = e.target.dataset.del;
  if (!id || !confirm('Hapus catatan ini? Dipakai hanya untuk memperbaiki salah input.')) return;
  const { error } = await db.from('team_history').delete().eq('id', id);
  if (error) return showToast(error.message);
  load();
}

async function setRole(e) {
  const { error } = await db.rpc('set_staff_role', { p_user: e.target.dataset.user, p_role: e.target.value });
  showToast(error ? error.message : 'Peran disimpan');
  loadAccounts();
}

init();
