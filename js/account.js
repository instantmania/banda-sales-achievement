let me = null;
let users = [];

async function init() {
  renderNav('admin');
  $('login-form').addEventListener('submit', login);

  const { data } = await db.auth.getSession();
  if (!data.session) {
    $('login-card').classList.remove('hidden');
    return;
  }
  me = data.session.user;
  const role = await getRole();

  $('me-area').classList.remove('hidden');
  showMe(role);
  $('profile-form').addEventListener('submit', saveProfile);
  $('pass-form').addEventListener('submit', changePassword);
  $('logout').addEventListener('click', async () => {
    await db.auth.signOut();
    location.reload();
  });

  if (role === 'deploy') {
    $('deploy-area').classList.remove('hidden');
    $('create-form').addEventListener('submit', createUser);
    $('users').addEventListener('click', userAction);
    loadUsers();
  }
}

function showMe(role) {
  const meta = me.user_metadata || {};
  $('me-info').textContent = `${me.email} · ${role}`;
  $('me-name').value = meta.name || '';
  if (meta.avatar_url) $('me-ava').src = meta.avatar_url;
  $('me-ava').classList.toggle('hidden', !meta.avatar_url);
}

async function login(e) {
  e.preventDefault();
  const { error } = await db.auth.signInWithPassword({ email: $('l-email').value.trim(), password: $('l-pass').value });
  if (error) return showToast('Email atau password salah');
  location.reload();
}

// Potong jadi persegi 256px supaya file kecil
async function squareJpeg(file) {
  const img = await createImageBitmap(file);
  const side = Math.min(img.width, img.height);
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 256;
  canvas.getContext('2d').drawImage(img, (img.width - side) / 2, (img.height - side) / 2, side, side, 0, 0, 256, 256);
  return new Promise((res) => canvas.toBlob(res, 'image/jpeg', 0.85));
}

async function saveProfile(e) {
  e.preventDefault();
  try {
    const data = { name: $('me-name').value.trim() };
    const file = $('me-file').files[0];
    if (file) {
      const path = `${me.id}/${Date.now()}.jpg`;
      const bucket = db.storage.from('account-avatars');
      const up = await bucket.upload(path, await squareJpeg(file), { contentType: 'image/jpeg' });
      if (up.error) throw up.error;
      data.avatar_url = bucket.getPublicUrl(path).data.publicUrl;
    }
    const res = await db.auth.updateUser({ data });
    if (res.error) throw res.error;
    me = res.data.user;
    $('me-file').value = '';
    showMe(await getRole());
    showToast('Profil tersimpan');
  } catch (err) {
    console.error(err);
    showToast('Gagal menyimpan profil');
  }
}

async function changePassword(e) {
  e.preventDefault();
  const check = await db.auth.signInWithPassword({ email: me.email, password: $('p-old').value });
  if (check.error) return showToast('Password lama salah');
  const { error } = await db.auth.updateUser({ password: $('p-new').value });
  if (error) return showToast(error.message);
  $('pass-form').reset();
  showToast('Password diganti');
}

/* ---------- Khusus deploy ---------- */
async function callManage(body) {
  const { data, error } = await db.functions.invoke('manage-users', { body });
  if (!error) return data;
  let msg = 'Fungsi manage-users gagal dihubungi';
  try { msg = (await error.context.json()).error || msg; } catch (e) { /* biarkan pesan bawaan */ }
  showToast(msg);
  return null;
}

async function loadUsers() {
  const res = await callManage({ action: 'list' });
  if (!res) return;
  users = res.users;
  $('users').innerHTML = `
    <table>
      <thead><tr><th>Akun</th><th>Peran</th><th>Aksi</th></tr></thead>
      <tbody>
        ${users.map((u) => `
          <tr>
            <td>${u.avatar_url ? `<img class="mini-ava" src="${escapeHtml(u.avatar_url)}" alt=""> ` : ''}${escapeHtml(u.name || '-')}<br><span class="muted">${escapeHtml(u.email)}</span></td>
            <td><span class="badge">${escapeHtml(u.role)}</span></td>
            <td>${u.role === 'deploy' ? '-' : `<div class="actions">
              <button class="btn ghost" data-act="rename" data-id="${u.id}">Ganti nama</button>
              <button class="btn ghost" data-act="reset" data-id="${u.id}">Reset password</button>
              <button class="btn ghost" data-act="clear_avatar" data-id="${u.id}">Hapus foto</button>
              <button class="btn ghost" data-act="delete" data-id="${u.id}">Hapus akun</button></div>`}</td>
          </tr>`).join('')}
      </tbody>
    </table>`;
}

async function createUser(e) {
  e.preventDefault();
  const res = await callManage({
    action: 'create', name: $('n-name').value, email: $('n-email').value, password: $('n-pass').value,
  });
  if (!res) return;
  $('create-form').reset();
  showToast('Akun dibuat');
  loadUsers();
}

async function userAction(e) {
  const btn = e.target.closest('[data-act]');
  if (!btn) return;
  const { act, id } = btn.dataset;
  const u = users.find((x) => x.id === id);
  const body = { action: act, id };

  if (act === 'rename') {
    body.name = prompt('Nama baru:', u.name);
    if (!body.name) return;
  } else if (act === 'reset') {
    body.password = prompt(`Password baru untuk ${u.email} (min. 8):`);
    if (!body.password) return;
  } else if (!confirm(`${btn.textContent}: ${u.email}?`)) {
    return;
  }

  if (!(await callManage(body))) return;
  showToast('Berhasil');
  loadUsers();
}

init();
