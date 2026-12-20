// 관찰일지: 화면. 계산은 logic.js, 저장은 store.js
// 빠르게: 데이터가 바뀔 때만 번호별 기록 색인을 다시 만들고, 첫 화면은 바뀐 게 있을 때만 다시 그린다
import {
  KIND, parseRoster, rosterText, rosterChanges, makeRecord, warnByHour,
  weekStart, weekDays, weekStarts, dayOfWeek, addDays, indexByStudent, topKind, dayLabel, weekRange, fmtClock, sameDay,
} from './logic.js';
import { load, save, wipe, askPersist, notice, loadDrafts, saveDrafts } from './store.js';

let data = load();
let drafts = loadDrafts();         // 저장하기 전 적던 글(방 번호별)
let idx = new Map();               // 번호 → 기록(시간순)
let names = new Map();             // 번호 → 이름
let room = null;                   // 열린 학생 방 번호
let extra = [];                    // 방 주인 말고 함께 쓸 학생
let homeDirty = true, homeDay = '', homeScroll = 0;
let editing = null, editKind = null;

const $ = id => document.getElementById(id);
// 다시 열 때 브라우저가 옛 스크롤 위치로 끌고 가지 않게 한다(방은 늘 맨 아래 최근 기록부터)
if ('scrollRestoration' in history) history.scrollRestoration = 'manual';
const root = document.documentElement;
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const nameOf = no => names.get(no) ?? '(명단에 없음)';
const vibrate = () => { try { navigator.vibrate?.(8); } catch { /* 지원 안 함 */ } };

function changed() {
  idx = indexByStudent(data.records);
  names = new Map(data.roster.map(s => [s.no, s.name]));
  homeDirty = true;
}
changed();

// 저장에 실패하면 false. 부르는 쪽은 성공 알림을 띄우지 않고 바꾼 것을 되돌린다
function persist() {
  if (save(data)) { changed(); return true; }
  toast('저장하지 못했습니다. 휴대폰 저장 공간을 확인해 주세요.', { err: true, ms: 6000 });
  return false;
}

/* ── 알림(열린 판 위에도 보이게 popover) ──────────── */
const toastEl = $('toast');
let toastTimer = null, undoFn = null;
function hideToast() {
  clearTimeout(toastTimer); undoFn = null;
  try { toastEl.hidePopover?.(); } catch { /* 이미 닫힘 */ }
  toastEl.hidden = true; toastEl.classList.remove('show');
}
function toast(msg, { err = false, undo = null, ms = 2600 } = {}) {
  $('toastText').textContent = msg;
  toastEl.classList.toggle('err', err);
  undoFn = undo; $('toastUndo').hidden = !undo;
  toastEl.hidden = false;
  if (toastEl.showPopover) { try { toastEl.hidePopover(); } catch { /* 닫혀 있음 */ } toastEl.showPopover(); }
  else { toastEl.classList.remove('show'); void toastEl.offsetWidth; toastEl.classList.add('show'); }
  clearTimeout(toastTimer);
  toastTimer = setTimeout(hideToast, undo ? 5000 : ms);
}
$('toastUndo').addEventListener('click', () => { const f = undoFn; hideToast(); f?.(); });

/* ── 아래에 붙은 칸 높이 · 키보드 높이 ─────────────── */
// 붙은 칸(쓰기 칸 · 찾기 칸) 높이를 --dock-h 로 알려, 기록 목록과 알림이 그만큼 비켜 서게 한다
const docks = ['composer', 'jump'].map($).concat(document.querySelector('.setup-bar'));
function setDock() {
  const el = docks.find(d => d && d.getClientRects().length > 0); // 고정 칸은 offsetParent 가 늘 null 이라 이걸로 본다
  const h = (el ? el.offsetHeight : 0) + 'px';
  if (root.style.getPropertyValue('--dock-h') === h) return;
  // 맨 아래를 보고 있었다면 쓰기 칸이 커져도 마지막 기록이 가려지지 않게 함께 내린다
  const atBottom = room != null && innerHeight + scrollY >= root.scrollHeight - 40;
  root.style.setProperty('--dock-h', h);
  if (atBottom) scrollTo(0, root.scrollHeight);
}
const dockWatch = new ResizeObserver(setDock);
docks.forEach(d => d && dockWatch.observe(d));
// 아이폰은 키보드가 올라와도 화면 높이를 줄이지 않는다. 키보드 높이만큼 붙은 칸을 올린다
const vv = window.visualViewport;
function kbCheck() {
  const k = vv ? Math.round(window.innerHeight - vv.height - vv.offsetTop) : 0;
  const on = k > 60;
  root.style.setProperty('--kb', (on ? k : 0) + 'px');
  root.classList.toggle('kb', on);
}
vv?.addEventListener('resize', kbCheck);
vv?.addEventListener('scroll', kbCheck);

/* ── 화면 고르기(주소 #/번호 = 학생 방) ───────────── */
function show(id) {
  for (const k of ['setup', 'home', 'room']) $(k).hidden = k !== id;
  setDock();
}
let routed = null;                 // 마지막으로 그린 주소. 같은 주소로 두 번 그리지 않는다
function route() {
  routed = location.hash;
  const m = location.hash.match(/^#\/(\d+)$/);
  const next = m ? Number(m[1]) : null;
  if (next !== room) {
    keepDraft();
    room = next; extra = [];
    $('text').value = room != null ? (drafts[room] ?? '') : '';
    fitText(); closePick();
  }
  render();
}
function render(fresh) {
  if (!data.roster.length) { show('setup'); document.title = '관찰일지'; return; }
  if (room != null && names.has(room)) {
    show('room'); renderRoom(fresh);
    if (!fresh) scrollTo(0, root.scrollHeight);
    if (focusAfterOpen) { focusAfterOpen = false; $('text').focus({ preventScroll: true }); }
    return;
  }
  room = null; show('home');
  const day = new Date().toDateString();
  if (homeDirty || day !== homeDay) renderHome();
  scrollTo(0, homeScroll);
}
window.addEventListener('hashchange', () => { if (location.hash !== routed) route(); });

/* ── 처음: 명단 넣기 ─────────────────────────────── */
function rosterInfo(text, info, preview) {
  const { roster, bad, fromId } = parseRoster(text);
  info.innerHTML = !text.trim() ? '' :
    `<b class="num">${roster.length}명</b> 읽음` + (fromId ? ` · 학번으로 보이는 ${fromId}줄은 끝 두 자리를 번호로 씀` : '')
    + (bad.length ? `<br><span class="bad">못 읽은 줄 ${bad.length}개: ${bad.slice(0, 3).map(b => `${b.line}번째 줄(${esc(b.why)})`).join(', ')}</span>` : '');
  if (preview) preview.innerHTML = roster.slice(0, 60).map(s => `<span class="num">${s.no}</span>`).join('');
  return { roster, bad };
}
$('setupText').addEventListener('input', e => {
  const { roster, bad } = rosterInfo(e.target.value, $('setupInfo'), $('setupPreview'));
  $('setupSave').disabled = !roster.length || bad.length > 0;
});
$('setupSave').addEventListener('click', () => {
  const { roster, bad } = parseRoster($('setupText').value);
  if (!roster.length || bad.length) return;
  data.roster = roster;
  if (!persist()) { data.roster = []; return; }
  askPersist(); homeScroll = 0; render();
});

/* ── 첫 화면: 이번 주 출석부 ─────────────────────── */
function renderHome() {
  const now = Date.now(), ws = weekStart(now), we = addDays(ws, 7);
  const days = weekDays(now), today = dayOfWeek(now, now);
  homeDirty = false; homeDay = new Date(now).toDateString();
  document.title = '관찰일지';
  $('weekRange').textContent = weekRange(now);

  // 이번 주 기록을 한 번만 훑어 번호별로 나눈다
  const wk = [], by = new Map();
  let weekend = false;
  for (const r of data.records) {
    if (r.at < ws || r.at >= we) continue;
    wk.push(r);
    if (dayOfWeek(r.at, now) > 4) weekend = true;
    for (const no of r.nos) { let l = by.get(no); if (!l) by.set(no, l = []); l.push(r); }
  }
  const mine = no => by.get(no) ?? [];
  const covered = no => mine(no).some(r => r.kind !== 'warn');

  const roster = data.roster;
  const done = roster.filter(s => covered(s.no)).length;
  $('covered').textContent = done;
  $('total').textContent = '/' + roster.length;
  $('tally').innerHTML = roster.map(s => `<i class="${covered(s.no) ? topKind(mine(s.no)) : ''}"></i>`).join('');

  const yet = roster.filter(s => !covered(s.no))
    .map(s => ({ ...s, flag: mine(s.no).length > 0 }))
    .sort((a, b) => (b.flag - a.flag) || (a.no - b.no));
  $('yetCount').textContent = yet.length;
  $('yetList').innerHTML = yet.length
    ? yet.map(s => `<button class="who" type="button" data-room="${s.no}" data-write><span class="num">${s.no}</span><span class="nm">${esc(s.name)}</span>${s.flag ? '<i class="m warn" role="img" aria-label="이번 주 지도만 있음"></i>' : ''}</button>`).join('')
    : '<p class="all-done">이번 주는 모두 강점이나 일상을 한 줄 이상 적었습니다.</p>';

  // 출석부 머리와 줄. 주말 기록이 있을 때만 '주말' 칸을 더한다
  const cols = weekend ? 6 : 5;
  $('rows').parentElement.classList.toggle('wk6', weekend);
  const dn = ['월', '화', '수', '목', '금'];
  $('bhead').innerHTML = '<span>번호</span><span>이름</span>'
    + days.map((t, i) => `<span class="d${i === today ? ' today' : ''}">${dn[i]}<small class="num">${new Date(t).getDate()}</small></span>`).join('')
    + (weekend ? `<span class="d${today > 4 ? ' today' : ''}" aria-label="주말">토일<small class="num">${new Date(addDays(ws, 5)).getDate()}·${new Date(addDays(ws, 6)).getDate()}</small></span>` : '');
  $('rows').innerHTML = roster.length ? roster.map(s => {
    const list = mine(s.no);
    const cells = [];
    for (let d = 0; d < cols; d++) {
      const inDay = list.filter(r => { const x = dayOfWeek(r.at, now); return d < 5 ? x === d : x > 4; });
      const marks = inDay.slice(0, 3).map(r => `<i class="m ${r.kind}"></i>`).join('') + (inDay.length > 3 ? '<span class="more">+</span>' : '');
      const isToday = d < 5 ? d === today : today > 4;
      cells.push(`<span class="cell${isToday ? ' today' : ''}">${marks}</span>`);
    }
    const say = list.length ? Object.keys(KIND).map(k => `${KIND[k]} ${list.filter(r => r.kind === k).length}`).join(', ') : '기록 없음';
    return `<button class="row" type="button" data-room="${s.no}" aria-label="${s.no}번 ${esc(s.name)}, 이번 주 ${say}${drafts[s.no] ? ', 적던 글 있음' : ''}">`
      + `<span class="no num">${s.no}</span><span class="nm"><span>${esc(s.name)}</span>${drafts[s.no] ? '<em class="draft">적던 글 있음</em>' : ''}</span>${cells.join('')}</button>`;
  }).join('') : '';

  // 지도가 몰린 시간(8시~17시)
  const { hours, counts } = warnByHour(wk);
  const total = wk.filter(r => r.kind === 'warn').length;
  $('hours').hidden = total === 0;
  if (total) {
    const max = Math.max(1, ...counts);
    $('warnCount').textContent = `이번 주 ${total}건`;
    $('hbars').innerHTML = hours.map((h, i) => `<div class="hbar" role="img" aria-label="${h}시 ${counts[i]}건"><span class="track"><b class="num">${counts[i] || ''}</b><i class="${counts[i] ? '' : 'zero'}" data-l="${counts[i] ? Math.max(1, Math.round(counts[i] / max * 10)) : 0}"></i></span><span class="num">${h}</span></div>`).join('');
  }
}
document.addEventListener('click', e => {
  const b = e.target.closest('[data-room]');
  if (b && !b.closest('dialog')) openRoom(Number(b.dataset.room), 'write' in b.dataset);
});

/* 찾아서 바로 쓰기 */
const jumpText = $('jumpText');
function matches(q) {
  const t = q.trim();
  if (!t) return [];
  if (/^\d+$/.test(t)) {
    const n = Number(t), exact = data.roster.filter(s => s.no === n);
    return exact.concat(data.roster.filter(s => s.no !== n && String(s.no).startsWith(t))).slice(0, 5);
  }
  return data.roster.filter(s => s.name.includes(t)).slice(0, 5);
}
function renderSugg() {
  const q = jumpText.value, list = matches(q);
  $('jumpForm').classList.toggle('ready', list.length > 0);
  $('sugg').hidden = !q.trim();
  $('sugg').innerHTML = list.length
    ? list.map((s, i) => `<button type="button" data-room="${s.no}" data-write class="${i === 0 ? 'first' : ''}"><span class="num">${s.no}</span>${esc(s.name)}<span class="hint">${i === 0 ? '바로 쓰기' : ''}</span></button>`).join('')
    : '<p class="sugg-none">그런 번호나 이름이 명단에 없습니다.</p>';
}
jumpText.addEventListener('input', renderSugg);
jumpText.addEventListener('keydown', e => {
  if (e.key !== 'Enter' || e.isComposing || e.keyCode === 229) return;
  e.preventDefault(); jumpGo();
});
$('jumpForm').addEventListener('submit', e => { e.preventDefault(); jumpGo(); });
function jumpGo() { const s = matches(jumpText.value)[0]; if (s) openRoom(s.no, true); }
$('sugg').addEventListener('pointerdown', e => e.preventDefault()); // 키보드가 내려가며 칸이 움직이지 않게

// 명단에서 방으로는 새 기록을 쌓고(휴대폰 뒤로 가기로 명단 복귀), 방에서 방으로는 지금 기록을 바꾼다
// 누른 그 순간(사용자 동작 안)에 방을 그리고 쓰기 칸에 초점을 준다. 아이폰은 이렇게 해야 키보드가 뜬다
let focusAfterOpen = false;
function openRoom(no, write = false) {
  if (!names.has(no)) return;
  focusAfterOpen = write;
  if (jumpText.value) { jumpText.value = ''; renderSugg(); }
  if (!write) jumpText.blur();   // 바로 쓰기면 찾기 칸에서 쓰기 칸으로 초점만 옮겨 키보드가 내려갔다 올라오지 않게
  if (room == null) {
    homeScroll = scrollY;
    location.hash = '#/' + no;
    history.replaceState({ fromHome: true }, '');
  } else history.replaceState(history.state, '', '#/' + no);
  route();
}

/* ── 학생 방 ─────────────────────────────────────── */
const DN = ['월', '화', '수', '목', '금'];
const longDay = t => { const d = new Date(t); return `${d.getMonth() + 1}월 ${d.getDate()}일 ${'일월화수목금토'[d.getDay()]}요일`; };
function renderRoom(fresh) {
  const now = Date.now(), name = nameOf(room), list = idx.get(room) ?? [];
  $('rNo').textContent = `${room}번`;
  $('rName').textContent = name;
  $('mini').textContent = `${room} ${name}`;
  document.title = `${name} · 관찰일지`;

  // 최근 4주 띠: 날마다 가장 좋은 종류 하나
  const starts = weekStarts(4, now), from = starts[0];
  const perDay = new Map();
  for (let i = list.length - 1; i >= 0 && list[i].at >= from; i--) {
    const k = new Date(list[i].at).toDateString();
    let l = perDay.get(k); if (!l) perDay.set(k, l = []); l.push(list[i]);
  }
  let n4 = { good: 0, plain: 0, warn: 0 };
  $('weeks').innerHTML = starts.map((w, wi) => {
    const cells = [0, 1, 2, 3, 4].map(d => {
      const t = addDays(w, d), day = perDay.get(new Date(t).toDateString()) ?? [];
      day.forEach(r => { n4[r.kind] += 1; });
      const later = t > now && !sameDay(t, now) ? ' later' : '';
      const pop = fresh && sameDay(t, now) ? ' pop' : '';
      return `<span class="c ${topKind(day)}${later}${pop}" title="${DN[d]}"></span>`;
    }).join('');
    const wd = new Date(w);
    return `<div class="wkcol${wi === 3 ? ' now' : ''}"><div class="cells">${cells}</div><div class="lab num">${wi === 3 ? '이번 주' : `${wd.getMonth() + 1}.${wd.getDate()}`}</div></div>`;
  }).join('');
  $('weeks').setAttribute('aria-label', `최근 4주: 강점 ${n4.good}, 일상 ${n4.plain}, 지도 ${n4.warn}`);

  const c = { good: 0, plain: 0, warn: 0 };
  list.forEach(r => { c[r.kind] += 1; });
  $('counts').innerHTML = Object.keys(KIND).map(k => `<span><i class="m ${k}" aria-hidden="true"></i>${KIND[k]} <b class="num">${c[k]}</b></span>`).join('');

  // 기록: 날짜별 묶음. 오래된 묶음은 화면 밖에 있을 때 그리지 않는다
  const groups = [];
  for (const r of list) {
    const g = groups[groups.length - 1];
    if (g && sameDay(g.at, r.at)) g.items.push(r); else groups.push({ at: r.at, items: [r] });
  }
  $('log').innerHTML = groups.length ? groups.map((g, gi) => {
    const label = dayLabel(g.at, now);
    const old = gi < groups.length - 6 ? ' dg' : '';
    return `<div class="${old}"><h2 class="day num${label === '오늘' ? ' today' : ''}">${label}${label.length <= 2 ? ` · ${longDay(g.at)}` : ''}</h2>`
      + g.items.map(r => {
        const others = r.nos.filter(n => n !== room).map(n => `${n} ${esc(nameOf(n))}`).join(', ');
        return `<button class="ent ${r.kind}${fresh === r.id ? ' new' : ''}" type="button" data-edit="${esc(r.id)}" aria-label="${KIND[r.kind]}, ${fmtClock(r.at)}. ${esc(r.text)}. 눌러서 고치기">`
          + `<i class="m ${r.kind}"></i><span class="t">${esc(r.text)}</span>`
          + `<span class="meta num"><span class="k">${KIND[r.kind]}</span> · ${fmtClock(r.at)}${others ? ` · <span class="with-who">함께 ${others}</span>` : ''}${r.edited ? ' · 고침' : ''}</span></button>`;
      }).join('') + '</div>';
  }).join('') : '<p class="log-empty">아직 기록이 없습니다.<br>아래에 본 것 한 줄부터 적어 보세요.</p>';
  renderWith();
}
function renderWith() {
  $('with').innerHTML = extra.map(n => `<span class="chip"><span class="num">${n}</span>${esc(nameOf(n))}<button type="button" data-unwith="${n}" aria-label="${n}번 ${esc(nameOf(n))} 빼기">×</button></span>`).join('');
  if (!$('pick').hidden) renderPick();
}
function renderPick() {
  $('pick').innerHTML = data.roster.map(s => `<button type="button" class="num" data-with="${s.no}" aria-pressed="${extra.includes(s.no)}"${s.no === room ? ' disabled' : ''} aria-label="${s.no}번 ${esc(s.name)}">${s.no}</button>`).join('');
}
function closePick() { $('pick').hidden = true; $('add').setAttribute('aria-expanded', 'false'); }
$('add').addEventListener('click', () => {
  const p = $('pick');
  if (p.hidden) { renderPick(); p.hidden = false; $('add').setAttribute('aria-expanded', 'true'); } else closePick();
});
$('pick').addEventListener('click', e => {
  const b = e.target.closest('[data-with]'); if (!b || b.disabled) return;
  const n = Number(b.dataset.with);
  extra = extra.includes(n) ? extra.filter(x => x !== n) : [...extra, n];
  b.setAttribute('aria-pressed', extra.includes(n));
  $('with').innerHTML = extra.map(x => `<span class="chip"><span class="num">${x}</span>${esc(nameOf(x))}<button type="button" data-unwith="${x}" aria-label="${x}번 ${esc(nameOf(x))} 빼기">×</button></span>`).join('');
});
$('with').addEventListener('click', e => {
  const b = e.target.closest('[data-unwith]'); if (!b) return;
  extra = extra.filter(x => x !== Number(b.dataset.unwith)); renderWith();
});
$('back').addEventListener('click', () => {
  if (history.state?.fromHome) history.back();
  else { history.replaceState(null, '', location.pathname + location.search); route(); }
});
addEventListener('scroll', () => { if (room != null) $('rbar').classList.toggle('scrolled', scrollY > 70); }, { passive: true });

/* 쓰기 칸 */
const text = $('text');
const autoSize = !CSS.supports?.('field-sizing', 'content');
function fitText() {
  if (!autoSize) return;
  text.style.height = 'auto';
  text.style.height = Math.min(text.scrollHeight, 150) + 'px';
}
let draftTimer = null;
function keepDraft() {
  clearTimeout(draftTimer);
  if (room == null) return;
  const before = !!drafts[room];
  if (text.value.trim()) drafts[room] = text.value; else delete drafts[room];
  if (before !== !!drafts[room]) homeDirty = true;
  saveDrafts(drafts);
}
text.addEventListener('input', () => { fitText(); clearTimeout(draftTimer); draftTimer = setTimeout(keepDraft, 400); });
addEventListener('pagehide', keepDraft);
document.addEventListener('visibilitychange', () => { if (document.hidden) keepDraft(); else if (room == null) render(); });

// 저장 단추를 눌러도 입력칸 초점이 그대로 있어 키보드가 내려가지 않는다(단추가 움직이지 않음)
$('saveRow').addEventListener('pointerdown', e => { if (e.target.closest('[data-kind]')) e.preventDefault(); });
$('saveRow').addEventListener('click', e => {
  const b = e.target.closest('[data-kind]'); if (!b) return;
  if (!text.value.trim()) {
    text.classList.remove('shake'); void text.offsetWidth; text.classList.add('shake');
    text.focus(); return;
  }
  const r = makeRecord({ nos: [room, ...extra], text: text.value, kind: b.dataset.kind });
  data.records.push(r);
  if (!persist()) { data.records.pop(); return; }
  const kept = { value: text.value, extra: [...extra] };
  text.value = ''; extra = []; keepDraft(); fitText(); closePick();
  vibrate();
  renderRoom(r.id);
  scrollTo({ top: root.scrollHeight, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  const who = r.nos.map(nameOf).join(', ');
  toast(`${who} · ${KIND[r.kind]} 저장`, { undo: () => {
    const i = data.records.findIndex(x => x.id === r.id); if (i < 0) return;
    data.records.splice(i, 1);
    if (!persist()) { data.records.splice(i, 0, r); return; }
    text.value = kept.value; extra = kept.extra; keepDraft(); fitText(); renderRoom();
    toast('되돌렸습니다. 글은 쓰기 칸에 있습니다.');
  } });
});

/* ── 기록 고치기 · 지우기 ────────────────────────── */
$('log').addEventListener('click', e => { const b = e.target.closest('[data-edit]'); if (b) openEdit(b.dataset.edit); });
function openEdit(id) {
  const r = data.records.find(x => x.id === id); if (!r) return;
  editing = id;
  $('editMeta').textContent = `${longDay(r.at)} ${fmtClock(r.at)} · ${r.nos.map(n => `${n} ${nameOf(n)}`).join(', ')}${r.edited ? ' · 고침' : ''}`;
  $('editText').value = r.text;
  setEditKind(r.kind);
  $('edit').showModal();
}
function setEditKind(k) { editKind = k; document.querySelectorAll('#editKind [data-k]').forEach(b => b.setAttribute('aria-checked', b.dataset.k === k)); }
$('editKind').addEventListener('click', e => { const b = e.target.closest('[data-k]'); if (b) setEditKind(b.dataset.k); });
$('editSave').addEventListener('click', () => {
  const r = data.records.find(x => x.id === editing); const v = $('editText').value.trim();
  if (!r) return;
  if (!v) { toast('기록이 비어 있습니다. 지우려면 아래 단추를 누르세요.', { err: true }); return; }
  if (v === r.text && editKind === r.kind) { $('edit').close(); return; }
  const before = { text: r.text, kind: r.kind, edited: r.edited };
  r.text = v; r.kind = editKind; r.edited = Date.now();
  if (!persist()) { Object.assign(r, before); return; }
  $('edit').close(); renderRoom(); toast('고쳤습니다');
});
$('editDelete').addEventListener('click', () => {
  const i = data.records.findIndex(x => x.id === editing); if (i < 0) return;
  const [gone] = data.records.splice(i, 1);
  if (!persist()) { data.records.splice(i, 0, gone); return; }
  $('edit').close(); renderRoom();
  toast('지웠습니다', { undo: () => {
    data.records.splice(Math.min(i, data.records.length), 0, gone);
    if (persist()) { renderRoom(); toast('되돌렸습니다'); } else data.records.splice(data.records.indexOf(gone), 1);
  } });
});

/* ── 설정 ────────────────────────────────────────── */
async function fillSettings() {
  $('rosterText').value = rosterText(data.roster);
  rosterInfo($('rosterText').value, $('rosterInfo'));
  disarm();
  try {
    if (navigator.storage?.persisted && await navigator.storage.persisted()) {
      $('storageNote').textContent = '기록은 이 휴대폰의 브라우저 안에만 있습니다. 이 휴대폰은 저장 공간이 모자라도 기록을 지우지 않도록 허락해 두었습니다. 다만 브라우저 데이터를 지우거나 앱을 지우면 함께 사라집니다.';
    }
  } catch { /* 그대로 */ }
}
$('rosterText').addEventListener('input', e => rosterInfo(e.target.value, $('rosterInfo')));
$('rosterSave').addEventListener('click', () => {
  const { roster, bad } = parseRoster($('rosterText').value);
  if (!roster.length) { toast('명단이 비어 있습니다', { err: true }); return; }
  if (bad.length) { toast('못 읽은 줄을 먼저 고쳐 주세요', { err: true }); return; }
  const moved = rosterChanges(data.roster, roster, data.records);
  if (moved.length && !confirm('번호는 같은데 이름이 바뀐 학생이 있습니다. 지난 기록은 번호를 따라 새 이름에 붙습니다.\n\n'
    + moved.slice(0, 6).map(c => `${c.no}번: ${c.from} → ${c.to} (기록 ${c.count}개)`).join('\n')
    + (moved.length > 6 ? `\n외 ${moved.length - 6}명` : '') + '\n\n이대로 저장할까요?')) return;
  const before = data.roster;
  data.roster = roster;
  if (!persist()) { data.roster = before; return; }
  $('settings').close(); render(); toast(`명단 ${roster.length}명 저장`);
});
// 전체 지우기: 두 번 눌러야 지운다. 손이 두 번 닿는 실수를 막으려고 두 번째는 0.8초 뒤부터 받는다
let armedAt = 0, armTimer = null;
function disarm() {
  armedAt = 0; clearTimeout(armTimer);
  $('wipe').classList.remove('armed'); $('wipe').textContent = '명단과 기록 전체 지우기';
}
$('wipe').addEventListener('click', () => {
  if (!armedAt) {
    armedAt = Date.now();
    $('wipe').classList.add('armed');
    $('wipe').textContent = `한 번 더 누르면 명단 ${data.roster.length}명 · 기록 ${data.records.length}개를 지웁니다`;
    armTimer = setTimeout(disarm, 6000);
    return;
  }
  if (Date.now() - armedAt < 800) return;
  disarm();
  wipe(); data = load(); drafts = {}; changed(); room = null; homeScroll = 0;
  $('settings').close();
  history.replaceState(null, '', location.pathname + location.search); route(); toast('모두 지웠습니다');
});

/* ── 판 열고 닫기 ────────────────────────────────── */
document.addEventListener('click', e => {
  const t = e.target.closest('button'); if (!t) return;
  if (t.dataset.open === 'settings') { fillSettings(); $('settings').showModal(); }
  else if (t.hasAttribute('data-close')) t.closest('dialog').close();
});
// 판 바깥(어두운 곳)을 누르면 닫기
document.querySelectorAll('dialog.sheet').forEach(d => d.addEventListener('click', e => { if (e.target === d) d.close(); }));
$('settings').addEventListener('close', disarm);

// 다른 탭 · 앱 창에서 바꾼 내용 반영
window.addEventListener('storage', () => { data = load(); drafts = loadDrafts(); changed(); render(); });
// 아이폰 사파리에서 :active(누른 느낌)가 보이게 한다
document.addEventListener('touchstart', () => {}, { passive: true });

if ('serviceWorker' in navigator && location.protocol !== 'file:') {
  navigator.serviceWorker.register('sw.js').catch(() => { /* 오프라인 기능만 빠진다 */ });
}

route();
if (notice) toast(notice, { err: true, ms: 9000 });
