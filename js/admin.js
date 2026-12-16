let positions = [];
let people = [];
let promos = [];
let salesMode = 'sales'; // 'sales' | 'promo'
let salesRows = [];
const TABS = ['target', 'people', 'promo', 'sales', 'export', 'accounts'];
let myRole = null; // 'deploy' | 'admin'
let myId = null;

async function init() {
  renderNav('admin');
  bindMoneyInput($('t-total'));
  bindMoneyInput($('es-amount'));
  $('t-month').value = currentYM();
  $('s-month').value = currentYM();
  $('p-join').value = todayISO();
  $('pr-start').value = todayISO();

  $('login-form').addEventListener('submit', login);
  $('logout').addEventListener('click', logout);
  document.querySelectorAll('.tab').forEach((t) =>
    t.addEventListener('click', () => switchTab(t.dataset.tab))
  );

  // Target
  $('t-month').addEventListener('change', loadTargetMonth);
  $('t-total').addEventListener('input', updatePreview);
  $('t-save').addEventListener('click', saveTarget);

  // Orang & posisi
  $('person-form').addEventListener('submit', savePerson);
  $('p-cancel').addEventListener('click', resetPersonForm);
  $('pos-form').addEventListener('submit', addPosition);
  $('pos-list').addEventListener('click', onPositionClick);
  $('people-list').addEventListener('click', onPeopleClick);

  // Promo
  $('promo-form').addEventListener('submit', savePromo);
  $('pr-cancel').addEventListener('click', resetPromoForm);
  $('promo-list').addEventListener('click', onPromoClick);

  // Data sales
  $('s-mode-sales').addEventListener('click', () => setSalesMode('sales'));
  $('s-mode-promo').addEventListener('click', () => setSalesMode('promo'));
  $('s-month').addEventListener('change', loadSalesTab);
  $('s-person').addEventListener('change', renderSalesList);
  $('s-day').addEventListener('change', renderSalesList);
  $('s-reset').addEventListener('click', () => {
    $('s-person').value = '';
    $('s-day').value = '';
    renderSalesList();
  });
  $('s-list').addEventListener('click', onSalesClick);

  // Popup koreksi
  document.querySelectorAll('[data-close]').forEach((b) => b.addEventListener('click', closeModals));
  document.querySelectorAll('.modal').forEach((m) =>
    m.addEventListener('click', (e) => { if (e.target === m) closeModals(); })
  );
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeModals(); });
  $('es-form').addEventListener('submit', saveSalesEdit);
  $('ep-form').addEventListener('submit', savePromoEdit);

  // Akun (khusus deploy)
  $('acc-form').addEventListener('submit', createAccount);
  $('acc-list').addEventListener('click', onAccountClick);
  $('rs-form').addEventListener('submit', saveReset);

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

  myRole = await getRole();
  const sess = await db.auth.getSession();
  myId = sess.data && sess.data.session ? sess.data.session.user.id : null;
  $('role-info').textContent = myRole === 'deploy' ? 'Masuk sebagai akun deploy.' : 'Masuk sebagai admin.';
  document.querySelector('[data-tab="accounts"]').classList.toggle('hidden', myRole !== 'deploy');

  try {
    positions = await getPositions();
    people = await getPeople();
    promos = await getPromos();
  } catch (e) {
    console.error(e);
    showToast('Gagal memuat data');
    return;
  }
  renderPositions();
  renderPeople();
  await loadTargetMonth();
  await loadPromoTab();
  await loadSalesTab();
  initExportTab(people, positions);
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
  myRole = null;
  myId = null;
  showLogin();
}

function switchTab(name) {
  document.querySelectorAll('.tab').forEach((t) =>
    t.classList.toggle('active', t.dataset.tab === name)
  );
  TABS.forEach((n) => $('tab-' + n).classList.toggle('hidden', n !== name));
  if (name === 'accounts' && myRole === 'deploy') loadAccounts();
}

/* ======================= TARGET BULANAN ======================= */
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
  const total = parseMoney($('t-total').value);

  const shares = {};
  $('t-shares').querySelectorAll('input').forEach((i) => {
    shares[i.dataset.pos] = Number(i.value) || 0;
  });

  // Orang yang aktif pada bulan tersebut (berdasarkan tanggal bergabung/keluar)
  const active = people.filter((p) => isActiveInMonth(p, ym));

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

/* ======================= POSISI ======================= */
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

/* ======================= ORANG ======================= */
function renderPeople() {
  const order = (id) => positions.findIndex((p) => p.id === id);
  const list = [...people].sort((a, b) =>
    order(a.position_id) - order(b.position_id) || a.name.localeCompare(b.name)
  );
  const today = todayISO();

  if (!list.length) {
    $('people-list').innerHTML = '<div class="empty">Belum ada orang. Tambahkan lewat form di atas.</div>';
    return;
  }

  $('people-list').innerHTML = `
    <table>
      <thead>
        <tr><th>Nama</th><th>Posisi</th><th>Bergabung</th><th>Keluar</th><th>Status</th><th>File foto</th><th></th></tr>
      </thead>
      <tbody>
        ${list.map((p) => {
          const pos = positions.find((x) => x.id === p.position_id);
          const aktif = isActiveOn(p, today);
          return `
            <tr>
              <td><div class="who">${avatarHTML(p.name, 'sm')}<span>${escapeHtml(p.name)}</span></div></td>
              <td><span class="badge">${escapeHtml(pos ? pos.name : '-')}</span></td>
              <td>${fmtDate(p.join_date)}</td>
              <td>${fmtDate(p.end_date)}</td>
              <td>${aktif ? 'Aktif' : '<span class="muted">Tidak aktif</span>'}</td>
              <td class="muted">${escapeHtml(slugify(p.name))}.jpg</td>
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
  $('p-join').value = todayISO();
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
  fillSalesPersonSelect();
  initExportTab(people, positions);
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
    fillSalesPersonSelect();
    initExportTab(people, positions);
  }
}

/* ======================= PROMO ======================= */
async function loadPromoTab() {
  try {
    promos = await getPromos();
    const rows = await fetchAll(() => db.from('promo_sales').select('promo_id,qty').order('id'));
    const sold = {};
    rows.forEach((r) => { sold[r.promo_id] = (sold[r.promo_id] || 0) + Number(r.qty); });
    renderPromos(sold);
  } catch (e) {
    console.error(e);
    showToast('Gagal memuat promo');
  }
}

function renderPromos(sold) {
  if (!promos.length) {
    $('promo-list').innerHTML = '<div class="empty">Belum ada produk promo.</div>';
    return;
  }
  const label = { aktif: 'Aktif', belum: 'Belum mulai', berakhir: 'Berakhir' };
  $('promo-list').innerHTML = `
    <table>
      <thead>
        <tr><th>Produk</th><th>Berlaku</th><th>Status</th><th class="num">Terjual</th><th class="num">Target</th><th></th></tr>
      </thead>
      <tbody>
        ${promos.map((p) => {
          const st = promoStatus(p);
          return `
            <tr>
              <td>${escapeHtml(p.product_name)}</td>
              <td>${fmtDate(p.start_date)} - ${fmtDate(p.end_date)}</td>
              <td><span class="badge ${st === 'aktif' ? 'promo' : 'off'}">${label[st]}</span></td>
              <td class="num">${formatNumber(sold[p.id] || 0)} pcs</td>
              <td class="num">${p.target_qty ? formatNumber(p.target_qty) + ' pcs' : '-'}</td>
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

function resetPromoForm() {
  $('pr-id').value = '';
  $('pr-name').value = '';
  $('pr-target').value = '';
  $('pr-start').value = todayISO();
  $('pr-end').value = '';
  $('pr-form-title').textContent = 'Tambah produk promo';
  $('pr-cancel').classList.add('hidden');
}

async function savePromo(e) {
  e.preventDefault();
  const name = $('pr-name').value.trim();
  const start = $('pr-start').value;
  const end = $('pr-end').value;
  const target = Math.floor(Number($('pr-target').value)) || null;

  if (!name || !start || !end) return showToast('Lengkapi nama dan masa berlaku');
  if (end < start) return showToast('Tanggal berakhir harus sama atau setelah tanggal mulai');

  const payload = { product_name: name, start_date: start, end_date: end, target_qty: target };
  const id = $('pr-id').value;
  const { error } = id
    ? await db.from('promos').update(payload).eq('id', id)
    : await db.from('promos').insert(payload);
  if (error) {
    console.error(error);
    return showToast('Gagal menyimpan promo');
  }
  showToast('Promo tersimpan');
  resetPromoForm();
  await loadPromoTab();
}

async function onPromoClick(e) {
  const edit = e.target.closest('[data-edit]');
  const del = e.target.closest('[data-del]');

  if (edit) {
    const p = promos.find((x) => x.id === Number(edit.dataset.edit));
    if (!p) return;
    $('pr-id').value = p.id;
    $('pr-name').value = p.product_name;
    $('pr-start').value = p.start_date;
    $('pr-end').value = p.end_date;
    $('pr-target').value = p.target_qty || '';
    $('pr-form-title').textContent = 'Edit produk promo';
    $('pr-cancel').classList.remove('hidden');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  if (del) {
    if (!confirm('Hapus produk promo ini?')) return;
    const { error } = await db.from('promos').delete().eq('id', del.dataset.del);
    if (error) {
      showToast('Tidak bisa dihapus karena sudah ada penjualannya. Ubah tanggal berakhir saja.');
      return;
    }
    showToast('Promo dihapus');
    await loadPromoTab();
  }
}

/* ======================= DATA SALES (KOREKSI) ======================= */
function setSalesMode(mode) {
  salesMode = mode;
  $('s-mode-sales').classList.toggle('active', mode === 'sales');
  $('s-mode-promo').classList.toggle('active', mode === 'promo');
  loadSalesTab();
}

function fillSalesPersonSelect() {
  const sel = $('s-person');
  const current = sel.value;
  const sorted = [...people].sort((a, b) => a.name.localeCompare(b.name));
  sel.innerHTML = '<option value="">Semua orang</option>'
    + sorted.map((p) => `<option value="${p.id}">${escapeHtml(p.name)}</option>`).join('');
  sel.value = current;
}

async function loadSalesTab() {
  const ym = $('s-month').value;
  if (!ym) return;
  const from = monthStart(ym);
  const to = monthEnd(ym);
  try {
    salesRows = salesMode === 'sales'
      ? await getSalesRange(from, to)
      : await getPromoSalesRange(from, to);
  } catch (e) {
    console.error(e);
    return showToast('Gagal memuat data');
  }
  salesRows.sort((a, b) => b.sale_date.localeCompare(a.sale_date) || b.id - a.id);
  fillSalesPersonSelect();
  renderSalesList();
}

function renderSalesList() {
  const personId = $('s-person').value;
  const day = $('s-day').value;
  const rows = salesRows.filter((r) =>
    (!personId || String(r.person_id) === personId) && (!day || r.sale_date === day)
  );

  if (!rows.length) {
    $('s-summary').textContent = '';
    $('s-list').innerHTML = '<div class="empty">Tidak ada data untuk filter ini.</div>';
    return;
  }

  const names = Object.fromEntries(people.map((p) => [p.id, p.name]));
  const promoName = Object.fromEntries(promos.map((p) => [p.id, p.product_name]));
  const fmtTime = (iso) => new Date(iso).toLocaleString('id-ID', {
    day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit',
  });
  const actions = (r) => `
    <div class="actions">
      <button class="btn ghost small" data-edit="${r.id}">Koreksi</button>
      <button class="btn ghost small" data-del="${r.id}">Hapus</button>
    </div>`;

  if (salesMode === 'sales') {
    const total = rows.reduce((a, r) => a + Number(r.amount), 0);
    $('s-summary').textContent = `${rows.length} data · Total ${rupiah(total)}`;
    $('s-list').innerHTML = `
      <table>
        <thead><tr><th>Tanggal</th><th>Nama</th><th class="num">Nominal</th><th>Diinput</th><th></th></tr></thead>
        <tbody>
          ${rows.map((r) => `
            <tr>
              <td>${fmtDate(r.sale_date)}</td>
              <td>${escapeHtml(names[r.person_id] || '-')}</td>
              <td class="num">${rupiah(r.amount)}</td>
              <td class="muted">${r.created_at ? fmtTime(r.created_at) : '-'}</td>
              <td>${actions(r)}</td>
            </tr>`).join('')}
        </tbody>
      </table>`;
  } else {
    const qty = rows.reduce((a, r) => a + Number(r.qty), 0);
    $('s-summary').textContent = `${rows.length} data · Total ${formatNumber(qty)} pcs`;
    $('s-list').innerHTML = `
      <table>
        <thead><tr><th>Tanggal</th><th>Nama</th><th>Produk promo</th><th class="num">Qty</th><th>Diinput</th><th></th></tr></thead>
        <tbody>
          ${rows.map((r) => `
            <tr>
              <td>${fmtDate(r.sale_date)}</td>
              <td>${escapeHtml(names[r.person_id] || '-')}</td>
              <td>${escapeHtml(promoName[r.promo_id] || '-')}</td>
              <td class="num">${formatNumber(r.qty)}</td>
              <td class="muted">${r.created_at ? fmtTime(r.created_at) : '-'}</td>
              <td>${actions(r)}</td>
            </tr>`).join('')}
        </tbody>
      </table>`;
  }
}

function personOptions() {
  return [...people].sort((a, b) => a.name.localeCompare(b.name))
    .map((p) => `<option value="${p.id}">${escapeHtml(p.name)}</option>`).join('');
}

const metaText = (r) => (r.created_at
  ? 'Diinput pada ' + new Date(r.created_at).toLocaleString('id-ID', { dateStyle: 'medium', timeStyle: 'short' })
  : '');

function openSalesEditor(id) {
  const r = salesRows.find((x) => String(x.id) === String(id));
  if (!r) return;
  $('es-person').innerHTML = personOptions();
  $('es-id').value = r.id;
  $('es-date').value = r.sale_date;
  $('es-person').value = r.person_id;
  $('es-amount').value = formatNumber(r.amount);
  $('es-meta').textContent = metaText(r);
  $('modal-sales').classList.remove('hidden');
}

function openPromoEditor(id) {
  const r = salesRows.find((x) => String(x.id) === String(id));
  if (!r) return;
  $('ep-person').innerHTML = personOptions();
  $('ep-promo').innerHTML = promos.map((p) =>
    `<option value="${p.id}">${escapeHtml(p.product_name)} (${fmtDate(p.start_date)} - ${fmtDate(p.end_date)})</option>`
  ).join('');
  $('ep-id').value = r.id;
  $('ep-date').value = r.sale_date;
  $('ep-person').value = r.person_id;
  $('ep-promo').value = r.promo_id;
  $('ep-qty').value = r.qty;
  $('ep-meta').textContent = metaText(r);
  $('modal-promo').classList.remove('hidden');
}

function closeModals() {
  $('modal-sales').classList.add('hidden');
  $('modal-promo').classList.add('hidden');
  $('modal-reset').classList.add('hidden');
}

async function onSalesClick(e) {
  const edit = e.target.closest('[data-edit]');
  const del = e.target.closest('[data-del]');

  if (edit) {
    if (salesMode === 'sales') openSalesEditor(edit.dataset.edit);
    else openPromoEditor(edit.dataset.edit);
  }

  if (del) {
    if (!confirm('Hapus data ini? Tindakan ini tidak bisa dibatalkan.')) return;
    const table = salesMode === 'sales' ? 'sales_entries' : 'promo_sales';
    const { data, error } = await db.from(table).delete().eq('id', del.dataset.del).select();
    if (error || !data || !data.length) {
      console.error(error);
      return showToast('Gagal menghapus. Coba login ulang.');
    }
    showToast('Data dihapus');
    loadSalesTab();
    if (salesMode === 'promo') loadPromoTab();
  }
}

async function saveSalesEdit(e) {
  e.preventDefault();
  const amount = parseMoney($('es-amount').value);
  if (!amount) return showToast('Isi total transaksi');

  const payload = {
    sale_date: $('es-date').value,
    person_id: Number($('es-person').value),
    amount,
  };
  $('es-save').disabled = true;
  const { data, error } = await db.from('sales_entries')
    .update(payload).eq('id', $('es-id').value).select();
  $('es-save').disabled = false;

  if (error || !data || !data.length) {
    console.error(error);
    return showToast('Gagal menyimpan. Coba login ulang.');
  }
  closeModals();
  showToast('Koreksi tersimpan');
  loadSalesTab();
}

async function savePromoEdit(e) {
  e.preventDefault();
  const qty = Math.floor(Number($('ep-qty').value));
  if (!qty || qty < 1) return showToast('Isi quantity');

  const payload = {
    sale_date: $('ep-date').value,
    person_id: Number($('ep-person').value),
    promo_id: Number($('ep-promo').value),
    qty,
  };
  $('ep-save').disabled = true;
  const { data, error } = await db.from('promo_sales')
    .update(payload).eq('id', $('ep-id').value).select();
  $('ep-save').disabled = false;

  if (error || !data || !data.length) {
    console.error(error);
    return showToast('Gagal menyimpan. Coba login ulang.');
  }
  closeModals();
  showToast('Koreksi tersimpan');
  loadSalesTab();
  loadPromoTab();
}

/* ======================= AKUN (KHUSUS DEPLOY) ======================= */
// Semua perubahan akun lewat fungsi server "manage-users" (kunci rahasia tidak pernah ada di web ini)
async function callManage(body) {
  const { data, error } = await db.functions.invoke('manage-users', { body });
  if (error) {
    let msg = error.message || 'Gagal menghubungi server';
    try {
      const j = await error.context.json();
      if (j && (j.error || j.message)) msg = j.error || j.message;
    } catch (e) { /* pakai pesan bawaan */ }
    throw new Error(msg);
  }
  if (data && data.error) throw new Error(data.error);
  return data;
}

async function loadAccounts() {
  try {
    const data = await callManage({ action: 'list' });
    renderAccounts(data.users || []);
  } catch (e) {
    console.error(e);
    $('acc-list').innerHTML = `<div class="warn">Gagal memuat akun: ${escapeHtml(e.message)}</div>`;
  }
}

function renderAccounts(users) {
  if (!users.length) {
    $('acc-list').innerHTML = '<div class="empty">Belum ada akun.</div>';
    return;
  }
  const fmt = (iso) => (iso ? new Date(iso).toLocaleDateString('id-ID', { day: 'numeric', month: 'short', year: 'numeric' }) : '-');
  const sorted = [...users].sort((a, b) =>
    (a.role === 'deploy' ? 0 : 1) - (b.role === 'deploy' ? 0 : 1) || String(a.email).localeCompare(String(b.email))
  );
  $('acc-list').innerHTML = `
    <table>
      <thead><tr><th>Email</th><th>Peran</th><th>Dibuat</th><th>Login terakhir</th><th></th></tr></thead>
      <tbody>
        ${sorted.map((u) => `
          <tr>
            <td>${escapeHtml(u.email)}${u.id === myId ? ' <span class="muted">(Anda)</span>' : ''}</td>
            <td><span class="badge ${u.role === 'deploy' ? 'promo' : ''}">${u.role === 'deploy' ? 'Deploy' : 'Admin'}</span></td>
            <td>${fmt(u.created_at)}</td>
            <td>${fmt(u.last_sign_in_at)}</td>
            <td>${u.role === 'deploy' ? '<span class="muted">-</span>' : `
              <div class="actions">
                <button class="btn ghost small" data-reset="${u.id}" data-email="${escapeHtml(u.email)}">Reset password</button>
                <button class="btn ghost small" data-del="${u.id}" data-email="${escapeHtml(u.email)}">Hapus</button>
              </div>`}</td>
          </tr>`).join('')}
      </tbody>
    </table>`;
}

async function createAccount(e) {
  e.preventDefault();
  const email = $('acc-email').value.trim();
  const password = $('acc-pass').value;
  if (password.length < 8) return showToast('Password minimal 8 karakter');
  $('acc-save').disabled = true;
  try {
    await callManage({ action: 'create', email, password });
    showToast('Akun admin dibuat');
    $('acc-email').value = '';
    $('acc-pass').value = '';
    loadAccounts();
  } catch (err) {
    showToast(err.message);
  } finally {
    $('acc-save').disabled = false;
  }
}

async function onAccountClick(e) {
  const rs = e.target.closest('[data-reset]');
  const del = e.target.closest('[data-del]');

  if (rs) {
    $('rs-id').value = rs.dataset.reset;
    $('rs-email').textContent = rs.dataset.email;
    $('rs-pass').value = '';
    $('modal-reset').classList.remove('hidden');
    $('rs-pass').focus();
  }

  if (del) {
    if (!confirm(`Hapus akun ${del.dataset.email}? Akun ini tidak akan bisa login lagi.`)) return;
    try {
      await callManage({ action: 'delete', id: del.dataset.del });
      showToast('Akun dihapus');
      loadAccounts();
    } catch (err) {
      showToast(err.message);
    }
  }
}

async function saveReset(e) {
  e.preventDefault();
  const password = $('rs-pass').value;
  if (password.length < 8) return showToast('Password minimal 8 karakter');
  $('rs-save').disabled = true;
  try {
    await callManage({ action: 'reset', id: $('rs-id').value, password });
    closeModals();
    showToast('Password diperbarui');
  } catch (err) {
    showToast(err.message);
  } finally {
    $('rs-save').disabled = false;
  }
}

init();
