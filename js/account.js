/* Sidebar akun di halaman Admin (muncul hanya setelah login) */
let acUser = null;
let acUsers = [];

const acName = (u) => (u.user_metadata && u.user_metadata.name) || u.email.split('@')[0];

// Di database perannya masih 'admin'; yang tampil 'Leader'
const acRole = (r) => (r === 'admin' ? 'Leader' : r === 'spv' ? 'Supervisor' : r);

function acAvatar(name, url, size = 'md') {
  const ini = escapeHtml(String(name || '?').charAt(0).toUpperCase());
  return `<span class="avatar ${size}"><span class="ini">${ini}</span>`
    + (url ? `<img src="${escapeHtml(url)}" alt="" onload="this.classList.add('ok')" onerror="this.remove()">` : '')
    + '</span>';
}

async function mountAccount() {
  const { data } = await db.auth.getSession();
  if (!data.session) return;
  acUser = data.session.user;

  // Ambil peran langsung, supaya kalau gagal penyebabnya kelihatan
  const { data: row, error } = await db.from('staff_roles').select('role').eq('user_id', acUser.id).maybeSingle();
  const role = row ? row.role : 'admin';
  let problem = '';
  if (error) problem = 'Peran akun gagal dibaca: ' + error.message;
  else if (!row) problem = 'Akun ini belum terdaftar di tabel staff_roles.';

  document.getElementById('side-wrap')?.remove();
  const wrap = document.createElement('div');
  wrap.id = 'side-wrap';
  wrap.className = 'side-wrap';
  wrap.innerHTML = `
    <aside class="side" role="dialog" aria-modal="true" aria-label="Akun">
      <button class="btn ghost small side-close" type="button" data-side="close">Tutup</button>
      <div class="side-head" id="side-head"></div>
      ${problem ? `<div class="warn">${escapeHtml(problem)}</div>` : ''}

      <details>
        <summary>Ganti foto</summary>
        <form id="ac-photo">
          <div class="field"><input type="file" id="ac-file" accept="image/*" required></div>
          <button class="btn block" type="submit">Simpan foto</button>
        </form>
      </details>
      <details>
        <summary>Ganti nama</summary>
        <form id="ac-rename">
          <div class="field"><input type="text" id="ac-name" maxlength="60" required></div>
          <button class="btn block" type="submit">Simpan nama</button>
        </form>
      </details>
      <details>
        <summary>Ganti password</summary>
        <form id="ac-pass">
          <div class="field"><label for="ac-old">Password lama</label><input type="password" id="ac-old" required autocomplete="current-password"></div>
          <div class="field"><label for="ac-new">Password baru (min. 8)</label><input type="password" id="ac-new" required minlength="8" autocomplete="new-password"></div>
          <button class="btn block" type="submit">Simpan password</button>
        </form>
      </details>


      <button class="btn terra block side-out" type="button" data-side="logout">Keluar</button>
    </aside>`;
  document.body.appendChild(wrap);

  document.body.classList.add('logged-in');
  const openSide = () => {
    document.body.classList.remove('sb-open');
    wrap.classList.add('open');
  };
  $('sb-ava').onclick = openSide;
  document.body.classList.toggle('is-deploy', role === 'deploy');

  wrap.addEventListener('click', onSideClick);
  $('ac-photo').addEventListener('submit', savePhoto);
  $('ac-rename').addEventListener('submit', saveName);
  $('ac-pass').addEventListener('submit', savePassword);
  paintAccount(role);
}

function paintAccount(role = $('side-head').dataset.role) {
  const name = acName(acUser);
  const url = acUser.user_metadata && acUser.user_metadata.avatar_url;
  $('side-head').dataset.role = role;
  $('side-head').innerHTML = `${acAvatar(name, url, 'lg')}
    <h2>${escapeHtml(name)}</h2>
    <span class="badge">${escapeHtml(acRole(role))}</span>
    <div class="muted side-mail">${escapeHtml(acUser.email)}</div>`;
  $('sb-ava').innerHTML = acAvatar(name, url);
  $('hd-name').textContent = name;
  if ($('admin-title')) $('admin-title').textContent = name;
  $('ac-name').value = name;
}

async function onSideClick(e) {
  const wrap = $('side-wrap');
  if (e.target === wrap || e.target.closest('[data-side="close"]')) return wrap.classList.remove('open');
  if (e.target.closest('[data-side="logout"]')) {
    await db.auth.signOut();
    return location.reload();
  }
}

async function updateMe(data, done) {
  const res = await db.auth.updateUser({ data });
  if (res.error) return showToast(res.error.message);
  acUser = res.data.user;
  paintAccount();
  showToast(done);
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

async function savePhoto(e) {
  e.preventDefault();
  try {
    const path = `${acUser.id}/${Date.now()}.jpg`;
    const bucket = db.storage.from('account-avatars');
    const up = await bucket.upload(path, await squareJpeg($('ac-file').files[0]), { contentType: 'image/jpeg' });
    if (up.error) throw up.error;
    await updateMe({ avatar_url: bucket.getPublicUrl(path).data.publicUrl }, 'Foto diganti');
    $('ac-photo').reset();
  } catch (err) {
    console.error(err);
    showToast('Gagal mengunggah foto: ' + err.message);
  }
}

async function saveName(e) {
  e.preventDefault();
  const name = $('ac-name').value.trim();
  if (name) await updateMe({ name }, 'Nama diganti');
}

async function savePassword(e) {
  e.preventDefault();
  const check = await db.auth.signInWithPassword({ email: acUser.email, password: $('ac-old').value });
  if (check.error) return showToast('Password lama salah');
  const { error } = await db.auth.updateUser({ password: $('ac-new').value });
  if (error) return showToast(error.message);
  $('ac-pass').reset();
  showToast('Password diganti');
}

