let accounts = [];

const roleName = (r) => (r === 'admin' ? 'Leader' : r === 'spv' ? 'Supervisor' : r);
const ava = (name, url) => `<span class="avatar sm"><span class="ini">${escapeHtml(String(name || '?').charAt(0).toUpperCase())}</span>`
  + (url ? `<img src="${escapeHtml(url)}" alt="" onload="this.classList.add('ok')" onerror="this.remove()">` : '') + '</span>';

async function init() {
  renderNav('akun');
  if ((await getRole()) !== 'deploy') return $('s-deny').classList.remove('hidden');
  $('s-area').classList.remove('hidden');
  $('s-create').addEventListener('submit', createUser);
  $('s-list').addEventListener('click', onClick);
  $('s-list').addEventListener('change', setRole);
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
