let me = null;       // { id, role }
let people = [];
let positions = [];
let entries = [];
let openId = null;

async function init() {
  renderNav('dosa');
  const role = await getRole();
  if (!role) return $('n-guest').classList.remove('hidden');
  const { data } = await db.auth.getSession();
  me = { id: data.session.user.id, role };
  $('n-area').classList.remove('hidden');
  $('n-month').value = currentYM();
  $('n-month').addEventListener('change', render);
  $('n-search').addEventListener('input', render);
  $('n-list').addEventListener('click', onClick);
  $('n-list').addEventListener('change', (e) => { if (e.target.matches('[data-date]')) hint(e.target.closest('[data-id]')); });
  try {
    [people, positions] = await Promise.all([getPeople(), getPositions()]);
    await loadEntries();
  } catch (e) {
    console.error(e);
    showToast('Gagal memuat Buku Dosa: ' + e.message);
  }
}

async function loadEntries() {
  entries = await fetchAll(() => db.from('dosa_entries').select('*').order('entry_date').order('id'));
  render();
}

const dosaDate = (iso) => parseISO(iso).toLocaleDateString('id-ID', { weekday: 'short', day: 'numeric', month: 'short' });
const inMonth = (e, ym) => e.entry_date.startsWith(ym);
const canEdit = (e) => e.recorded_by === me.id || me.role === 'deploy';

function render() {
  const ym = $('n-month').value;
  if (!ym) return;
  const q = $('n-search').value.trim().toLowerCase();
  const rows = people
    .filter((p) => isActiveInMonth(p, ym) && p.name.toLowerCase().includes(q))
    .map((p) => ({ p, list: entries.filter((e) => e.person_id === p.id) }))
    .map((r) => ({ ...r, count: r.list.filter((e) => inMonth(e, ym)).length }))
    .sort((a, b) => b.count - a.count || a.p.name.localeCompare(b.p.name));

  $('n-list').innerHTML = rows.length ? rows.map(({ p, list, count }) => {
    const pos = positions.find((x) => x.id === p.position_id);
    const month = list.filter((e) => inMonth(e, ym));
    return `
      <details class="card member" data-id="${p.id}" ${p.id === openId ? 'open' : ''}>
        <summary>
          <span class="who">${avatarHTML(p.name, 'md')}<span><strong>${escapeHtml(p.name)}</strong><br><small class="muted">${escapeHtml(pos ? pos.name : '-')}</small></span></span>
          <span class="${count ? 'dosa-count on' : 'dosa-count'}">${count}</span>
        </summary>
        <div class="dosa-list">${month.length ? month.slice().reverse().map((e) => `
          <div class="dosa-item" data-entry="${e.id}">
            <div class="dosa-date">${dosaDate(e.entry_date)}</div>
            <div><div class="dosa-text">${escapeHtml(e.note)}</div><small class="muted">oleh ${escapeHtml(e.recorded_name)}</small></div>
            ${canEdit(e) ? '<div class="dosa-actions"><button type="button" class="btn ghost small" data-act="edit">Ubah</button><button type="button" class="btn ghost small" data-act="del">Hapus</button></div>' : ''}
          </div>`).join('') : '<p class="muted">Belum ada catatan di bulan ini.</p>'}
        </div>
        <p class="note">Total sepanjang waktu: ${list.length} catatan</p>
        <div class="dosa-form">
          <div class="dosa-row">
            <div class="field"><label>Tanggal kejadian</label><input type="date" data-date value="${todayISO()}"></div>
            <div class="field"><label>Catatan baru</label><input type="text" data-note maxlength="500" placeholder="Apa yang terjadi"></div>
          </div>
          <p class="note dosa-hint hidden" data-hint></p>
          <button type="button" class="btn block" data-act="add">Simpan catatan</button>
        </div>
      </details>`;
  }).join('') : '<div class="card empty">Tidak ada nama yang cocok.</div>';
  $('n-list').querySelectorAll('[data-id][open]').forEach(hint);
}

// Peringatan kalau tanggal itu sudah ada catatan (bisa jadi sudah dicatat leader lain)
function hint(box) {
  if (!box) return;
  const date = box.querySelector('[data-date]').value;
  const same = entries.filter((e) => e.person_id === Number(box.dataset.id) && e.entry_date === date);
  const el = box.querySelector('[data-hint]');
  el.classList.toggle('hidden', !same.length);
  el.textContent = same.length ? `Sudah ada ${same.length} catatan di tanggal ini (oleh ${[...new Set(same.map((e) => e.recorded_name))].join(', ')}). Cek dulu supaya tidak dobel.` : '';
}

async function onClick(e) {
  const summary = e.target.closest('summary');
  if (summary) {
    const box = summary.parentElement;
    // details membuka setelah klik; simpan id yang akan terbuka
    openId = box.open ? null : Number(box.dataset.id);
    setTimeout(() => hint(box), 0);
    return;
  }
  const b = e.target.closest('[data-act]');
  if (!b) return;
  const box = b.closest('[data-id]');
  const personId = Number(box.dataset.id);
  openId = personId;

  if (b.dataset.act === 'add') {
    const note = box.querySelector('[data-note]').value.trim();
    const date = box.querySelector('[data-date]').value;
    if (!note) return showToast('Isi catatannya dulu');
    if (!date) return showToast('Pilih tanggal kejadian');
    b.disabled = true;
    const { error } = await db.from('dosa_entries').insert({ person_id: personId, entry_date: date, note });
    b.disabled = false;
    if (error) return showToast('Gagal menyimpan: ' + error.message);
    showToast('Catatan tersimpan');
    return loadEntries();
  }

  const id = Number(b.closest('[data-entry]').dataset.entry);
  const entry = entries.find((x) => x.id === id);
  if (b.dataset.act === 'del') {
    if (!confirm('Hapus catatan ini?')) return;
    const { error } = await db.from('dosa_entries').delete().eq('id', id);
    if (error) return showToast('Gagal menghapus: ' + error.message);
  } else if (b.dataset.act === 'edit') {
    const note = prompt('Ubah catatan:', entry.note);
    if (note === null || !note.trim()) return;
    const { error } = await db.from('dosa_entries').update({ note: note.trim() }).eq('id', id);
    if (error) return showToast('Gagal mengubah: ' + error.message);
  }
  loadEntries();
}

init();
