/* BANDA SALES ACHIEVEMENT - fungsi bersama (versi lengkap) */

/* Ikon tab browser (file di folder img/) */
(function addIcons() {
  [
    ['icon', 'img/favicon.svg', { type: 'image/svg+xml' }],
    ['icon', 'img/icon-192.png', { type: 'image/png', sizes: '192x192' }],
    ['apple-touch-icon', 'img/apple-touch-icon.png', {}],
  ].forEach(([rel, href, attrs]) => {
    const link = document.createElement('link');
    link.rel = rel;
    link.href = href;
    Object.entries(attrs).forEach(([k, v]) => link.setAttribute(k, v));
    document.head.appendChild(link);
  });
})();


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

/* ---------- Sidebar kiri ---------- */
const svg = (d) => `<svg viewBox="0 0 24 24" width="21" height="21" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
const ICON = {
  sales: svg('<path d="M5 20V11M12 20V4M19 20v-6M3 20h18"/>'),
  leader: svg('<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20c0-3.6 2.9-6 6.5-6s6.5 2.4 6.5 6M16 5a3.5 3.5 0 0 1 0 6.5M18 14.5c2.2.8 3.5 2.7 3.5 5.5"/>'),
  minilab: svg('<path d="M7 8V3h10v5M7 17H3V8h18v9h-4M7 13h10v8H7z"/><path d="m8 20 3-3 2 2 1.5-1.5L16 19"/>'),
  tim: svg('<circle cx="9" cy="8" r="3.500"/><path d="M2.500 20c0-3.600 2.900-6 6.500-6 1.300 0 2.500.3 3.500.9M13 17l3 3 6-6"/>'),
  'a-target': svg('<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1"/>'),
  'a-people': svg('<circle cx="12" cy="8" r="4"/><path d="M4 21c0-4.400 3.600-7 8-7s8 2.600 8 7"/>'),
  'a-promo': svg('<path d="M3 12V3h9l9 9-9 9z"/><circle cx="8" cy="8" r="1.500"/>'),
  'a-sales': svg('<path d="M5 3h14v18l-3-2-2 2-2-2-2 2-2-2-3 2zM9 8h6M9 12h6"/>'),
  'a-export': svg('<path d="M12 3v12M7 10l5 5 5-5M4 17v4h16v-4"/>'),
  akun: svg('<circle cx="9" cy="8" r="3.500"/><path d="M2.500 20c0-3.600 2.900-6 6.500-6s6.500 2.400 6.500 6M19 8v6M16 11h6"/>'),
  order: svg('<path d="M9 3h6v3H9zM6 5H5v16h14V5h-1"/><path d="m9 14 2 2 4-4"/>'),
  hasil: svg('<path d="M21 12A9 9 0 1 1 12 3v9z"/><path d="M16 3.500A9 9 0 0 1 20.500 8H16z"/>'),
  chev: svg('<path d="m9 6 6 6-6 6"/>'),
  dosa: svg('<path d="M4 19.500V5a2 2 0 0 1 2-2h13v15H6a2 2 0 0 0-2 2zm0 0A2 2 0 0 0 6 21.500h13M9 8h6M9 12h4"/>'),
  rank: svg('<path d="M8 21h8M12 17v4M7 4h10v5a5 5 0 0 1-10 0zM17 5h3v2a3 3 0 0 1-3 3M7 5H4v2a3 3 0 0 0 3 3"/>'),
  ringkasan: svg('<rect x="3" y="3" width="18" height="18" rx="3"/><path d="M8 8h8M8 12h8M8 16h5"/>'),
  nilai: svg('<path d="m12 3 2.7 5.6 6.1.8-4.5 4.3 1.1 6.1L12 16.900 6.600 19.800l1.100-6.1-4.500-4.3 6.100-.8z"/>'),
  admin: svg('<path d="M12 2.5 4.5 5.5v5.8c0 4.7 3.2 8.7 7.5 10.2 4.3-1.5 7.5-5.5 7.5-10.2V5.5z"/><path d="m9 12 2 2 4-4"/>'),
  dashboard: svg('<path d="M3 3h7v9H3zM14 3h7v5h-7zM14 12h7v9h-7zM3 16h7v5H3z"/>'),
  compare: svg('<path d="M7 4v16M3 8l4-4 4 4M17 20V4M13 16l4 4 4-4"/>'),
  input: svg('<circle cx="12" cy="12" r="9.5"/><path d="M8 12h8M12 8v8"/>'),
  history: svg('<path d="M3 12a9 9 0 1 0 3-6.7L3 8M3 3v5h5M12 7v5l3.5 2"/>'),
  gear: svg('<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .34 1.87l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.7 1.7 0 0 0-1.87-.34 1.7 1.7 0 0 0-1 1.55V21a2 2 0 1 1-4 0v-.09A1.7 1.7 0 0 0 9 19.36a1.7 1.7 0 0 0-1.87.34l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.7 1.7 0 0 0 .34-1.87 1.7 1.7 0 0 0-1.55-1H3a2 2 0 1 1 0-4h.09A1.7 1.7 0 0 0 4.64 9a1.7 1.7 0 0 0-.34-1.87l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.7 1.7 0 0 0 1.87.34H9a1.7 1.7 0 0 0 1-1.55V3a2 2 0 1 1 4 0v.09a1.7 1.7 0 0 0 1 1.55 1.7 1.7 0 0 0 1.87-.34l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.7 1.7 0 0 0-.34 1.87V9a1.7 1.7 0 0 0 1.55 1H21a2 2 0 1 1 0 4h-.09a1.7 1.7 0 0 0-1.51 1z"/>'),
  login: svg('<path d="M15 3h5v18h-5M10 17l5-5-5-5M15 12H3"/>'),
  menu: svg('<path d="M4 6h16M4 12h16M4 18h16"/>'),
};

// auth: hanya tampil setelah login
const MENU = [
  { key: 'sales', label: 'Sales', items: [['dashboard', 'index.html', 'Dashboard'], ['compare', 'compare.html', 'Compare'], ['input', 'input.html', 'Input'], ['history', 'history.html', 'History']] },
  { key: 'leader', label: 'Leader', auth: true, items: [['leader', 'leader.html', 'Ringkasan'], ['nilai', 'nilai.html', 'Penilaian'], ['tim', 'tim.html', 'Nilai Tim'], ['dosa', 'dosa.html', 'Buku Dosa'], ['rank', 'rank.html', 'Performance Ranking']] },
  { key: 'minilab', label: 'Minilab', items: [['order', 'minilab.html#input', 'Input Order'], ['hasil', 'minilab.html#hasil', 'Hasil Order']] },
  { key: 'admin', label: 'Admin', auth: true, items: [['a-target', 'admin.html#target', 'Target Bulanan'], ['a-people', 'admin.html#people', 'Orang & Posisi'], ['a-promo', 'admin.html#promo', 'Promo'], ['a-sales', 'admin.html#sales', 'Data Sales'], ['a-export', 'admin.html#export', 'Export']] },
  { key: 'setting', label: 'Pengaturan', deploy: true, items: [['akun', 'pengaturan.html', 'Kelola akun'], ['akun-tambah', 'pengaturan.html#tambah', 'Tambah akun']] },
];

// Menu aktif ditentukan dari halaman dan (untuk Admin/Minilab) dari #bagian
function navKey(page) {
  if (page === 'minilab') return location.hash === '#hasil' ? 'hasil' : 'order';
  if (page === 'admin') return 'a-' + (location.hash.slice(1) || 'target');
  if (page === 'akun') return location.hash === '#tambah' ? 'akun-tambah' : 'akun';
  return page;
}

let navPage = '';

function renderNav(page) {
  navPage = page;
  const active = navKey(page);
  const current = MENU.find((m) => m.items.some((i) => i[0] === active)) || MENU[0];

  $('nav').innerHTML = `
    <div class="header-inner">
      <a class="brand" href="index.html">BANDA</a>
      <button type="button" class="sb-toggle" aria-label="Tampilkan atau sembunyikan menu">${ICON.menu}</button>
      <div class="crumb"><span class="c-group"></span><span class="c-sep">/</span><b class="c-page"></b></div>
      <div class="hd-user">
        <span class="hd-name sb-auth" id="hd-name"></span>
        <button type="button" class="hd-ava sb-auth" id="sb-ava" aria-label="Akun"></button>
        <a class="hd-login sb-guest" href="admin.html" title="Login" aria-label="Login">${ICON.login}</a>
      </div>
    </div>`;

  const back = document.createElement('div');
  back.className = 'sb-back';
  const bar = document.createElement('nav');
  bar.className = 'sb';
  bar.setAttribute('aria-label', 'Menu utama');
  bar.innerHTML = MENU.map((m) => `
    <div class="sb-group ${m === current ? 'open' : ''} ${m.auth ? 'sb-auth' : ''} ${m.deploy ? 'sb-deploy' : ''}">
      <button type="button" class="sb-head">${ICON[m.key] || ICON.gear}<span>${m.label}</span>${ICON.chev}</button>
      <div class="sb-items">${m.items.map(([key, href, label, auth]) =>
        `<a class="sb-link ${auth ? 'sb-auth' : ''}" data-key="${key}" href="${href}">${ICON[key === 'leader' ? 'ringkasan' : key === 'akun-tambah' ? 'akun' : key] || ICON[m.key] || ICON.gear}<span>${label}</span></a>`).join('')}</div>
    </div>`).join('');
  document.body.append(back, bar);

  bar.querySelectorAll('.sb-head').forEach((h) => h.addEventListener('click', () => h.parentElement.classList.toggle('open')));
  $('nav').querySelector('.sb-toggle').addEventListener('click', toggleSidebar);
  back.addEventListener('click', () => document.body.classList.remove('sb-open'));
  window.addEventListener('hashchange', syncNav);
  if (!isMobile() && localStorage.getItem('sb') === 'hidden') document.body.classList.add('sb-hidden');
  syncNav();

  db.auth.getSession().then(({ data }) => {
    if (!data.session) return;
    document.body.classList.add('logged-in');
    // Halaman Admin memanggil mountAccount() sendiri
    if (typeof mountAccount === 'function') return;
    const s = document.createElement('script');
    s.src = 'js/account.js';
    s.onload = () => mountAccount();
    document.body.appendChild(s);
  });
}

const isMobile = () => window.matchMedia('(max-width: 800px)').matches;

// Garis tiga: tampil/sembunyi. Di HP menu melayang di atas halaman.
function toggleSidebar() {
  if (isMobile()) return document.body.classList.toggle('sb-open');
  const hidden = document.body.classList.toggle('sb-hidden');
  try { localStorage.setItem('sb', hidden ? 'hidden' : 'shown'); } catch (e) { /* abaikan */ }
}

// Sorot menu aktif dan perbarui jejak (Sales / Dashboard)
function syncNav() {
  const active = navKey(navPage);
  const group = MENU.find((m) => m.items.some((i) => i[0] === active)) || MENU[0];
  const item = group.items.find((i) => i[0] === active) || group.items[0];
  document.querySelectorAll('.sb-link').forEach((l) => l.classList.toggle('active', l.dataset.key === item[0]));
  document.querySelectorAll('.sb-group').forEach((g, i) => { if (MENU[i] === group) g.classList.add('open'); });
  const crumb = $('nav').querySelector('.crumb');
  if (crumb) {
    crumb.querySelector('.c-group').textContent = group.label;
    crumb.querySelector('.c-page').textContent = item[2];
  }
  document.body.classList.remove('sb-open');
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
