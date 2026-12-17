<!DOCTYPE html>
<html lang="id">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>Admin | BANDA SALES ACHIEVEMENT</title>
  <link rel="preconnect" href="https://fonts.googleapis.com">
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
  <link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&display=swap" rel="stylesheet">
  <link rel="stylesheet" href="css/style.css">
</head>
<body>
  <header id="nav" class="site-header"></header>

  <main class="container">
    <!-- Login -->
    <section id="login-view" class="narrow">
      <div class="page-head">
        <div>
          <h1 class="page-title">Admin</h1>
          <p class="page-sub">Masuk untuk mengatur target dan data.</p>
        </div>
      </div>
      <form id="login-form" class="card">
        <div class="field">
          <label for="email">Email</label>
          <input type="email" id="email" required autocomplete="username">
        </div>
        <div class="field">
          <label for="password">Password</label>
          <input type="password" id="password" required autocomplete="current-password">
        </div>
        <button class="btn block" type="submit">Masuk</button>
        <p class="error" id="login-error"></p>
      </form>
    </section>

    <!-- Panel admin -->
    <section id="panel-view" class="hidden">
      <div class="page-head">
        <div>
          <h1 class="page-title" id="admin-title">Admin</h1>
          <p class="page-sub">Atur target, orang, promo, data sales, dan export.</p>
        </div>
        
      </div>

      <div class="tabs">
        <button class="tab active" data-tab="target">Target Bulanan</button>
        <button class="tab" data-tab="people">Orang &amp; Posisi</button>
        <button class="tab" data-tab="promo">Promo</button>
        <button class="tab" data-tab="sales">Data Sales</button>
        <button class="tab" data-tab="export">Export</button>
      </div>

      <!-- Tab: target -->
      <div id="tab-target" class="grid grid-2">
        <div class="card">
          <h2>Target bulanan</h2>
          <div class="field">
            <label for="t-month">Bulan</label>
            <input type="month" id="t-month">
          </div>
          <div class="field">
            <label for="t-total">Target total (Rp)</label>
            <input id="t-total" inputmode="numeric" placeholder="0">
          </div>
          <div id="t-shares"></div>
          <p class="note" id="t-percent"></p>
          <button class="btn block" id="t-save" type="button">Simpan Target</button>
          <p class="note" id="t-note" style="margin: 12px 0 0"></p>
        </div>
        <div class="card">
          <h2>Target per orang</h2>
          <div class="table-wrap" id="t-preview"></div>
          <div id="t-warn"></div>
        </div>
      </div>

      <!-- Tab: orang & posisi -->
      <div id="tab-people" class="hidden">
        <div class="grid grid-2">
          <div class="card">
            <h2 id="p-form-title">Tambah orang</h2>
            <form id="person-form">
              <input type="hidden" id="p-id">
              <div class="field">
                <label for="p-name">Nama</label>
                <input id="p-name" required>
              </div>
              <div class="field">
                <label for="p-position">Posisi</label>
                <select id="p-position"></select>
              </div>
              <div class="row">
                <div class="field">
                  <label for="p-join">Tanggal bergabung</label>
                  <input type="date" id="p-join" required>
                </div>
                <div class="field">
                  <label for="p-end">Tanggal keluar</label>
                  <input type="date" id="p-end">
                </div>
              </div>
              <div class="actions" style="justify-content: flex-start">
                <button class="btn" type="submit">Simpan</button>
                <button class="btn ghost hidden" type="button" id="p-cancel">Batal</button>
              </div>
            </form>
          </div>

          <div class="card">
            <h2>Posisi</h2>
            <div id="pos-list"></div>
            <form id="pos-form" class="row" style="margin-top: 14px">
              <input id="pos-name" placeholder="Nama posisi baru" required>
              <button class="btn" type="submit" style="flex: 0 0 auto">Tambah</button>
            </form>
          </div>
        </div>

        <div class="card section">
          <h2>Daftar orang</h2>
          <p class="note">Foto diunggah langsung ke GitHub di folder <strong>img/avatars/</strong> dengan nama file seperti kolom "File foto". Kalau foto belum ada, yang tampil huruf pertama nama.</p>
          <div class="table-wrap" id="people-list"></div>
        </div>
      </div>

      <!-- Tab: promo -->
      <div id="tab-promo" class="hidden">
        <div class="grid grid-2">
          <div class="card">
            <h2 id="pr-form-title">Tambah produk promo</h2>
            <form id="promo-form">
              <input type="hidden" id="pr-id">
              <div class="field">
                <label for="pr-name">Nama produk promo</label>
                <input id="pr-name" required placeholder="mis. Produk ABC">
              </div>
              <div class="row">
                <div class="field">
                  <label for="pr-start">Berlaku mulai</label>
                  <input type="date" id="pr-start" required>
                </div>
                <div class="field">
                  <label for="pr-end">Berlaku sampai</label>
                  <input type="date" id="pr-end" required>
                </div>
              </div>
              <div class="field">
                <label for="pr-target">Target quantity (opsional)</label>
                <input type="number" id="pr-target" min="1" inputmode="numeric" placeholder="Kosongkan jika tanpa target">
              </div>
              <div class="actions" style="justify-content: flex-start">
                <button class="btn" type="submit">Simpan</button>
                <button class="btn ghost hidden" type="button" id="pr-cancel">Batal</button>
              </div>
            </form>
          </div>
          <div class="card">
            <h2>Cara kerja promo</h2>
            <p class="note">Produk promo yang masih berlaku otomatis muncul di halaman Input, dan hilang sendiri setelah tanggal berakhir. Orang sales hanya mengisi quantity. Perpanjang promo dengan menekan Edit lalu mengubah tanggal berakhir.</p>
          </div>
        </div>

        <div class="card section">
          <h2>Daftar produk promo</h2>
          <div class="table-wrap" id="promo-list"></div>
        </div>
      </div>

      <!-- Tab: data sales -->
      <div id="tab-sales" class="hidden">
        <div class="card">
          <div class="seg" style="max-width: 300px; margin-bottom: 16px">
            <button type="button" id="s-mode-sales" class="active">Penjualan</button>
            <button type="button" id="s-mode-promo">Promo</button>
          </div>
          <div class="toolbar" style="margin-bottom: 16px">
            <div class="field">
              <label for="s-month">Bulan</label>
              <input type="month" id="s-month">
            </div>
            <div class="field">
              <label for="s-person">Nama</label>
              <select id="s-person"><option value="">Semua orang</option></select>
            </div>
            <div class="field">
              <label for="s-day">Tanggal (opsional)</label>
              <input type="date" id="s-day">
            </div>
            <button class="btn ghost" id="s-reset" type="button">Reset filter</button>
          </div>
          <p class="note" id="s-summary"></p>
          <div class="table-wrap" id="s-list"></div>
        </div>
      </div>

      <!-- Tab: export -->
      <div id="tab-export" class="hidden">
        <div class="grid grid-2">
          <div class="card">
            <h2>Pilih data</h2>
            <div class="field">
              <label>Format</label>
              <div class="seg">
                <button type="button" id="x-fmt-xlsx" class="active">Excel</button>
                <button type="button" id="x-fmt-pdf">PDF</button>
              </div>
            </div>
            <div class="field">
              <label>Periode</label>
              <div class="chips">
                <button class="btn ghost small" type="button" data-preset="today">Hari ini</button>
                <button class="btn ghost small" type="button" data-preset="week">Minggu ini</button>
                <button class="btn ghost small" type="button" data-preset="month">Bulan ini</button>
                <button class="btn ghost small" type="button" data-preset="lastmonth">Bulan lalu</button>
              </div>
              <div class="row">
                <div class="field" style="margin-bottom: 0">
                  <label for="x-from">Dari tanggal</label>
                  <input type="date" id="x-from">
                </div>
                <div class="field" style="margin-bottom: 0">
                  <label for="x-to">Sampai tanggal</label>
                  <input type="date" id="x-to">
                </div>
              </div>
            </div>
            <div class="field" style="margin-bottom: 0">
              <label for="x-person">Siapa</label>
              <select id="x-person"><option value="">Semua orang</option></select>
            </div>
          </div>

          <div class="card">
            <h2>Isi laporan</h2>
            <label class="check"><input type="checkbox" id="x-all" checked> Semua data</label>
            <label class="check"><input type="checkbox" id="x-ringkasan" checked> Ringkasan realisasi vs target</label>
            <label class="check"><input type="checkbox" id="x-harian" checked> Penjualan harian</label>
            <label class="check"><input type="checkbox" id="x-promo" checked> Penjualan produk promo</label>
            <label class="check hidden" id="x-perorang-wrap">
              <input type="checkbox" id="x-perorang" checked> PDF satu halaman per orang (lembar pencapaian dengan foto)
            </label>
            <p class="note">Excel menampilkan target periode (proporsional jumlah hari). PDF menampilkan target per hari. Foto di PDF dibuat bulat.</p>
            <button class="btn block" id="x-run" type="button">Unduh</button>
            <p class="note" id="x-status" style="margin: 12px 0 0"></p>
          </div>
        </div>
      </div>

    </section>
  </main>

  <!-- Popup koreksi penjualan -->
  <div class="modal hidden" id="modal-sales" role="dialog" aria-modal="true">
    <div class="modal-box">
      <h2>Koreksi penjualan</h2>
      <p class="note" id="es-meta"></p>
      <form id="es-form">
        <input type="hidden" id="es-id">
        <div class="row">
          <div class="field">
            <label for="es-date">Tanggal</label>
            <input type="date" id="es-date" required>
          </div>
          <div class="field">
            <label for="es-person">Nama</label>
            <select id="es-person" required></select>
          </div>
        </div>
        <div class="field">
          <label for="es-amount">Total transaksi (Rp)</label>
          <input id="es-amount" inputmode="numeric" required>
        </div>
        <div class="actions">
          <button class="btn ghost" type="button" data-close>Batal</button>
          <button class="btn" type="submit" id="es-save">Simpan koreksi</button>
        </div>
      </form>
    </div>
  </div>

  <!-- Popup koreksi promo -->
  <div class="modal hidden" id="modal-promo" role="dialog" aria-modal="true">
    <div class="modal-box">
      <h2>Koreksi penjualan promo</h2>
      <p class="note" id="ep-meta"></p>
      <form id="ep-form">
        <input type="hidden" id="ep-id">
        <div class="row">
          <div class="field">
            <label for="ep-date">Tanggal</label>
            <input type="date" id="ep-date" required>
          </div>
          <div class="field">
            <label for="ep-person">Nama</label>
            <select id="ep-person" required></select>
          </div>
        </div>
        <div class="field">
          <label for="ep-promo">Produk promo</label>
          <select id="ep-promo" required></select>
        </div>
        <div class="field">
          <label for="ep-qty">Quantity</label>
          <input id="ep-qty" type="number" min="1" inputmode="numeric" required>
        </div>
        <div class="actions">
          <button class="btn ghost" type="button" data-close>Batal</button>
          <button class="btn" type="submit" id="ep-save">Simpan koreksi</button>
        </div>
      </form>
    </div>
  </div>

  <script src="https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.45.4/dist/umd/supabase.min.js"></script>
  <script src="https://cdnjs.cloudflare.com/ajax/libs/xlsx/0.18.5/xlsx.full.min.js"></script>
  <script src="https://cdnjs.cloudflare.com/ajax/libs/jspdf/2.5.1/jspdf.umd.min.js"></script>
  <script src="https://cdnjs.cloudflare.com/ajax/libs/jspdf-autotable/3.5.31/jspdf.plugin.autotable.min.js"></script>
  <script src="js/config.js"></script>
  <script src="js/common.js"></script>
  <script src="js/export.js"></script>
  <script src="js/account.js"></script>
  <script src="js/admin.js"></script>
</body>
</html>
