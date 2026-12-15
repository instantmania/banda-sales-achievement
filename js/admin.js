let positions = [];
let people = [];

const fmtDate = (iso) => (iso ? iso.split('-').reverse().join('/') : '-');

async function init() {
  renderNav('admin');
  bindMoneyInput($('t-total'));
  $('t-month').value = currentYM();
  $('s-month').value = currentYM();
  $('p-join').value = toISODate(new Date());

  $('login-form').addEventListener('submit', login);
  $('logout').addEventListener('click', logout);
  document.querySelectorAll('.tab').forEach((t) =>
    t.addEventListener('click', () => switchTab(t.dataset.tab))
  );

  $('t-month').addEventListener('change', loadTargetMonth);
  $('t-total').addEventListener('input', updatePreview);
  $('t-save').addEventListener('click', saveTarget);

  $('person-form').addEventListener('submit', savePerson);
  $('p-cancel').addEventListener('click', resetPersonForm);
  $('pos-form').addEventListener('submit', addPosition);
  $('pos-list').addEventListener('click', onPositionClick);
  $('people-list').addEventListener('click', onPeopleClick);

  $('s-month').addEventListener('change', loadSales);
  $('s-list').addEventListener('click', onSalesClick);

  const { data } = await db.auth.getSession();
  if (data.session) showPanel();
  else showLogin();
}

/* ---------- Login ---------- */
function showLogin() {
  $('login-view').classList.remove('hidden');
  $('panel-view').classList.add('hidden');
}

async function showPanel() {
  $('login-view').classList.add('hidden');
  $('panel-view').classList.remove('hidden');
  try {
    positions = await getPositions();
    people = await getPeople();
  } catch (e) {
    console.error(e);
    showToast('Gagal memuat data');
    return;
  }
  renderPositions();
  renderPeople();
  await loadTargetMonth();
  loadSales();
}

async function login(e) {
  e.preventDefault();
  $('login-error').textContent = '';
  const { error } = await db.auth.signInWithPassword({
    email: $('email').value.trim(),
    password: $('password').value,
  });
  if (error) {
    $('login-error').textContent = 'Email atau password salah.';
    return;
  }
  $('password').value = '';
  showPanel();
}

async function logout() {
  await db.auth.signOut();
  showLogin();
}

function switchTab(name) {
  document.querySelectorAll('.tab').forEach((t) =>
    t.classList.toggle('active', t.dataset.tab === name)
  );
  ['target', 'people', 'sales'].forEach((n) =>
    $('tab-' + n).classList.toggle('hidden', n !== name)
  );
}

/* ---------- Target bulanan ---------- */
async function loadTargetMonth() {
  const ym = $('t-month').value;
  if (!ym) return;
  const ms = monthStart(ym);

  const [tRes, sRes] = await Promise.all([
    db.from('monthly_targets').select('*').eq('month', ms).maybeSingle(),
    db.from('position_shares').select('*').eq('month', ms),
  ]);

  let total = tRes.data ? Number(tRes.data.total_target) : null;
  let shares = sRes.data || [];
  let note = 'Target bulan ini sudah tersimpan.';

  if (total === null) {
    // Belum ada: isi otomatis dari bulan terakhir sebelumnya (belum disimpan)
    const prev = await db.from('monthly_targets').select('*')
      .lt('month', ms).order('month', { ascending: false }).limit(1);
    if (prev.data && prev.data.length) {
      const pm = prev.data[0].month;
      total = Number(prev.data[0].total_target);
      const ps = await db.from('position_shares').select('*').eq('month', pm);
      shares = ps.data || [];
      note = `Belum ada target untuk bulan ini. Nilai diisi dari ${monthLabel(pm.slice(0, 7))}. Klik Simpan untuk menetapkan.`;
    } else {
      note = 'Belum ada target untuk bulan ini.';
    }
  }

  $('t-total').value = total ? formatNumber(total) : '';
  renderShares(shares);
  $('t-note').textContent = note;
  updatePreview();
}

function renderShares(shares) {
  $('t-shares').innerHTML = positions.map((p) => {
    const s = shares.find((x) => x.position_id === p.id);
    return `
      <div class="field">
        <label>Porsi ${escapeHtml(p.name)} (%)</label>
        <input type="number" min="0" max="100" step="0.1" data-pos="${p.id}" value="${s ? s.percent : ''}">
      </div>`;
  }).join('');
  $('t-shares').querySelectorAll('input').forEach((i) =>
    i.addEventListener('input', updatePreview)
  );
}

function computeTargets() {
  const ym = $('t-month').value;
  const ms = monthStart(ym);
  const me = monthEnd(ym);
  const total = parseMoney($('t-total').value);

  const shares = {};
  $('t-shares').querySelectorAll('input').forEach((i) => {
    shares[i.dataset.pos] = Number(i.value) || 0;
  });

  // Orang yang aktif pada bulan tersebut (berdasarkan tanggal bergabung/keluar)
  const active = people.filter((p) => p.join_date <= me && (!p.end_date || p.end_date >= ms));

  const rows = [];
  const emptyPositions = [];
  positions.forEach((pos) => {
    const group = active.filter((p) => p.position_id === pos.id);
    const share = shares[pos.id] || 0;
    if (!group.length) {
      if (share > 0) emptyPositions.push(pos.name);
      return;
    }
    const pool = (total * share) / 100;
    group.forEach((p) => rows.push({ person: p, position: pos, target: Math.round(pool / group.length) }));
  });

  return { rows, total, shares, emptyPositions };
}

function updatePreview() {
  if (!$('t-month').value) return;
  const { rows, shares, emptyPositions } = computeTargets();
  const sum = Object.values(shares).reduce((a, b) => a + b, 0);

  $('t-percent').textContent = `Total pembagian: ${fmtPct(sum)}`;
  $('t-percent').style.color = Math.abs(sum - 100) < 0.001 ? '' : 'var(--terra)';

  if (!rows.length) {
    $('t-preview').innerHTML = '<div class="empty">Belum ada orang aktif di bulan ini.</div>';
  } else {
    const sumTarget = rows.reduce((a, r) => a + r.target, 0);
    $('t-preview').innerHTML = `
      <table>
        <thead><tr><th>Nama</th><th>Posisi</th><th class="num">Target</th></tr></thead>
        <tbody>
          ${rows.map((r) => `
            <tr>
              <td>${escapeHtml(r.person.name)}</td>
              <td><span class="badge">${escapeHtml(r.position.name)}</span></td>
              <td class="num">${rupiah(r.target)}</td>
            </tr>`).join('')}
          <tr>
            <td colspan="2"><strong>Total</strong></td>
            <td class="num"><strong>${rupiah(sumTarget)}</strong></td>
          </tr>
        </tbody>
      </table>`;
  }

  $('t-warn').innerHTML = emptyPositions.length
    ? `<div class="warn">Posisi ${emptyPositions.map(escapeHtml).join(', ')} punya porsi tapi belum ada orang aktif, jadi porsinya belum terbagi.</div>`
    : '';
}

async function saveTarget() {
  const ym = $('t-month').value;
  if (!ym) return showToast('Pilih bulan dulu');
  const { rows, total, shares } = computeTargets();
  const sum = Object.values(shares).reduce((a, b) => a + b, 0);

  if (!total) return showToast('Isi target total dulu');
  if (Math.abs(sum - 100) > 0.001) return showToast('Total pembagian harus 100%');

  const ms = monthStart(ym);
  try {
    let r = await db.from('monthly_targets').upsert({ month: ms, total_target: total });
    if (r.error) throw r.error;

    r = await db.from('position_shares').upsert(
      positions.map((p) => ({ month: ms, position_id: p.id, percent: shares[p.id] || 0 }))
    );
    if (r.error) throw r.error;

    r = await db.from('person_targets').delete().eq('month', ms);
    if (r.error) throw r.error;

    if (rows.length) {
      r = await db.from('person_targets').insert(
        rows.map((x) => ({ month: ms, person_id: x.person.id, target: x.target }))
      );
      if (r.error) throw r.error;
    }
    $('t-note').textContent = 'Target bulan ini sudah tersimpan.';
    showToast('Target tersimpan');
  } catch (e) {
    console.error(e);
    showToast('Gagal menyimpan: ' + e.message);
  }
}

/* ---------- Posisi ---------- */
function renderPositions() {
  $('pos-list').innerHTML = positions.length
    ? positions.map((p) => `
        <div class="list-item">
          <span>${escapeHtml(p.name)}</span>
          <button class="btn ghost small" data-del="${p.id}">Hapus</button>
        </div>`).join('')
    : '<div class="empty">Belum ada posisi</div>';

  $('p-position').innerHTML = positions.map((p) =>
    `<option value="${p.id}">${escapeHtml(p.name)}</option>`
  ).join('');
}

async function addPosition(e) {
  e.preventDefault();
  const name = $('pos-name').value.trim();
  if (!name) return;
  const { error } = await db.from('positions').insert({ name });
  if (error) {
    showToast(error.code === '23505' ? 'Posisi sudah ada' : 'Gagal menambah posisi');
    return;
  }
  $('pos-name').value = '';
  positions = await getPositions();
  renderPositions();
  renderPeople();
  loadTargetMonth();
}

async function onPositionClick(e) {
  const btn = e.target.closest('[data-del]');
  if (!btn) return;
  if (!confirm('Hapus posisi ini?')) return;
  const { error } = await db.from('positions').delete().eq('id', btn.dataset.del);
  if (error) {
    showToast('Tidak bisa dihapus, posisi sudah dipakai');
    return;
  }
  positions = await getPositions();
  renderPositions();
  renderPeople();
  loadTargetMonth();
}

/* ---------- Orang ---------- */
function renderPeople() {
  const order = (id) => positions.findIndex((p) => p.id === id);
  const list = [...people].sort((a, b) =>
    order(a.position_id) - order(b.position_id) || a.name.localeCompare(b.name)
  );
  const today = toISODate(new Date());

  if (!list.length) {
    $('people-list').innerHTML = '<div class="empty">Belum ada orang. Tambahkan lewat form di atas.</div>';
    return;
  }

  $('people-list').innerHTML = `
    <table>
      <thead>
        <tr><th>Nama</th><th>Posisi</th><th>Bergabung</th><th>Keluar</th><th>Status</th><th></th></tr>
      </thead>
      <tbody>
        ${list.map((p) => {
          const pos = positions.find((x) => x.id === p.position_id);
          const aktif = p.join_date <= today && (!p.end_date || p.end_date >= today);
          return `
            <tr>
              <td>${escapeHtml(p.name)}</td>
              <td><span class="badge">${escapeHtml(pos ? pos.name : '-')}</span></td>
              <td>${fmtDate(p.join_date)}</td>
              <td>${fmtDate(p.end_date)}</td>
              <td>${aktif ? 'Aktif' : '<span class="muted">Tidak aktif</span>'}</td>
              <td>
                <div class="actions">
                  <button class="btn ghost small" data-edit="${p.id}">Edit</button>
                  <button class="btn ghost small" data-del="${p.id}">Hapus</button>
                </div>
              </td>
            </tr>`;
        }).join('')}
      </tbody>
    </table>`;
}

function resetPersonForm() {
  $('p-id').value = '';
  $('p-name').value = '';
  $('p-end').value = '';
  $('p-join').value = toISODate(new Date());
  $('p-form-title').textContent = 'Tambah orang';
  $('p-cancel').classList.add('hidden');
}

async function savePerson(e) {
  e.preventDefault();
  const payload = {
    name: $('p-name').value.trim(),
    position_id: Number($('p-position').value),
    join_date: $('p-join').value,
    end_date: $('p-end').value || null,
  };
  if (!payload.name || !payload.position_id || !payload.join_date) {
    return showToast('Lengkapi data dulu');
  }
  const id = $('p-id').value;
  const { error } = id
    ? await db.from('people').update(payload).eq('id', id)
    : await db.from('people').insert(payload);
  if (error) {
    console.error(error);
    return showToast('Gagal menyimpan');
  }
  showToast('Tersimpan');
  people = await getPeople();
  renderPeople();
  resetPersonForm();
  updatePreview();
}

async function onPeopleClick(e) {
  const edit = e.target.closest('[data-edit]');
  const del = e.target.closest('[data-del]');

  if (edit) {
    const p = people.find((x) => x.id === Number(edit.dataset.edit));
    if (!p) return;
    $('p-id').value = p.id;
    $('p-name').value = p.name;
    $('p-position').value = p.position_id;
    $('p-join').value = p.join_date;
    $('p-end').value = p.end_date || '';
    $('p-form-title').textContent = 'Edit orang';
    $('p-cancel').classList.remove('hidden');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  if (del) {
    if (!confirm('Hapus orang ini?')) return;
    const { error } = await db.from('people').delete().eq('id', del.dataset.del);
    if (error) {
      showToast('Tidak bisa dihapus karena sudah punya data sales. Isi tanggal keluar saja.');
      return;
    }
    people = await getPeople();
    renderPeople();
    updatePreview();
  }
}

/* ---------- Data sales ---------- */
async function loadSales() {
  const ym = $('s-month').value;
  if (!ym) return;
  const { data, error } = await db.from('sales_entries').select('*')
    .gte('sale_date', monthStart(ym)).lte('sale_date', monthEnd(ym))
    .order('sale_date', { ascending: false }).order('id', { ascending: false })
    .limit(500);
  if (error) {
    console.error(error);
    return showToast('Gagal memuat data sales');
  }
  if (!data.length) {
    $('s-list').innerHTML = '<div class="empty">Belum ada data di bulan ini.</div>';
    return;
  }
  const names = Object.fromEntries(people.map((p) => [p.id, p.name]));
  $('s-list').innerHTML = `
    <table>
      <thead>
        <tr><th>Tanggal</th><th>Nama</th><th>Jenis</th><th>Produk</th><th class="num">Nominal</th><th></th></tr>
      </thead>
      <tbody>
        ${data.map((r) => `
          <tr>
            <td>${fmtDate(r.sale_date)}</td>
            <td>${escapeHtml(names[r.person_id] || '-')}</td>
            <td>${r.is_promo ? '<span class="badge promo">Promo</span>' : '<span class="badge">Reguler</span>'}</td>
            <td>${r.is_promo ? escapeHtml((r.product || '-') + (r.qty ? ' × ' + r.qty : '')) : '-'}</td>
            <td class="num">${rupiah(r.amount)}</td>
            <td>
              <div class="actions">
                <button class="btn ghost small" data-edit="${r.id}" data-amount="${r.amount}">Edit</button>
                <button class="btn ghost small" data-del="${r.id}">Hapus</button>
              </div>
            </td>
          </tr>`).join('')}
      </tbody>
    </table>`;
}

async function onSalesClick(e) {
  const edit = e.target.closest('[data-edit]');
  const del = e.target.closest('[data-del]');

  if (edit) {
    const v = prompt('Nominal baru (Rp):', edit.dataset.amount);
    if (v === null) return;
    const amount = parseMoney(v);
    if (!amount) return showToast('Nominal tidak valid');
    const { error } = await db.from('sales_entries').update({ amount }).eq('id', edit.dataset.edit);
    if (error) return showToast('Gagal mengubah');
    showToast('Nominal diubah');
    loadSales();
  }

  if (del) {
    if (!confirm('Hapus data sales ini?')) return;
    const { error } = await db.from('sales_entries').delete().eq('id', del.dataset.del);
    if (error) return showToast('Gagal menghapus');
    showToast('Data dihapus');
    loadSales();
  }
}

init();
/* ===== Koreksi data sales =====
   Tempel di PALING BAWAH js/admin.js (setelah baris init();). Jangan hapus isi lama.
   Fungsi loadSales dan onSalesClick di bawah ini menggantikan yang lama
   (JavaScript memakai deklarasi yang paling bawah). */

let salesRows = [];
let editIsPromo = false;

/* ---------- Tampilan tab Data Sales: filter nama dan tanggal ---------- */
function enhanceSalesTab() {
  if ($('s-person')) return;
  const toolbar = $('s-month').closest('.toolbar');
  toolbar.insertAdjacentHTML('beforeend', `
    <div class="field">
      <label for="s-person">Nama</label>
      <select id="s-person"><option value="">Semua orang</option></select>
    </div>
    <div class="field">
      <label for="s-day">Tanggal (opsional)</label>
      <input type="date" id="s-day">
    </div>
    <button class="btn ghost" id="s-reset" type="button">Reset filter</button>`);
  $('s-list').insertAdjacentHTML('beforebegin', '<p class="note" id="s-summary"></p>');

  $('s-person').addEventListener('change', renderSalesList);
  $('s-day').addEventListener('change', renderSalesList);
  $('s-reset').addEventListener('click', () => {
    $('s-person').value = '';
    $('s-day').value = '';
    renderSalesList();
  });
}

function fillSalesPersonSelect() {
  const sel = $('s-person');
  if (!sel) return;
  const current = sel.value;
  const sorted = [...people].sort((a, b) => a.name.localeCompare(b.name));
  sel.innerHTML = '<option value="">Semua orang</option>'
    + sorted.map((p) => `<option value="${p.id}">${escapeHtml(p.name)}</option>`).join('');
  sel.value = current;
}

async function loadSales() {
  const ym = $('s-month').value;
  if (!ym) return;
  const { data, error } = await db.from('sales_entries').select('*')
    .gte('sale_date', monthStart(ym)).lte('sale_date', monthEnd(ym))
    .order('sale_date', { ascending: false }).order('id', { ascending: false })
    .limit(1000);
  if (error) {
    console.error(error);
    return showToast('Gagal memuat data sales');
  }
  salesRows = data;
  fillSalesPersonSelect();
  renderSalesList();
}

function renderSalesList() {
  const personId = $('s-person') ? $('s-person').value : '';
  const day = $('s-day') ? $('s-day').value : '';
  const rows = salesRows.filter((r) =>
    (!personId || String(r.person_id) === personId) && (!day || r.sale_date === day)
  );

  const total = rows.reduce((a, r) => a + Number(r.amount), 0);
  const promo = rows.filter((r) => r.is_promo).reduce((a, r) => a + Number(r.amount), 0);
  if ($('s-summary')) {
    $('s-summary').textContent = rows.length
      ? `${rows.length} data · Total ${rupiah(total)} (reguler ${rupiah(total - promo)} · promo ${rupiah(promo)})`
      : '';
  }

  if (!rows.length) {
    $('s-list').innerHTML = '<div class="empty">Tidak ada data untuk filter ini.</div>';
    return;
  }

  const names = Object.fromEntries(people.map((p) => [p.id, p.name]));
  const fmtTime = (iso) => new Date(iso).toLocaleString('id-ID', {
    day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit',
  });

  $('s-list').innerHTML = `
    <table>
      <thead>
        <tr><th>Tanggal</th><th>Nama</th><th>Jenis</th><th>Produk</th><th class="num">Nominal</th><th>Diinput</th><th></th></tr>
      </thead>
      <tbody>
        ${rows.map((r) => `
          <tr>
            <td>${fmtDate(r.sale_date)}</td>
            <td>${escapeHtml(names[r.person_id] || '-')}</td>
            <td>${r.is_promo ? '<span class="badge promo">Promo</span>' : '<span class="badge">Reguler</span>'}</td>
            <td>${r.is_promo ? escapeHtml((r.product || '-') + (r.qty ? ' × ' + r.qty : '')) : '-'}</td>
            <td class="num">${rupiah(r.amount)}</td>
            <td class="muted">${r.created_at ? fmtTime(r.created_at) : '-'}</td>
            <td>
              <div class="actions">
                <button class="btn ghost small" data-edit="${r.id}">Koreksi</button>
                <button class="btn ghost small" data-del="${r.id}">Hapus</button>
              </div>
            </td>
          </tr>`).join('')}
      </tbody>
    </table>`;
}

async function onSalesClick(e) {
  const edit = e.target.closest('[data-edit]');
  const del = e.target.closest('[data-del]');

  if (edit) openSalesEditor(edit.dataset.edit);

  if (del) {
    if (!confirm('Hapus data sales ini? Tindakan ini tidak bisa dibatalkan.')) return;
    const { data, error } = await db.from('sales_entries').delete().eq('id', del.dataset.del).select();
    if (error || !data || !data.length) {
      console.error(error);
      return showToast('Gagal menghapus. Coba login ulang.');
    }
    showToast('Data dihapus');
    loadSales();
  }
}

/* ---------- Form koreksi (popup) ---------- */
function ensureSalesModal() {
  if ($('sales-modal')) return;
  document.body.insertAdjacentHTML('beforeend', `
    <div class="modal hidden" id="sales-modal" role="dialog" aria-modal="true" aria-labelledby="sm-title">
      <div class="modal-box">
        <h2 id="sm-title">Koreksi data sales</h2>
        <p class="note" id="sm-meta"></p>
        <form id="sales-edit-form">
          <input type="hidden" id="sm-id">
          <div class="row">
            <div class="field">
              <label for="sm-date">Tanggal</label>
              <input type="date" id="sm-date" required>
            </div>
            <div class="field">
              <label for="sm-person">Nama</label>
              <select id="sm-person" required></select>
            </div>
          </div>
          <div class="field">
            <label>Jenis penjualan</label>
            <div class="seg">
              <button type="button" id="sm-reg">Reguler</button>
              <button type="button" id="sm-promo">Promo</button>
            </div>
          </div>
          <div id="sm-promo-fields" class="hidden">
            <div class="row">
              <div class="field">
                <label for="sm-product">Produk</label>
                <input id="sm-product">
              </div>
              <div class="field">
                <label for="sm-qty">Jumlah unit</label>
                <input id="sm-qty" type="number" min="1" inputmode="numeric">
              </div>
            </div>
          </div>
          <div class="field">
            <label for="sm-amount">Total transaksi (Rp)</label>
            <input id="sm-amount" inputmode="numeric" required>
          </div>
          <div class="actions">
            <button class="btn ghost" type="button" id="sm-cancel">Batal</button>
            <button class="btn" type="submit" id="sm-save">Simpan koreksi</button>
          </div>
        </form>
      </div>
    </div>`);

  bindMoneyInput($('sm-amount'));
  $('sm-reg').addEventListener('click', () => setEditType(false));
  $('sm-promo').addEventListener('click', () => setEditType(true));
  $('sm-cancel').addEventListener('click', closeSalesModal);
  $('sales-modal').addEventListener('click', (ev) => {
    if (ev.target.id === 'sales-modal') closeSalesModal();
  });
  document.addEventListener('keydown', (ev) => {
    if (ev.key === 'Escape') closeSalesModal();
  });
  $('sales-edit-form').addEventListener('submit', saveSalesEdit);
}

function setEditType(promo) {
  editIsPromo = promo;
  $('sm-reg').classList.toggle('active', !promo);
  $('sm-promo').classList.toggle('active', promo);
  $('sm-promo').classList.toggle('promo', promo);
  $('sm-promo-fields').classList.toggle('hidden', !promo);
}

function openSalesEditor(id) {
  const r = salesRows.find((x) => String(x.id) === String(id));
  if (!r) return;
  ensureSalesModal();

  const sorted = [...people].sort((a, b) => a.name.localeCompare(b.name));
  $('sm-person').innerHTML = sorted.map((p) =>
    `<option value="${p.id}">${escapeHtml(p.name)}</option>`
  ).join('');

  $('sm-id').value = r.id;
  $('sm-date').value = r.sale_date;
  $('sm-person').value = r.person_id;
  $('sm-amount').value = formatNumber(r.amount);
  $('sm-product').value = r.product || '';
  $('sm-qty').value = r.qty || '';
  setEditType(!!r.is_promo);

  $('sm-meta').textContent = r.created_at
    ? 'Diinput pada ' + new Date(r.created_at).toLocaleString('id-ID', { dateStyle: 'medium', timeStyle: 'short' })
    : '';
  $('sales-modal').classList.remove('hidden');
}

function closeSalesModal() {
  const m = $('sales-modal');
  if (m) m.classList.add('hidden');
}

async function saveSalesEdit(e) {
  e.preventDefault();
  const amount = parseMoney($('sm-amount').value);
  if (!amount) return showToast('Isi total transaksi');

  const payload = {
    sale_date: $('sm-date').value,
    person_id: Number($('sm-person').value),
    amount,
    is_promo: editIsPromo,
    product: editIsPromo ? ($('sm-product').value.trim() || null) : null,
    qty: editIsPromo ? (Number($('sm-qty').value) || null) : null,
  };

  $('sm-save').disabled = true;
  const { data, error } = await db.from('sales_entries')
    .update(payload).eq('id', $('sm-id').value).select();
  $('sm-save').disabled = false;

  if (error || !data || !data.length) {
    console.error(error);
    return showToast('Gagal menyimpan. Coba login ulang.');
  }
  closeSalesModal();
  showToast('Koreksi tersimpan');
  loadSales();
}

enhanceSalesTab();
