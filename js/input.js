let people = [];
let positions = [];
let promos = [];
let isPromo = false;

async function init() {
  renderNav('input');
  $('date').value = todayISO();
  bindMoneyInput($('amount'));

  try {
    positions = await getPositions();
    people = await getPeople();
    promos = await getPromos();
  } catch (e) {
    console.error(e);
    showToast('Gagal memuat data');
    return;
  }

  fillPersonSelect();
  fillPromoSelect();
  loadList();

  $('date').addEventListener('change', () => {
    fillPersonSelect();
    fillPromoSelect();
    loadList();
  });
  $('t-sales').addEventListener('click', () => setType(false));
  $('t-promo').addEventListener('click', () => setType(true));
  $('sales-form').addEventListener('submit', submitForm);
}

function fillPersonSelect() {
  const current = $('person').value;
  const list = people.filter((p) => isActiveOn(p, $('date').value));
  let html = '<option value="">Pilih nama…</option>';
  positions.forEach((pos) => {
    const group = list.filter((p) => p.position_id === pos.id);
    if (pos.is_sales === false || !group.length) return;
    html += `<optgroup label="${escapeHtml(pos.name)}">`
      + group.map((p) => `<option value="${p.id}">${escapeHtml(p.name)}</option>`).join('')
      + '</optgroup>';
  });
  $('person').innerHTML = html;
  if (current) $('person').value = current;
}

function fillPromoSelect() {
  const date = $('date').value;
  const current = $('promo').value;
  const active = promos.filter((p) => promoStatus(p, date) === 'aktif');
  if (!active.length) {
    $('promo').innerHTML = '<option value="">Tidak ada promo aktif</option>';
    $('promo-note').textContent = 'Belum ada produk promo yang berlaku pada tanggal ini. Admin bisa menambahkannya.';
    return;
  }
  $('promo').innerHTML = '<option value="">Pilih produk promo…</option>'
    + active.map((p) => `<option value="${p.id}">${escapeHtml(p.product_name)} (s/d ${shortDate(p.end_date)})</option>`).join('');
  $('promo-note').textContent = '';
  if (current) $('promo').value = current;
}

function setType(promo) {
  isPromo = promo;
  $('t-sales').classList.toggle('active', !promo);
  $('t-promo').classList.toggle('active', promo);
  $('t-promo').classList.toggle('promo', promo);
  $('sales-fields').classList.toggle('hidden', promo);
  $('promo-fields').classList.toggle('hidden', !promo);
}

async function submitForm(e) {
  e.preventDefault();
  const personId = Number($('person').value);
  const date = $('date').value;
  if (!personId) return showToast('Pilih nama dulu');

  let table, payload;
  if (isPromo) {
    const promoId = Number($('promo').value);
    const qty = Math.floor(Number($('qty').value));
    if (!promoId) return showToast('Pilih produk promo');
    if (!qty || qty < 1) return showToast('Isi quantity');
    table = 'promo_sales';
    payload = { promo_id: promoId, person_id: personId, sale_date: date, qty };
  } else {
    const amount = parseMoney($('amount').value);
    if (!amount) return showToast('Isi total transaksi');
    table = 'sales_entries';
    payload = { person_id: personId, sale_date: date, amount };
  }

  $('submit').disabled = true;
  const { error } = await db.from(table).insert(payload);
  $('submit').disabled = false;

  if (error) {
    console.error(error);
    return showToast(isPromo
      ? 'Gagal menyimpan. Pastikan promo masih berlaku pada tanggal itu.'
      : 'Gagal menyimpan. Coba lagi.');
  }

  showToast(isPromo ? 'Promo tersimpan' : 'Penjualan tersimpan');
  $('amount').value = '';
  $('qty').value = '';
  loadList();
}

async function loadList() {
  const date = $('date').value;
  $('list-title').textContent = 'Input ' + dateLabel(date);

  // Daftar input hanya untuk akun yang login
  if (!(await getRole())) {
    $('list').innerHTML = '<div class="empty">Daftar input hanya bisa dilihat oleh admin. Data yang kamu simpan tetap masuk.</div>';
    return;
  }

  const [s, p] = await Promise.all([
    db.from('sales_entries').select('*').eq('sale_date', date),
    db.from('promo_sales').select('*').eq('sale_date', date),
  ]);
  if (s.error || p.error) {
    console.error(s.error || p.error);
    $('list').innerHTML = '<div class="empty">Gagal memuat data.</div>';
    return;
  }

  const rows = [
    ...s.data.map((r) => ({ kind: 'sales', r })),
    ...p.data.map((r) => ({ kind: 'promo', r })),
  ].sort((a, b) => String(b.r.created_at).localeCompare(String(a.r.created_at)));

  if (!rows.length) {
    $('list').innerHTML = '<div class="empty">Belum ada input di tanggal ini.</div>';
    return;
  }

  const names = Object.fromEntries(people.map((x) => [x.id, x.name]));
  const promoName = Object.fromEntries(promos.map((x) => [x.id, x.product_name]));
  const total = s.data.reduce((a, r) => a + Number(r.amount), 0);
  const qtyTotal = p.data.reduce((a, r) => a + Number(r.qty), 0);

  $('list').innerHTML = `
    <table>
      <thead><tr><th>Nama</th><th>Jenis</th><th class="num">Nilai</th></tr></thead>
      <tbody>
        ${rows.map(({ kind, r }) => `
          <tr>
            <td><div class="who">${avatarHTML(names[r.person_id] || '-', 'sm')}<span>${escapeHtml(names[r.person_id] || '-')}</span></div></td>
            <td>${kind === 'promo'
              ? `<span class="badge promo">Promo</span> <span class="muted">${escapeHtml(promoName[r.promo_id] || '-')}</span>`
              : '<span class="badge">Penjualan</span>'}</td>
            <td class="num">${kind === 'promo' ? formatNumber(r.qty) + ' pcs' : rupiah(r.amount)}</td>
          </tr>`).join('')}
        <tr>
          <td colspan="2"><strong>Total hari ini</strong></td>
          <td class="num"><strong>${rupiah(total)}${qtyTotal ? ' · ' + formatNumber(qtyTotal) + ' pcs' : ''}</strong></td>
        </tr>
      </tbody>
    </table>`;
}

init();
