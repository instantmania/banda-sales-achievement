const TYPES = [
  ['pas_photo', 'Pas Photo', '#0e3b3b'],
  ['job_application', 'Job Application', '#c4755a'],
  ['pas_photo_profile', 'Pas Photo Profile', '#e3b25c'],
];
let people = [];
let type = TYPES[0][0];

async function init() {
  renderNav('order');
  $('o-date').value = todayISO();
  $('o-type').innerHTML = TYPES.map(([key, label]) =>
    `<button type="button" data-type="${key}" class="${key === type ? 'active' : ''}">${label}</button>`).join('');
  $('o-type').addEventListener('click', (e) => {
    const b = e.target.closest('[data-type]');
    if (!b) return;
    type = b.dataset.type;
    $('o-type').querySelectorAll('button').forEach((x) => x.classList.toggle('active', x === b));
  });

  try {
    const [positions, plist] = await Promise.all([getPositions(), getPeople()]);
    const minilab = positions.find((p) => p.name.trim().toLowerCase() === 'minilab');
    people = plist;
    const staff = minilab ? plist.filter((p) => p.position_id === minilab.id && isActiveOn(p, todayISO())) : [];
    $('o-person').innerHTML = staff.length
      ? '<option value="">Pilih nama…</option>' + staff.map((p) => `<option value="${p.id}">${escapeHtml(p.name)}</option>`).join('')
      : '<option value="">Belum ada orang berposisi Minilab</option>';
  } catch (e) {
    console.error(e);
    return showToast('Gagal memuat data');
  }

  $('o-form').addEventListener('submit', submit);
}

async function submit(e) {
  e.preventDefault();
  const person = Number($('o-person').value);
  const qty = Math.floor(Number($('o-qty').value));
  if (!person) return showToast('Pilih nama dulu');
  if (!qty || qty < 1) return showToast('Isi jumlah order');
  $('o-submit').disabled = true;
  const { error } = await db.from('minilab_orders').insert({
    person_id: person, work_date: $('o-date').value, order_type: type, qty,
  });
  $('o-submit').disabled = false;
  if (error) {
    console.error(error);
    return showToast('Gagal menyimpan. Coba lagi.');
  }
  const label = TYPES.find((t) => t[0] === type)[1];
  showToast(`Tersimpan: ${label} x ${qty}`);
  $('o-qty').value = '';
}

init();
