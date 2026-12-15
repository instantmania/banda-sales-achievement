const pad = (n) => String(n).padStart(2, '0');

const rupiah = (n) => 'Rp ' + Math.round(Number(n || 0)).toLocaleString('id-ID');

const toISODate = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

// ym = "2026-12" -> "2026-12-01"
const monthStart = (ym) => `${ym}-01`;

// ym = "2026-12" -> "2026-12-31"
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

function monthLabel(ym) {
  const [y, m] = ym.split('-').map(Number);
  return new Date(y, m - 1, 1).toLocaleDateString('id-ID', { month: 'long', year: 'numeric' });
}

function dateLabel(iso) {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(y, m - 1, d).toLocaleDateString('id-ID', {
    weekday: 'long', day: 'numeric', month: 'long', year: 'numeric'
  });
}

function escapeHtml(s) {
  return String(s ?? '').replace(/[&<>"']/g, (c) => (
    { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]
  ));
}

function renderNav(active) {
  const links = [
    ['index.html', 'Dashboard', 'dashboard'],
    ['input.html', 'Input Sales', 'input'],
    ['history.html', 'History', 'history'],
    ['admin.html', 'Admin', 'admin'],
  ];
  document.getElementById('nav').innerHTML = `
    <div class="header-inner">
      <a class="brand" href="index.html"><span class="brand-dot"></span>BANDA SALES ACHIEVEMENT</a>
      <nav>
        ${links.map((l) => `<a href="${l[0]}" class="${l[2] === active ? 'active' : ''}">${l[1]}</a>`).join('')}
      </nav>
    </div>`;
}

function showToast(msg) {
  let t = document.getElementById('toast');
  if (!t) {
    t = document.createElement('div');
    t.id = 'toast';
    document.body.appendChild(t);
  }
  t.textContent = msg;
  t.classList.add('show');
  setTimeout(() => t.classList.remove('show'), 2600);
}

// Data yang dipakai di banyak halaman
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

/* ===== Tambahan ===== */
const $ = (id) => document.getElementById(id);

const formatNumber = (n) => Math.round(Number(n || 0)).toLocaleString('id-ID');
const parseMoney = (s) => Number(String(s || '').replace(/\D/g, '')) || 0;

// Input nominal otomatis berformat 1.500.000
function bindMoneyInput(el) {
  el.addEventListener('input', () => {
    const n = parseMoney(el.value);
    el.value = n ? formatNumber(n) : '';
  });
}

// Ambil semua sales dalam rentang tanggal (otomatis per 1000 baris)
async function getSalesRange(from, to) {
  const all = [];
  const size = 1000;
  for (let start = 0; ; start += size) {
    const { data, error } = await db.from('sales_entries').select('*')
      .gte('sale_date', from).lte('sale_date', to)
      .order('sale_date').order('id')
      .range(start, start + size - 1);
    if (error) throw error;
    all.push(...data);
    if (data.length < size) break;
  }
  return all;
}

const pct = (a, b) => (b > 0 ? (a / b) * 100 : 0);
const fmtPct = (n) => (Math.round(n * 10) / 10).toLocaleString('id-ID') + '%';

function barHTML(p) {
  const w = Math.max(0, Math.min(p, 100));
  return `<div class="bar"><span style="width:${w}%"></span></div>`;
}

function splitHTML(reg, promo) {
  const t = reg + promo;
  if (!t) return '<div class="split"></div>';
  const rp = (reg / t) * 100;
  return `<div class="split"><div class="reg" style="width:${rp}%"></div><div class="promo" style="width:${100 - rp}%"></div></div>`;
}

/* ===== Navbar ikon:=====
   Fungsi renderNav di bawah ini menggantikan renderNav yang lama
   (JavaScript memakai deklarasi yang paling bawah). */
function renderNav(active) {
  const ico = (d) => `<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;

  const links = [
    {
      key: 'dashboard', href: 'index.html', label: 'Dashboard',
      icon: ico('<rect x="3" y="3" width="7" height="9" rx="1.5"/><rect x="14" y="3" width="7" height="5" rx="1.5"/><rect x="14" y="12" width="7" height="9" rx="1.5"/><rect x="3" y="16" width="7" height="5" rx="1.5"/>'),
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

  // Header atas hanya berisi nama (tanpa menu)
  document.getElementById('nav').innerHTML = `
    <div class="header-inner">
      <a class="brand" href="index.html"><span class="brand-dot"></span>BANDA SALES ACHIEVEMENT</a>
    </div>`;

  // Navbar ikon di bawah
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
      <span class="lbl">${l.label}</span>
    </a>`).join('');
}
