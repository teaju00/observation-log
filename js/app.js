// 관찰일지: 화면. 계산은 logic.js, 저장은 store.js
import {
  KIND, parseRoster, rosterText, rosterChanges, homeSections, searchRoster, recordsOf, lastOf, countKinds,
  inWeek, weekStart, warnByHour, makeRecord, fmtDay, fmtTime, sameDay,
} from './logic.js';
import { load, save, wipe, askPersist, notice, loadDrafts, saveDrafts } from './store.js';

let data = load();
let room = null;      // 열린 학생 방 번호
let extra = [];       // 방 주인 말고 함께 쓸 학생
let editing = null;   // 고치는 기록 id
let editKind = null;
let drafts = loadDrafts(); // 저장하기 전 적던 글(방 번호별)

const $ = s => document.querySelector(s);
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const byNo = no => data.roster.find(s => s.no === no) ?? { no, name: '(명단에 없음)' };
const nameHtml = no => `<span class="no">${no}</span>${esc(byNo(no).name)}`;

// 저장에 실패하면 false. 부르는 쪽은 성공 알림을 띄우지 않고 바꾼 것을 되돌린다
function persist() {
  if (save(data)) return true;
  toast('저장하지 못했습니다. 휴대폰 저장 공간을 확인해 주세요.', { err: true, ms: 6000 });
  return false;
}

/* ── 알림 ─────────────────────────────────────────── */
// 알림은 popover 로 띄워, 열린 판(dialog)보다 위에 보이게 한다
let toastTimer = null, undoFn = null;
const toastEl = $('#toast');
function hideToast() {
  if (toastEl.hidePopover) { try { toastEl.hidePopover(); } catch { /* 이미 닫힘 */ } }
  toastEl.hidden = true; undoFn = null;
}
function toast(msg, { err = false, undo = null, ms = 2400 } = {}) {
  $('#toastText').textContent = msg;
  toastEl.classList.toggle('err', err);
  undoFn = undo; $('#toastUndo').hidden = !undo;
  toastEl.hidden = false;
  if (toastEl.showPopover) { try { toastEl.hidePopover(); } catch { /* 닫혀 있음 */ } toastEl.showPopover(); }
  clearTimeout(toastTimer);
  toastTimer = setTimeout(hideToast, undo ? 6000 : ms);
}
$('#toastUndo').addEventListener('click', () => { const f = undoFn; hideToast(); if (f) f(); });

/* ── 화면 고르기(주소 #/번호 = 학생 방) ───────────── */
function route() {
  const m = location.hash.match(/^#\/(\d+)$/);
  const next = m ? Number(m[1]) : null;
  if (next !== room) { keepDraft(); room = next; extra = []; $('#text').value = drafts[room] ?? ''; fitText(); }
  render();
}
function show(id) { ['setup', 'home', 'room'].forEach(k => { $('#' + k).hidden = k !== id; }); }
function render() {
  if (!data.roster.length) { show('setup'); return; }
  if (room != null && data.roster.some(s => s.no === room)) { show('room'); renderRoom(); return; }
  room = null; show('home'); renderHome();
}
window.addEventListener('hashchange', route);

/* ── 처음: 명단 넣기 ─────────────────────────────── */
function rosterInfo(text, el) {
  const { roster, bad, fromId } = parseRoster(text);
  el.innerHTML = !text.trim() ? '' :
    `${roster.length}명 읽음` + (fromId ? ` · 학번으로 보이는 ${fromId}줄은 끝 두 자리를 번호로 씀` : '') + (bad.length ? ` <span class="bad">· 못 읽은 줄 ${bad.length}개: ${bad.slice(0, 3).map(b => `${b.line}번째 줄(${esc(b.why)})`).join(', ')}</span>` : '');
  return { roster, bad };
}
$('#setupText').addEventListener('input', e => {
  const { roster, bad } = rosterInfo(e.target.value, $('#setupInfo'));
  $('#setupSave').disabled = !roster.length || bad.length > 0;
});
$('#setupSave').addEventListener('click', () => {
  const { roster, bad } = parseRoster($('#setupText').value);
  if (!roster.length || bad.length) return;
  data.roster = roster;
  if (!persist()) { data.roster = []; return; }
  askPersist(); render();
});

/* ── 첫 화면: 명단 ───────────────────────────────── */
function rowHtml(s, flag) {
  const last = lastOf(data.records, s.no);
  const when = last ? (sameDay(last.at, Date.now()) ? fmtTime(last.at) : fmtDay(last.at)) : '';
  return `<li><button class="chat-row" data-room="${s.no}">
    <span class="avatar${flag ? ' flag' : ''}" aria-hidden="true">${s.no}</span>
    <span class="row-main"><span class="row-name"><span class="sr">${s.no}번 </span>${esc(s.name)}</span>
      <span class="row-last">${last ? esc(last.text) : '아직 기록 없음'}</span></span>
    <span class="row-side">${drafts[s.no] ? '<span class="row-draft">적던 글</span>' : ''}${flag ? '<span class="row-flag">지적만</span>' : ''}${last ? `<span>${when}</span><span class="kind ${last.kind}">${KIND[last.kind]}</span>` : ''}</span>
  </button></li>`;
}
function renderHome() {
  document.title = '관찰일지';
  $('#today').textContent = fmtDay(Date.now());
  const q = $('#search').value;
  if (q.trim()) {
    const hits = searchRoster(data.roster, q);
    $('#list').innerHTML = hits.length ? hits.map(s => rowHtml(s, false)).join('') : '<li class="list-empty">찾는 학생이 없습니다.</li>';
    return;
  }
  const { waiting, done } = homeSections(data.roster, data.records);
  $('#list').innerHTML =
    (waiting.length ? `<li><p class="list-label">이번 주 좋음 · 그냥 기록이 아직 없음 ${waiting.length}명</p></li>` + waiting.map(s => rowHtml(s, s.flag)).join('') : '') +
    (done.length ? `<li><p class="list-label">이번 주 기록 있음 ${done.length}명</p></li>` + done.map(s => rowHtml(s, false)).join('') : '');
}
$('#search').addEventListener('input', renderHome);
$('#search').addEventListener('keydown', e => {
  if (e.key !== 'Enter' || e.isComposing || e.keyCode === 229) return;
  const hits = searchRoster(data.roster, e.target.value);
  if (hits.length === 1) { e.preventDefault(); openRoom(hits[0].no); }
});
$('#list').addEventListener('click', e => { const b = e.target.closest('[data-room]'); if (b) openRoom(Number(b.dataset.room)); });
// 명단에서 방으로는 새 기록을 쌓고(휴대폰 뒤로 가기로 명단 복귀), 방에서 방으로는 지금 기록을 바꾼다
function openRoom(no) {
  $('#search').value = '';
  if (room == null) { location.hash = '#/' + no; return; }
  history.replaceState(history.state, '', '#/' + no); route();
}

/* ── 학생 방 ─────────────────────────────────────── */
function renderRoom() {
  const s = byNo(room);
  const mine = recordsOf(data.records, room);
  const c = countKinds(mine);
  $('#roomTitle').innerHTML = nameHtml(room);
  $('#roomCounts').innerHTML = `<span class="kind good">좋음<b>${c.good}</b></span><span class="kind plain">그냥<b>${c.plain}</b></span><span class="kind warn">지적<b>${c.warn}</b></span>`;
  document.title = `${s.name} · 관찰일지`;
  let html = '', prev = null;
  mine.forEach(r => {
    if (!prev || !sameDay(prev, r.at)) html += `<div class="day-sep">${fmtDay(r.at)}</div>`;
    prev = r.at;
    const others = r.nos.filter(n => n !== room);
    html += `<article class="bubble ${r.kind}">
      ${others.length ? `<div class="with">함께 ${others.map(n => `<button class="who-btn" data-room="${n}">${nameHtml(n)}</button>`).join('')}</div>` : ''}
      <p>${esc(r.text)}</p>
      <div class="meta"><span class="kind ${r.kind}">${KIND[r.kind]}</span><span>${fmtTime(r.at)}${r.edited ? ' · 고침' : ''}</span>
        <button class="mini" data-edit="${r.id}">고치기</button></div></article>`;
  });
  const feed = $('#feed');
  feed.innerHTML = html || '<p class="empty-room">아직 기록이 없습니다.<br>아래에 첫 기록을 남겨 보세요.</p>';
  feed.scrollTop = feed.scrollHeight;
  renderChips();
}
function renderChips() {
  $('#chips').innerHTML = `<span class="chip fixed">${nameHtml(room)}</span>` +
    extra.map(n => `<button class="chip" data-unchip="${n}" aria-label="${n}번 ${esc(byNo(n).name)} 빼기">${nameHtml(n)}<span class="x" aria-hidden="true">&times;</span></button>`).join('') +
    '<button class="mini" id="addWith">+ 함께 쓸 학생</button>';
}
$('#back').addEventListener('click', () => {
  if (history.state?.fromHome) history.back();
  else { history.replaceState(null, '', location.pathname + location.search); route(); }
});
$('#feed').addEventListener('click', e => {
  const who = e.target.closest('[data-room]'); if (who) { openRoom(Number(who.dataset.room)); return; }
  const ed = e.target.closest('[data-edit]'); if (ed) openEdit(ed.dataset.edit);
});
$('#chips').addEventListener('click', e => {
  const un = e.target.closest('[data-unchip]');
  if (un) { extra = extra.filter(n => n !== Number(un.dataset.unchip)); renderChips(); return; }
  if (e.target.closest('#addWith')) openPick();
});
const text = $('#text');
function fitText() { text.rows = 2; text.rows = Math.min(6, Math.max(2, Math.ceil(text.scrollHeight / 26))); }
function keepDraft() {
  if (room == null) return;
  if (text.value.trim()) drafts[room] = text.value; else delete drafts[room];
  saveDrafts(drafts);
}
text.addEventListener('input', () => { fitText(); keepDraft(); });

// 아이폰은 키보드가 올라와도 화면 높이를 줄이지 않는다. 그때는 저장 단추를 입력칸 위로 올린다
const vv = window.visualViewport;
function kbCheck() {
  const on = !!vv && document.activeElement === text && vv.height < window.innerHeight - 120;
  document.body.classList.toggle('kb', on);
}
vv?.addEventListener('resize', kbCheck);
text.addEventListener('focus', () => setTimeout(kbCheck, 350));
text.addEventListener('blur', () => setTimeout(kbCheck, 350));
// 저장 단추를 눌러도 입력칸 초점이 그대로 있게 해서, 누르는 순간 단추가 움직이지 않게 한다
$('#saveRow').addEventListener('mousedown', e => { if (e.target.closest('.save')) e.preventDefault(); });
$('#saveRow').addEventListener('click', e => {
  const b = e.target.closest('.save'); if (!b) return;
  if (!text.value.trim()) { toast('기록을 적어 주세요', { err: true }); text.focus(); return; }
  const r = makeRecord({ nos: [room, ...extra], text: text.value, kind: b.dataset.kind });
  data.records.push(r);
  if (!persist()) { data.records.pop(); return; }
  const who = r.nos.map(n => byNo(n).name).join(', ');
  text.value = ''; extra = []; keepDraft(); fitText(); renderRoom();
  toast(`${who} · ${KIND[r.kind]} 저장`);
});

/* ── 함께 쓸 학생 고르기 ─────────────────────────── */
let pickSel = [];
function gridHtml() {
  const { waiting } = homeSections(data.roster, data.records);
  const wait = new Set(waiting.map(s => s.no)), flag = new Set(waiting.filter(s => s.flag).map(s => s.no));
  return data.roster.map(s => {
    const st = flag.has(s.no) ? ' mark' : (wait.has(s.no) ? '' : ' done');
    const say = flag.has(s.no) ? ', 이번 주 지적만 있음' : (wait.has(s.no) ? '' : ', 이번 주 좋음 그냥 있음');
    return `<button class="cell${st}" data-pk="${s.no}" aria-pressed="${pickSel.includes(s.no)}"${s.no === room ? ' disabled' : ''} aria-label="${s.no}번 ${esc(s.name)}${say}"><span class="no">${s.no}</span><span class="nm">${esc(s.name)}</span></button>`;
  }).join('');
}
function openPick() { pickSel = [room, ...extra]; $('#pickGrid').innerHTML = gridHtml(); $('#pick').showModal(); }
$('#pickGrid').addEventListener('click', e => {
  const b = e.target.closest('[data-pk]'); if (!b || b.disabled) return;
  const no = Number(b.dataset.pk);
  pickSel = pickSel.includes(no) ? pickSel.filter(n => n !== no) : [...pickSel, no];
  b.setAttribute('aria-pressed', pickSel.includes(no));
});
$('#pickDone').addEventListener('click', () => { extra = pickSel.filter(n => n !== room); $('#pick').close(); renderChips(); });

/* ── 기록 고치기 · 지우기 ────────────────────────── */
function openEdit(id) {
  const r = data.records.find(x => x.id === id); if (!r) return;
  editing = id; editKind = r.kind;
  $('#editMeta').textContent = `${fmtDay(r.at)} ${fmtTime(r.at)} · ${r.nos.map(n => `${n} ${byNo(n).name}`).join(', ')}`;
  $('#editText').value = r.text; setEditKind(r.kind);
  $('#edit').showModal();
}
function setEditKind(k) { editKind = k; document.querySelectorAll('#editKind [data-k]').forEach(b => b.setAttribute('aria-checked', b.dataset.k === k)); }
$('#editKind').addEventListener('click', e => { const b = e.target.closest('[data-k]'); if (b) setEditKind(b.dataset.k); });
$('#editSave').addEventListener('click', () => {
  const r = data.records.find(x => x.id === editing); const v = $('#editText').value.trim();
  if (!r) return;
  if (!v) { toast('기록이 비어 있습니다. 지우려면 아래 단추를 누르세요.', { err: true }); return; }
  const before = { text: r.text, kind: r.kind, edited: r.edited };
  r.text = v; r.kind = editKind; r.edited = Date.now();
  if (!persist()) { Object.assign(r, before); return; }
  $('#edit').close(); render(); toast('고쳤습니다');
});
$('#editDelete').addEventListener('click', () => {
  const i = data.records.findIndex(x => x.id === editing); if (i < 0) return;
  const [gone] = data.records.splice(i, 1);
  if (!persist()) { data.records.splice(i, 0, gone); return; }
  $('#edit').close(); render();
  toast('지웠습니다', { undo: () => {
    data.records.splice(Math.min(i, data.records.length), 0, gone);
    if (persist()) { render(); toast('되돌렸습니다'); } else data.records.splice(data.records.indexOf(gone), 1);
  } });
});

/* ── 이번 주 ─────────────────────────────────────── */
function fillWeek() {
  const wk = inWeek(data.records); const w = weekStart();
  const md = t => { const d = new Date(t); return `${d.getMonth() + 1}. ${d.getDate()}.`; };
  $('#weekTitle').textContent = `이번 주 ${md(w)} ~ ${md(w + 6 * 864e5)}`;
  const c = countKinds(wk);
  const { hours, counts, outside } = warnByHour(wk);
  const max = Math.max(1, ...counts), W = 320, H = 120, bw = 22, gap = (W - bw * hours.length) / (hours.length + 1);
  const bars = hours.map((h, i) => {
    const x = gap + i * (bw + gap), bh = Math.round((counts[i] / max) * (H - 34));
    return `<rect class="bar-r" x="${x}" y="${H - 18 - bh}" width="${bw}" height="${bh}" rx="2"></rect>
      <text class="axis" x="${x + bw / 2}" y="${H - 4}" text-anchor="middle">${h}</text>
      ${counts[i] ? `<text class="axis" x="${x + bw / 2}" y="${H - 22 - bh}" text-anchor="middle">${counts[i]}</text>` : ''}`;
  }).join('');
  const none = data.roster.filter(s => !wk.some(r => r.nos.includes(s.no)));
  $('#weekBody').innerHTML = `
    <div class="counts"><span class="kind good">좋음<b>${c.good}</b></span><span class="kind plain">그냥<b>${c.plain}</b></span><span class="kind warn">지적<b>${c.warn}</b></span></div>
    <h3 class="field-label">지적이 몰린 시간대(시)</h3>
    <svg class="chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="시간대별 지적 수: ${hours.map((h, i) => `${h}시 ${counts[i]}건`).join(', ')}">
      <line class="base" x1="0" x2="${W}" y1="${H - 18}" y2="${H - 18}"></line>${bars}</svg>
    ${outside ? `<p class="note">8시 전이나 17시 뒤 지적 ${outside}건</p>` : ''}
    <h3 class="field-label">이번 주 한 줄도 없는 학생 ${none.length}명</h3>
    <div class="name-list">${none.map(s => `<button class="name-btn" data-room="${s.no}">${nameHtml(s.no)}</button>`).join('') || '<span class="note">모두 한 줄 이상 있습니다.</span>'}</div>`;
}
$('#weekBody').addEventListener('click', e => { const b = e.target.closest('[data-room]'); if (b) { $('#week').close(); openRoom(Number(b.dataset.room)); } });

/* ── 설정 ────────────────────────────────────────── */
function fillSettings() { $('#rosterText').value = rosterText(data.roster); rosterInfo($('#rosterText').value, $('#rosterInfo')); }
$('#rosterText').addEventListener('input', e => rosterInfo(e.target.value, $('#rosterInfo')));
$('#rosterSave').addEventListener('click', () => {
  const { roster, bad } = parseRoster($('#rosterText').value);
  if (!roster.length) { toast('명단이 비어 있습니다', { err: true }); return; }
  if (bad.length) { toast('못 읽은 줄을 먼저 고쳐 주세요', { err: true }); return; }
  const changed = rosterChanges(data.roster, roster, data.records);
  if (changed.length && !confirm('번호는 같은데 이름이 바뀐 학생이 있습니다. 지난 기록은 번호를 따라 새 이름에 붙습니다.\n\n'
    + changed.slice(0, 6).map(c => `${c.no}번: ${c.from} → ${c.to} (기록 ${c.count}개)`).join('\n')
    + (changed.length > 6 ? `\n외 ${changed.length - 6}명` : '') + '\n\n이대로 저장할까요?')) return;
  const before = data.roster;
  data.roster = roster;
  if (!persist()) { data.roster = before; return; }
  $('#settings').close(); render(); toast(`명단 ${roster.length}명 저장`);
});
$('#wipe').addEventListener('click', () => {
  const n = data.records.length;
  if (!confirm(`명단 ${data.roster.length}명과 기록 ${n}개를 모두 지웁니다. 되돌릴 수 없습니다. 계속할까요?`)) return;
  if (!confirm('정말 지울까요? 한 번 더 확인합니다.')) return;
  wipe(); data = load(); drafts = {}; $('#settings').close();
  history.replaceState(null, '', location.pathname + location.search); route(); toast('모두 지웠습니다');
});

/* ── 공용: 판 열고 닫기 ──────────────────────────── */
document.addEventListener('click', e => {
  const t = e.target.closest('button'); if (!t) return;
  if (t.dataset.open === 'week') { fillWeek(); $('#week').showModal(); }
  else if (t.dataset.open === 'settings') { fillSettings(); $('#settings').showModal(); }
  else if (t.hasAttribute('data-close')) t.closest('dialog').close();
});
// 판 바깥(어두운 곳)을 누르면 닫기
document.querySelectorAll('dialog.sheet').forEach(d => d.addEventListener('click', e => { if (e.target === d) d.close(); }));

// 방에 들어갈 때 '명단에서 왔음'을 남겨 휴대폰 뒤로 가기와 맞춘다
window.addEventListener('hashchange', e => {
  if (/^#\/\d+$/.test(location.hash) && !/#\/\d+$/.test(e.oldURL)) history.replaceState({ fromHome: true }, '');
});

// 다른 탭 · 앱 창에서 바꾼 내용 반영
window.addEventListener('storage', () => { data = load(); drafts = loadDrafts(); render(); });
// 날이 바뀐 뒤 다시 열었을 때 '이번 주' 다시 계산
document.addEventListener('visibilitychange', () => { if (!document.hidden) render(); });

if ('serviceWorker' in navigator && location.protocol !== 'file:') {
  navigator.serviceWorker.register('sw.js').catch(() => { /* 오프라인 기능만 빠진다 */ });
}

route();
if (notice) toast(notice, { err: true, ms: 9000 });
