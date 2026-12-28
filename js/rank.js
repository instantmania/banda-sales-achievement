const RANK_DEFAULT = { w_tim: 50, w_dosa: 20, w_vote: 30, dosa_scores: [4, 3, 2, 1] };
let role = null;
let myId = null;
let cfg = RANK_DEFAULT;
let members = [];
let positions = [];
let ranked = [];
let state = { locked: false, voters: 0, leaders: 0, mine: { top_ids: [], bottom_ids: [] } };

async function init() {
  renderNav('rank');
  role = await getRole();
  if (!role) return $('n-guest').classList.remove('hidden');
  const { data } = await db.auth.getSession();
  myId = data.session.user.id;
  $('n-area').classList.remove('hidden');
  $('n-month').value = currentYM();
  $('n-month').addEventListener('change', load);
  $('r-vote').addEventListener('click', onVoteClick);
  $('r-detail').addEventListener('click', onDetailClick);
  load();
}

const one = (x, n = 2) => (x == null ? '-' : Number(x).toFixed(n).replace('.', ','));
const clamp = (v) => Math.max(1, Math.min(4, v));

async function load() {
  const ym = $('n-month').value;
  if (!ym) return;
  const ms = monthStart(ym);
  const me = monthEnd(ym);
  try {
    const [plist, pos, hist, tim, dosa, info, conf, mine, leaders, allVotes] = await Promise.all([
      getPeople(), getPositions(),
      db.from('team_history').select('*'),
      db.rpc('rank_tim_scores', { p_month: ms }),
      db.from('dosa_entries').select('person_id').gte('entry_date', ms).lte('entry_date', me),
      db.rpc('rank_vote_info', { p_month: ms }),
      db.from('rank_config').select('*').maybeSingle(),
      db.from('rank_votes').select('*').eq('month', ms).eq('voter', myId).maybeSingle(),
      db.rpc('list_leaders'),
      role === 'deploy' ? db.from('rank_votes').select('*').eq('month', ms) : Promise.resolve({ data: [] }),
    ]);
    if (hist.error || tim.error || info.error) throw hist.error || tim.error || info.error;
    positions = pos;
    cfg = conf.data || RANK_DEFAULT;

    // Anggota = orang yang berada di sebuah tim pada akhir bulan
    const ids = new Set(hist.data.filter((m) => m.start_date <= me && (!m.end_date || m.end_date >= me)).map((m) => m.person_id));
    members = plist.filter((p) => ids.has(p.id)).sort((a, b) => a.name.localeCompare(b.name));

    const dosaCount = {};
    (dosa.error ? [] : dosa.data).forEach((d) => { dosaCount[d.person_id] = (dosaCount[d.person_id] || 0) + 1; });
    const net = Object.fromEntries((info.data.totals || []).map((t) => [t.person_id, Number(t.net)]));
    const timMap = Object.fromEntries(tim.data.map((t) => [t.person_id, Number(t.final)]));
    state = {
      locked: !!info.data.locked, voters: info.data.voters, leaders: info.data.leaders,
      mine: mine.data || { top_ids: [], bottom_ids: [] },
      leaderNames: Object.fromEntries((leaders.data || []).map((l) => [l.id, l.name])),
      allVotes: allVotes.data || [],
    };

    // Hitung skor: hanya yang sudah punya Nilai Tim bulan ini
    const useVote = state.voters > 0;
    const wt = Number(cfg.w_tim), wd = Number(cfg.w_dosa), wv = useVote ? Number(cfg.w_vote) : 0;
    ranked = members.filter((p) => timMap[p.id] != null).map((p) => {
      const count = dosaCount[p.id] || 0;
      const dosaScore = cfg.dosa_scores[Math.min(count, cfg.dosa_scores.length - 1)];
      const voteScore = useVote ? clamp(2.5 + 1.5 * ((net[p.id] || 0) / (3 * state.voters))) : null;
      const total = (timMap[p.id] * wt + dosaScore * wd + (useVote ? voteScore * wv : 0)) / (wt + wd + wv);
      return { p, tim: timMap[p.id], count, dosaScore, voteScore, total };
    }).sort((a, b) => b.total - a.total || b.tim - a.tim || a.count - b.count || a.p.name.localeCompare(b.p.name));

    render(members.length - ranked.length);
  } catch (e) {
    console.error(e);
    showToast('Gagal memuat ranking: ' + e.message);
  }
}

const posName = (p) => (positions.find((x) => x.id === p.position_id) || {}).name || '-';

function itemHTML(r, no) {
  return `
    <div class="rank-item">
      <span class="rank-no">${no}</span>
      <span class="who">${avatarHTML(r.p.name, 'md')}<span><strong>${escapeHtml(r.p.name)}</strong><br>
        <small class="muted">${escapeHtml(posName(r.p))}</small><br>
        <span class="rank-break">Tim ${one(r.tim)} | Dosa ${r.count} | Voting ${one(r.voteScore)}</span></span></span>
      <span class="rank-score">${one(r.total)}</span>
    </div>`;
}

function render(unrated) {
  const top = ranked.slice(0, 3);
  const bottom = ranked.slice(top.length).slice(-3).reverse(); // paling bawah di urutan pertama
  $('r-status').textContent = `Voting: ${state.voters} dari ${state.leaders} Leader sudah memilih${state.locked ? ' (terkunci)' : ''}.`
    + (state.voters ? '' : ' Belum ada voting, skor memakai Nilai Tim dan Buku Dosa saja.')
    + (unrated ? ` ${unrated} anggota belum dinilai di Nilai Tim dan belum ikut diperingkat.` : '');

  $('r-cards').innerHTML = ranked.length ? `
    <div class="card rank-card top"><h2>Top 3</h2>${top.map((r, i) => itemHTML(r, i + 1)).join('')}</div>
    <div class="card rank-card bottom"><h2>Bottom 3</h2>${bottom.length ? bottom.map((r, i) => itemHTML(r, i + 1)).join('') : '<p class="muted">Belum cukup data.</p>'}</div>`
    : '<div class="card empty" style="grid-column: 1 / -1">Belum ada anggota yang dinilai di Nilai Tim pada bulan ini.</div>';

  $('r-table').innerHTML = ranked.length ? `
    <table>
      <thead><tr><th>#</th><th>Nama</th><th class="num">Nilai Tim</th><th class="num">Buku Dosa</th><th class="num">Voting</th><th class="num">Skor</th></tr></thead>
      <tbody>${ranked.map((r, i) => `
        <tr><td>${i + 1}</td><td><div class="who">${avatarHTML(r.p.name, 'sm')}<span>${escapeHtml(r.p.name)}</span></div></td>
        <td class="num">${one(r.tim)}</td><td class="num">${r.count} (${r.dosaScore})</td><td class="num">${one(r.voteScore)}</td>
        <td class="num"><strong>${one(r.total)}</strong></td></tr>`).join('')}</tbody>
    </table>
    <p class="note">Skor = Nilai Tim ${Number(cfg.w_tim)}% + Buku Dosa ${Number(cfg.w_dosa)}% + Voting ${Number(cfg.w_vote)}%, semuanya skala 1-4.</p>` : '';

  renderVote();
  renderDetail();
}

function renderVote() {
  if (role === 'spv') return ($('r-vote').innerHTML = '<div class="card"><h2>Voting</h2><p class="muted">Supervisor tidak ikut memilih.</p></div>');
  if (role !== 'admin') return ($('r-vote').innerHTML = '');
  const sel = (kind, i, value) => `
    <div class="field"><label>${i + 1}${i === 0 ? (kind === 'top' ? ' (paling unggul)' : ' (paling bawah)') : ''}</label>
      <select data-vote="${kind}" ${state.locked ? 'disabled' : ''}>
        <option value="">- kosong -</option>
        ${members.map((m) => `<option value="${m.id}" ${value === m.id ? 'selected' : ''}>${escapeHtml(m.name)} (${escapeHtml(posName(m))})</option>`).join('')}
      </select></div>`;
  const t = state.mine.top_ids, b = state.mine.bottom_ids;
  $('r-vote').innerHTML = `
    <div class="card">
      <h2>Pilihanmu</h2>
      <p class="note">${state.locked ? 'Voting bulan ini sudah dikunci.' : 'Pilih maksimal 3 untuk Top dan 3 untuk Bottom, urutan pertama yang paling menonjol. Boleh diubah sampai bulan dikunci.'}</p>
      <div class="vote-grid">
        <div class="vote-col"><h3>Top</h3>${[0, 1, 2].map((i) => sel('top', i, t[i])).join('')}</div>
        <div class="vote-col"><h3>Bottom</h3>${[0, 1, 2].map((i) => sel('bottom', i, b[i])).join('')}</div>
      </div>
      ${state.locked ? '' : '<button type="button" class="btn block" data-save-vote style="max-width: 320px">Simpan pilihan</button>'}
    </div>`;
}

function readVote(kind) {
  return [...$('r-vote').querySelectorAll(`[data-vote="${kind}"]`)].map((s) => Number(s.value)).filter(Boolean);
}

async function onVoteClick(e) {
  if (!e.target.closest('[data-save-vote]')) return;
  const top_ids = readVote('top');
  const bottom_ids = readVote('bottom');
  if (new Set(top_ids).size !== top_ids.length || new Set(bottom_ids).size !== bottom_ids.length) return showToast('Ada nama ganda dalam satu daftar');
  if (top_ids.some((id) => bottom_ids.includes(id))) return showToast('Satu nama tidak boleh ada di Top dan Bottom');
  const { error } = await db.from('rank_votes').upsert({ month: monthStart($('n-month').value), voter: myId, top_ids, bottom_ids });
  if (error) return showToast('Gagal menyimpan: ' + error.message);
  showToast('Pilihan tersimpan');
  load();
}

// Khusus deploy: kunci bulan dan rincian suara
function renderDetail() {
  const box = $('r-detail');
  box.classList.toggle('hidden', role !== 'deploy');
  if (role !== 'deploy') return;
  const name = (id) => (members.find((m) => m.id === id) || {}).name || '-';
  box.innerHTML = `
    <div class="card">
      <h2>Kelola voting (deploy)</h2>
      <button type="button" class="btn ${state.locked ? 'ghost' : ''}" data-lock>${state.locked ? 'Buka kunci bulan ini' : 'Kunci voting bulan ini'}</button>
      <div class="table-wrap" style="margin-top: 14px">${state.allVotes.length ? `
        <table>
          <thead><tr><th>Leader</th><th>Top (urut)</th><th>Bottom (urut)</th></tr></thead>
          <tbody>${state.allVotes.map((v) => `
            <tr><td>${escapeHtml(state.leaderNames[v.voter] || '-')}</td>
            <td>${v.top_ids.map((id, i) => `${i + 1}. ${escapeHtml(name(id))}`).join('<br>') || '-'}</td>
            <td>${v.bottom_ids.map((id, i) => `${i + 1}. ${escapeHtml(name(id))}`).join('<br>') || '-'}</td></tr>`).join('')}
          </tbody>
        </table>` : '<div class="empty">Belum ada yang memilih.</div>'}</div>
    </div>`;
}

async function onDetailClick(e) {
  if (!e.target.closest('[data-lock]')) return;
  const ms = monthStart($('n-month').value);
  const { error } = state.locked
    ? await db.from('rank_locks').delete().eq('month', ms)
    : await db.from('rank_locks').insert({ month: ms, locked_by: myId });
  if (error) return showToast(error.message);
  load();
}

init();
