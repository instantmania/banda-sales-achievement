/* Sumber data sesuai status login.
   Login    : data asli dari tabel.
   Tanpa login : lewat fungsi guest_* di Supabase; angkanya sudah disamarkan
   (bukan rupiah), hanya perbandingannya yang benar untuk menghitung persentase. */

const guestRows = (fn, args) => fetchAll(() => db.rpc(fn, args).order('id'));

function loadSales(login, from = null, to = null, personId = null) {
  if (!login) return guestRows('guest_sales', { p_from: from, p_to: to, p_person: personId });
  return fetchAll(() => {
    let q = db.from('sales_entries').select('*');
    if (from) q = q.gte('sale_date', from);
    if (to) q = q.lte('sale_date', to);
    if (personId) q = q.eq('person_id', personId);
    return q.order('sale_date').order('id');
  });
}

// month = 'YYYY-MM-01', kosong = semua bulan
async function loadTargets(login, month = null, personId = null) {
  let q;
  if (login) {
    q = db.from('person_targets').select('*');
    if (month) q = q.eq('month', month);
    if (personId) q = q.eq('person_id', personId);
  } else {
    q = db.rpc('guest_targets', { p_month: month, p_person: personId });
  }
  const { data, error } = await q;
  if (error) throw error;
  return data;
}

// Penjualan promo. Tanpa login tidak ada quantity.
function loadPromoSales(login, from = null, to = null, personId = null) {
  if (!login) return guestRows('guest_promo_sales', { p_from: from, p_to: to, p_person: personId });
  return fetchAll(() => {
    let q = db.from('promo_sales').select('*');
    if (from) q = q.gte('sale_date', from);
    if (to) q = q.lte('sale_date', to);
    if (personId) q = q.eq('person_id', personId);
    return q.order('sale_date').order('id');
  });
}

// Persentase capaian tiap promo (untuk pengunjung)
async function loadPromoProgress(ids) {
  const { data, error } = await db.rpc('guest_promo_progress', { p_ids: ids });
  if (error) throw error;
  return Object.fromEntries(data.map((r) => [r.promo_id, Number(r.percent)]));
}
