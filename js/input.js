let people = [];
let positions = [];
let isPromo = false;

async function init() {
  renderNav('input');
  $('date').value = toISODate(new Date());
  bindMoneyInput($('amount'));

  try {
    positions = await getPositions();
    people = await getPeople();
  } catch (e) {
    console.error(e);
    showToast('Gagal memuat data');
    return;
  }

  fillPersonSelect();
  loadList();

  $('date').addEventListener('change', () => {
    fillPersonSelect();
    loadList();
  });
  $('t-reg').addEventListener('click', () => setType(false));
  $('t-promo').addEventListener('click', () => setType(true));
  $('sales-form').addEventListener('submit', submitSales);
}

function activePeople(date) {
  return people.filter((p) => p.join_date <= date && (!p.end_date || p.end_date >= date));
}

function fillPersonSelect() {
  const current = $('person').value;
  const list = activePeople($('date').value);
  let html = '<option value="">Pilih nama…</option>';
  positions.forEach((pos) => {
    const group = list.filter((p) => p.position_id === pos.id);
    if (!group.length) return;
    html += `<optgroup label="${escapeHtml(pos.name)}">`
      + group.map((p) => `<option value="${p.id}">${escapeHtml(p.name)}</option>`).join('')
      + '</optgroup>';
  });
  $('person').innerHTML = html;
  if (current) $('person').value = current;
}

function setType(promo) {
  isPromo = promo;
  $('t-reg').classList.toggle('active', !promo);
  $('t-promo').classList.toggle('active', promo);
  $('t-promo').classList.toggle('promo', promo);
  $('promo-fields').classList.toggle('hidden', !promo);
}

async function submitSales(e) {
  e.preventDefault();
  const personId = Number($('person').value);
  const amount = parseMoney($('amount').value);

  if (!personId) return showToast('Pilih nama dulu');
  if (!amount) return showToast('Isi total transaksi');

  const payload = {
    person_id: personId,
    sale_date: $('date').value,
    amount,
    is_promo: isPromo,
    product: isPromo ? ($('product').value.trim() || null) : null,
    qty: isPromo ? (Number($('qty').value) || null) : null,
  };

  $('submit').disabled = true;
  const { error } = await db.from('sales_entries').insert(payload);
  $('submit').disabled = false;

  if (error) {
    console.error(error);
    return showToast('Gagal menyimpan. Coba lagi.');
  }

  showToast('Sales tersimpan');
  $('amount').value = '';
  $('product').value = '';
  $('qty').value = '';
  loadList();
}

async function loadList() {
  const date = $('date').value;
  $('list-title').textContent = 'Input ' + dateLabel(date);

  const { data, error } = await db.from('sales_entries').select('*')
    .eq('sale_date', date).order('id', { ascending: false });
  if (error) {
    console.error(error);
    $('list').innerHTML = '<div class="empty">Gagal memuat data.</div>';
    return;
  }
  if (!data.length) {
    $('list').innerHTML = '<div class="empty">Belum ada input di tanggal ini.</div>';
    return;
  }

  const names = Object.fromEntries(people.map((p) => [p.id, p.name]));
  const total = data.reduce((a, r) => a + Number(r.amount), 0);

  $('list').innerHTML = `
    <table>
      <thead><tr><th>Nama</th><th>Jenis</th><th class="num">Nominal</th></tr></thead>
      <tbody>
        ${data.map((r) => `
          <tr>
            <td>${escapeHtml(names[r.person_id] || '-')}</td>
            <td>${r.is_promo
              ? `<span class="badge promo">Promo</span>${r.product ? ' <span class="muted">' + escapeHtml(r.product) + (r.qty ? ' × ' + r.qty : '') + '</span>' : ''}`
              : '<span class="badge">Reguler</span>'}</td>
            <td class="num">${rupiah(r.amount)}</td>
          </tr>`).join('')}
        <tr>
          <td colspan="2"><strong>Total hari ini</strong></td>
          <td class="num"><strong>${rupiah(total)}</strong></td>
        </tr>
      </tbody>
    </table>`;
}

init();
