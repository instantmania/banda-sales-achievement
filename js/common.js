/* BANDA SALES ACHIEVEMENT - fungsi bersama (versi lengkap) */

/* ---------- Dasar ---------- */
const $ = (id) => document.getElementById(id);
const pad = (n) => String(n).padStart(2, '0');
const rupiah = (n) => 'Rp ' + Math.round(Number(n || 0)).toLocaleString('id-ID');
const formatNumber = (n) => Math.round(Number(n || 0)).toLocaleString('id-ID');
const parseMoney = (s) => Number(String(s || '').replace(/\D/g, '')) || 0;
const pct = (a, b) => (b > 0 ? (a / b) * 100 : 0);
const fmtPct = (n) => (Math.round(n * 10) / 10).toLocaleString('id-ID') + '%';
const signedRp = (n) => (n >= 0 ? '+' : '-') + rupiah(Math.abs(n));

function compactRp(n) {
  n = Number(n || 0);
  const f = (v, u) => (Math.round(v * 10) / 10).toLocaleString('id-ID') + ' ' + u;
  if (Math.abs(n) >= 1e9) return f(n / 1e9, 'M');
  if (Math.abs(n) >= 1e6) return f(n / 1e6, 'jt');
  if (Math.abs(n) >= 1e3) return f(n / 1e3, 'rb');
  return String(Math.round(n));
}

function escapeHtml(s) {
  return String(s ?? '').replace(/[&<>"']/g, (c) => (
    { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]
  ));
}

/* ---------- Tanggal ---------- */
const toISODate = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const todayISO = () => toISODate(new Date());
const parseISO = (iso) => {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(y, m - 1, d);
};
const addDays = (iso, n) => {
  const d = parseISO(iso);
  d.setDate(d.getDate() + n);
  return toISODate(d);
};
const diffDays = (a, b) => Math.round((parseISO(b) - parseISO(a)) / 86400000); // b - a
// Awal minggu = Senin
const weekStart = (iso) => {
  const d = parseISO(iso);
  d.setDate(d.getDate() - ((d.getDay() + 6) % 7));
  return toISODate(d);
};
const monthStart = (ym) => `${ym}-01`;
function monthEnd(ym) {
  const [y, m] = ym.split('-').map(Number);
  return toISODate(new Date(y, m, 0));
}
function daysInMonth(ym) {
  const [y, m] = ym.split('-').map(Number);
  return new Date(y, m, 0).getDate();
}
function currentYM() {
  const d = new Date();
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}`;
}
function addMonths(ym, n) {
  const [y, m] = ym.split('-').map(Number);
  const d = new Date(y, m - 1 + n, 1);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}`;
}
function monthLabel(ym) {
  const [y, m] = ym.split('-').map(Number);
  return new Date(y, m - 1, 1).toLocaleDateString('id-ID', { month: 'long', year: 'numeric' });
}
function dateLabel(iso) {
  return parseISO(iso).toLocaleDateString('id-ID', {
    weekday: 'long', day: 'numeric', month: 'long', year: 'numeric',
  });
}
const shortDate = (iso) => parseISO(iso).toLocaleDateString('id-ID', { day: 'numeric', month: 'short' });
const fmtDate = (iso) => (iso ? iso.split('-').reverse().join('/') : '-');

/* ---------- Perubahan naik/turun ---------- */
function deltaHTML(cur, prev) {
  if (!prev) return cur ? '<span class="delta up">baru</span>' : '<span class="delta flat">-</span>';
  const d = cur - prev;
  if (d === 0) return '<span class="delta flat">0%</span>';
  const p = (d / prev) * 100;
  return `<span class="delta ${d > 0 ? 'up' : 'down'}">${d > 0 ? '▲' : '▼'} ${fmtPct(Math.abs(p))}</span>`;
}

/* ---------- Bar kecil ---------- */
function barHTML(p) {
  const w = Math.max(0, Math.min(p, 100));
  return `<div class="bar"><span style="width:${w}%"></span></div>`;
}

/* ---------- Avatar ----------
   Foto disimpan di GitHub: img/avatars/<nama>.jpg  (huruf kecil, spasi jadi tanda -)
   Contoh: "AJI" -> img/avatars/aji.jpg, "Siti Nur" -> img/avatars/siti-nur.jpg
   Kalau foto tidak ada, tampil huruf pertama nama. */
const AVATAR_EXTS = ['jpg', 'jpeg', 'png', 'webp'];

function slugify(name) {
  return String(name || '')
    .toLowerCase()
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

function avatarHTML(name, size = 'md') {
  const slug = slugify(name);
  const ini = escapeHtml(String(name || '?').trim().charAt(0).toUpperCase());
  return `<span class="avatar ${size}"><span class="ini">${ini}</span>`
    + `<img src="img/avatars/${slug}.${AVATAR_EXTS[0]}" data-slug="${slug}" data-i="0" alt="" loading="lazy" `
    + `onerror="avatarNext(this)" onload="this.classList.add('ok')"></span>`;
}

function avatarNext(img) {
  const i = Number(img.dataset.i) + 1;
  if (i >= AVATAR_EXTS.length) { img.remove(); return; }
  img.dataset.i = i;
  img.src = `img/avatars/${img.dataset.slug}.${AVATAR_EXTS[i]}`;
}

/* ---------- Navigasi bawah ---------- */
function renderNav(active) {
  const ico = (d) => `<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;

  const links = [
    {
      key: 'dashboard', href: 'index.html', label: 'Dashboard',
      icon: ico('<rect x="3" y="3" width="7" height="9" rx="1.5"/><rect x="14" y="3" width="7" height="5" rx="1.5"/><rect x="14" y="12" width="7" height="9" rx="1.5"/><rect x="3" y="16" width="7" height="5" rx="1.5"/>'),
    },
    {
      key: 'compare', href: 'compare.html', label: 'Compare',
      icon: ico('<path d="M5 20V11"/><path d="M12 20V4"/><path d="M19 20v-6"/><path d="M3 20h18"/>'),
    },
    {
      key: 'input', href: 'input.html', label: 'Input',
      icon: ico('<circle cx="12" cy="12" r="9.5"/><path d="M8 12h8"/><path d="M12 8v8"/>'),
    },
    {
      key: 'history', href: 'history.html', label: 'History',
      icon: ico('<path d="M3 12a9 9 0 1 0 3-6.7L3 8"/><path d="M3 3v5h5"/><path d="M12 7v5l3.5 2"/>'),
    },
    {
      key: 'admin', href: 'admin.html', label: 'Admin',
      icon: ico('<path d="M12 2.5 4.5 5.5v5.8c0 4.7 3.2 8.7 7.5 10.2 4.3-1.5 7.5-5.5 7.5-10.2V5.5L12 2.5z"/><path d="m9 12 2 2 4-4"/>'),
    },
  ];

  document.getElementById('nav').innerHTML = `
    <div class="header-inner">
      <a class="brand" href="index.html"><span class="brand-dot"></span>BANDA SALES ACHIEVEMENT</a>
    </div>`;

  let bn = document.getElementById('bottom-nav');
  if (!bn) {
    bn = document.createElement('nav');
    bn.id = 'bottom-nav';
    bn.className = 'bottom-nav';
    bn.setAttribute('aria-label', 'Menu utama');
    document.body.appendChild(bn);
  }
  bn.innerHTML = links.map((l) => `
    <a href="${l.href}" class="${l.key === active ? 'active' : ''}" ${l.key === active ? 'aria-current="page"' : ''}>
      <span class="ico">${l.icon}</span>
      <span class="lbl" data-nav="${l.key}">${l.label}</span>
    </a>`).join('');

  // Setelah login, label "Admin" diganti nama akun
  db.auth.getSession().then(({ data }) => {
    const u = data.session && data.session.user;
    if (u) setNavName((u.user_metadata && u.user_metadata.name) || u.email.split('@')[0]);
  });
}

function setNavName(name) {
  const el = document.querySelector('[data-nav="admin"]');
  if (el) el.textContent = name;
}

/* ---------- Notifikasi & input nominal ---------- */
function showToast(msg) {
  let t = document.getElementById('toast');
  if (!t) {
    t = document.createElement('div');
    t.id = 'toast';
    document.body.appendChild(t);
  }
  t.textContent = msg;
  t.classList.add('show');
  setTimeout(() => t.classList.remove('show'), 2800);
}

// Input nominal otomatis berformat 1.500.000
function bindMoneyInput(el) {
  el.addEventListener('input', () => {
    const n = parseMoney(el.value);
    el.value = n ? formatNumber(n) : '';
  });
}

/* ---------- Data dari Supabase ---------- */
// Ambil semua baris (otomatis per 1000 baris). build() harus membuat query baru.
async function fetchAll(build) {
  const all = [];
  const size = 1000;
  for (let start = 0; ; start += size) {
    const { data, error } = await build().range(start, start + size - 1);
    if (error) throw error;
    all.push(...data);
    if (data.length < size) break;
  }
  return all;
}

async function getPositions() {
  const { data, error } = await db.from('positions').select('*').order('id');
  if (error) throw error;
  return data;
}

async function getPeople() {
  const { data, error } = await db.from('people').select('*').order('name');
  if (error) throw error;
  return data;
}

async function getPromos() {
  const { data, error } = await db.from('promos').select('*')
    .order('start_date', { ascending: false }).order('id', { ascending: false });
  if (error) throw error;
  return data;
}

const getSalesRange = (from, to) => fetchAll(() =>
  db.from('sales_entries').select('*')
    .gte('sale_date', from).lte('sale_date', to).order('sale_date').order('id'));

const getPromoSalesRange = (from, to) => fetchAll(() =>
  db.from('promo_sales').select('*')
    .gte('sale_date', from).lte('sale_date', to).order('sale_date').order('id'));

/* ---------- Aturan umum ---------- */
// Orang aktif pada tanggal tertentu / pada bulan tertentu
const isActiveOn = (p, date) => p.join_date <= date && (!p.end_date || p.end_date >= date);
const isActiveInMonth = (p, ym) =>
  p.join_date <= monthEnd(ym) && (!p.end_date || p.end_date >= monthStart(ym));

// Status promo: 'aktif' | 'belum' | 'berakhir'
function promoStatus(p, date = todayISO()) {
  if (date < p.start_date) return 'belum';
  if (date > p.end_date) return 'berakhir';
  return 'aktif';
}

/* ---------- Peran akun (admin / deploy) ----------
   null = pengunjung biasa (belum login).
   Akun yang login tapi belum punya catatan peran dianggap admin. */
async function getRole() {
  try {
    const { data } = await db.auth.getSession();
    if (!data || !data.session) return null;
    const { data: row, error } = await db.from('staff_roles').select('role')
      .eq('user_id', data.session.user.id).maybeSingle();
    if (error || !row) return 'admin';
    return row.role;
  } catch (e) {
    return null;
  }
}
