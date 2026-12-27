let accounts = [];
let peopleList = [];
let positionsList = [];
let links = []; // tautan akun - orang

const roleName = (r) => (r === 'admin' ? 'Leader' : r === 'spv' ? 'Supervisor' : r);
const ava = (name, url) => `<span class="avatar sm"><span class="ini">${escapeHtml(String(name || '?').charAt(0).toUpperCase())}</span>`
  + (url ? `<img src="${escapeHtml(url)}" alt="" onload="this.classList.add('ok')" onerror="this.remove()">` : '') + '</span>';

async function init() {
  renderNav('akun');
  if ((await getRole()) !== 'deploy') return $('s-deny').classList.remove('hidden');
  $('s-area').classList.remove('hidden');
  $('s-create').addEventListener('submit', createUser);
  $('s-list').addEventListener('click', onClick);
  $('s-list').addEventListener('change', (e) => { setRole(e); setLink(e); });
  await loadUsers();
  if (location.hash === '#tambah') $('tambah').scrollIntoView();
}

async function callManage(body) {
  const { data, error } = await db.functions.invoke('manage-users', { body });
  if (!error) return data;
  let msg = error.message + ' (cek apakah fungsi manage-users sudah di-deploy)';
  try {
    const j = await error.context.json();
    msg = j.error || j.message || msg;
  } catch (e) { /* pakai pesan bawaan */ }
  throw new Error(msg);
}

async function loadUsers() {
  try {
    accounts = (await callManage({ action: 'list' })).users;
    const [pp, ps, lk] = await Promise.all([getPeople(), getPositions(), db.from('person_accounts').select('*')]);
    peopleList = pp;
    positionsList = ps;
    links = lk.error ? [] : lk.data;
  } catch (e) {
    $('s-list').innerHTML = `<div class="card empty">${escapeHtml(e.message)}</div>`;
    return;
  }
  const open = new Set([...document.querySelectorAll('.member[open]')].map((d) => d.dataset.id));
  $('s-list').innerHTML = accounts.map((u) => `
    <details class="card member" data-id="${u.id}" ${open.has(u.id) ? 'open' : ''}>
      <summary>
        <span class="who">${ava(u.name || u.email, u.avatar_url)}<span><strong>${escapeHtml(u.name || '-')}</strong><br><small class="muted">${escapeHtml(u.email)}</small></span></span>
        <span class="badge">${escapeHtml(roleName(u.role))}</span>
      </summary>
      ${linkField(u)}
      ${u.role === 'deploy' ? '<p class="note">Akun deploy hanya bisa diubah dari Supabase.</p>' : `
      <div class="field"><label>Peran</label>
        <select data-role>
          <option value="admin" ${u.role === 'admin' ? 'selected' : ''}>Leader</option>
          <option value="spv" ${u.role === 'spv' ? 'selected' : ''}>Supervisor</option>
        </select></div>
      <div class="field"><label>Nama akun</label><input type="text" data-name maxlength="60" value="${escapeHtml(u.name || '')}"></div>
      <button class="btn ghost small" type="button" data-act="rename">Simpan nama</button>
      <div class="field"><label>Password baru (min. 8)</label><input type="password" data-pass autocomplete="new-password"></div>
      <button class="btn ghost small" type="button" data-act="reset">Reset password</button>
      <div class="field">
        <button class="btn ghost small" type="button" data-act="clear_avatar">Hapus foto</button>
        <button class="btn terra small" type="button" data-act="delete">Hapus akun</button>
      </div>`}
    </details>`).join('');
}

// Tautan akun - orang: Buku Dosa dan data kerja milik orang itu bisa dikaitkan ke akunnya
function linkField(u) {
  const mine = links.find((l) => l.user_id === u.id);
  const taken = new Set(links.map((l) => l.person_id));
  const options = peopleList.filter((p) => !taken.has(p.id) || (mine && mine.person_id === p.id))
    .sort((a, b) => a.name.localeCompare(b.name));
  return `<div class="field"><label>Orang terkait</label>
    <select data-link>
      <option value="">- belum ditautkan -</option>
      ${options.map((p) => {
        const pos = positionsList.find((x) => x.id === p.position_id);
        return `<option value="${p.id}" ${mine && mine.person_id === p.id ? 'selected' : ''}>${escapeHtml(p.name)}${pos ? ' (' + escapeHtml(pos.name) + ')' : ''}</option>`;
      }).join('')}
    </select></div>`;
}

async function setLink(e) {
  if (!e.target.matches('[data-link]')) return;
  const user = e.target.closest('[data-id]').dataset.id;
  const del = await db.from('person_accounts').delete().eq('user_id', user);
  if (del.error) return showToast(del.error.message);
  if (e.target.value) {
    const { error } = await db.from('person_accounts').insert({ person_id: Number(e.target.value), user_id: user });
    if (error) return showToast(error.message);
  }
  showToast('Tautan disimpan');
  loadUsers();
}

async function createUser(e) {
  e.preventDefault();
  try {
    await callManage({ action: 'create', name: $('nw-name').value, email: $('nw-email').value, password: $('nw-pass').value });
    $('s-create').reset();
    showToast('Akun Leader dibuat');
    loadUsers();
  } catch (err) {
    showToast(err.message);
  }
}

async function onClick(e) {
  const btn = e.target.closest('[data-act]');
  if (!btn) return;
  const box = btn.closest('[data-id]');
  const body = { action: btn.dataset.act, id: box.dataset.id };
  if (body.action === 'rename') body.name = box.querySelector('[data-name]').value.trim();
  if (body.action === 'reset') {
    body.password = box.querySelector('[data-pass]').value;
    if (body.password.length < 8) return showToast('Password minimal 8 karakter');
  }
  if (body.action === 'delete' && !confirm('Hapus akun ini? Akun tidak bisa login lagi.')) return;
  try {
    await callManage(body);
    showToast('Berhasil');
    loadUsers();
  } catch (err) {
    showToast(err.message);
  }
}

async function setRole(e) {
  if (!e.target.matches('[data-role]')) return;
  const { error } = await db.rpc('set_staff_role', { p_user: e.target.closest('[data-id]').dataset.id, p_role: e.target.value });
  showToast(error ? error.message : 'Peran disimpan');
  loadUsers();
}

init();
