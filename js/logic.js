// 관찰일지: 화면과 상관없는 계산만 모은 곳. 시험은 test/logic.test.mjs
export const KIND = { good: '강점', plain: '일상', warn: '지도' };
export const KINDS = Object.keys(KIND);
export const DAY = ['일', '월', '화', '수', '목', '금', '토'];
const DAY_MS = 864e5;

// 명단 붙여넣기: 한 줄에 '번호 이름'. 탭 · 쉼표 · 마침표 · 여러 칸 띄움 모두 받음.
// 표에서 복사한 줄(탭으로 나뉨)은 번호 칸과 이름 칸만 쓰고, 학번(4~5자리)은 끝 두 자리를 번호로 쓴다
export function parseRoster(text) {
  const roster = [], bad = [];
  const seen = new Set();
  let fromId = 0;
  String(text).split(/\r?\n/).forEach((raw, i) => {
    const line = raw.trim();
    if (!line) return;
    let numText, name;
    const cells = line.split('\t').map(c => c.trim()).filter(Boolean);
    if (cells.length >= 2 && /^\d+(?:번)?\.?$/.test(cells[0])) {
      numText = cells[0].replace(/\D/g, '');
      name = cells.slice(1).find(c => !/^\d+$/.test(c));
    } else {
      const m = line.match(/^(\d+)(?!\d)\s*(?:번)?[\s,.)]*\s*(.+)$/);
      if (m) { numText = m[1]; name = m[2]; }
    }
    if (!numText || !name) { bad.push({ line: i + 1, text: line, why: '번호와 이름을 찾지 못함' }); return; }
    if (numText.length > 5) { bad.push({ line: i + 1, text: line, why: '번호가 너무 김' }); return; }
    if (numText.length >= 4) { numText = numText.slice(-2); fromId += 1; }
    const no = Number(numText);
    name = name.trim().replace(/\s+/g, ' ');
    if (no < 1) { bad.push({ line: i + 1, text: line, why: '번호는 1부터' }); return; }
    if (seen.has(no)) { bad.push({ line: i + 1, text: line, why: `${no}번이 두 번 나옴` }); return; }
    seen.add(no);
    roster.push({ no, name });
  });
  roster.sort((a, b) => a.no - b.no);
  return { roster, bad, fromId };
}

// 명단을 바꿀 때: 같은 번호에 다른 이름이 들어오고 그 번호에 기록이 있으면 알려 준다
// (기록은 번호로 학생을 가리키므로, 그대로 두면 지난 기록이 새 이름에 붙는다)
export function rosterChanges(oldRoster, newRoster, records) {
  const before = new Map(oldRoster.map(s => [s.no, s.name]));
  return newRoster
    .filter(s => before.has(s.no) && before.get(s.no) !== s.name)
    .map(s => ({ no: s.no, from: before.get(s.no), to: s.name, count: records.filter(r => r.nos.includes(s.no)).length }))
    .filter(c => c.count > 0);
}

export function rosterText(roster) {
  return roster.map(s => `${s.no} ${s.name}`).join('\n');
}

// 이번 주 월요일 0시
export function weekStart(now = Date.now()) {
  const d = new Date(now);
  d.setHours(0, 0, 0, 0);
  d.setDate(d.getDate() - ((d.getDay() + 6) % 7));
  return d.getTime();
}

export function inWeek(records, now = Date.now()) {
  const w = weekStart(now);
  return records.filter(r => r.at >= w && r.at < w + 7 * DAY_MS);
}

export function recordsOf(records, no) {
  return records.filter(r => r.nos.includes(no)).sort((a, b) => a.at - b.at);
}

export function lastOf(records, no) {
  let last = null;
  for (const r of records) if (r.nos.includes(no) && (!last || r.at > last.at)) last = r;
  return last;
}

export function countKinds(records) {
  const c = { good: 0, plain: 0, warn: 0 };
  records.forEach(r => { c[r.kind] += 1; });
  return c;
}

// 첫 화면 명단 순서: 이번 주 강점 · 일상이 없는 학생(지도만 있는 학생이 먼저, 그다음 번호순),
// 그 아래 나머지(최근 기록 순)
export function homeSections(roster, records, now = Date.now()) {
  const wk = inWeek(records, now);
  const has = (no, kinds) => wk.some(r => r.nos.includes(no) && kinds.includes(r.kind));
  const waiting = [], done = [];
  roster.forEach(s => {
    if (has(s.no, ['good', 'plain'])) done.push(s);
    else waiting.push({ ...s, flag: has(s.no, ['warn']) });
  });
  waiting.sort((a, b) => (b.flag - a.flag) || (a.no - b.no));
  const lastAt = no => lastOf(records, no)?.at ?? 0;
  done.sort((a, b) => lastAt(b.no) - lastAt(a.no) || a.no - b.no);
  return { waiting, done };
}

// 첫 화면 찾기: 숫자면 그 번호, 글자면 이름에 들어 있는 학생
export function searchRoster(roster, q) {
  const t = String(q).trim();
  if (!t) return roster;
  if (/^\d+$/.test(t)) return roster.filter(s => String(s.no).startsWith(t));
  return roster.filter(s => s.name.includes(t));
}

export function warnByHour(records, from = 8, to = 17) {
  const hours = [];
  for (let h = from; h <= to; h++) hours.push(h);
  const counts = hours.map(h => records.filter(r => r.kind === 'warn' && new Date(r.at).getHours() === h).length);
  const outside = records.filter(r => r.kind === 'warn' && (new Date(r.at).getHours() < from || new Date(r.at).getHours() > to)).length;
  return { hours, counts, outside };
}

export function makeRecord({ nos, text, kind, now = Date.now(), id }) {
  if (!Array.isArray(nos) || !nos.length) throw new Error('학생이 없습니다');
  if (!KINDS.includes(kind)) throw new Error('종류가 잘못되었습니다');
  const clean = String(text).trim();
  if (!clean) throw new Error('기록이 비어 있습니다');
  return { id: id ?? newId(), at: now, edited: null, nos: [...new Set(nos)], text: clean, kind };
}

export function newId() {
  if (globalThis.crypto?.randomUUID) return crypto.randomUUID();
  return 'r' + Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
}

// 날짜에 며칠 더하기. 864e5 를 곱하지 않고 달력으로 더해 서머타임에도 0시가 어긋나지 않는다
export function addDays(t, n) { const d = new Date(t); d.setDate(d.getDate() + n); return d.getTime(); }

// 첫 화면 출석부 칸: 이번 주 월~금 0시
export function weekDays(now = Date.now()) {
  const w = weekStart(now);
  return [0, 1, 2, 3, 4].map(i => addDays(w, i));
}

// 이번 주 안에서 몇째 날인지(0 월 ~ 6 일). 이번 주 밖이면 -1
export function dayOfWeek(t, now = Date.now()) {
  const w = weekStart(now);
  if (t < w || t >= addDays(w, 7)) return -1;
  return (new Date(t).getDay() + 6) % 7;
}

// 최근 n주의 월요일 0시(오래된 주가 앞)
export function weekStarts(n, now = Date.now()) {
  const w = weekStart(now);
  const out = [];
  for (let i = n - 1; i >= 0; i--) out.push(addDays(w, -7 * i));
  return out;
}

// 학생 번호별 기록(시간순). 화면은 데이터가 바뀔 때 한 번만 만들어 두고 여러 번 꺼내 쓴다
export function indexByStudent(records) {
  const m = new Map();
  for (const r of records) {
    for (const no of r.nos) {
      let list = m.get(no);
      if (!list) m.set(no, list = []);
      list.push(r);
    }
  }
  for (const list of m.values()) list.sort((a, b) => a.at - b.at);
  return m;
}

// 여러 기록을 칸 하나로 보일 때 쓰는 종류: 강점 > 일상 > 지도
export function topKind(records) {
  let best = '';
  for (const r of records) {
    if (r.kind === 'good') return 'good';
    if (r.kind === 'plain') best = 'plain';
    else if (!best) best = 'warn';
  }
  return best;
}

// 학생 방 날짜 줄: 오늘 · 어제 · '12월 17일 목요일'(올해가 아니면 연도도)
export function dayLabel(t, now = Date.now()) {
  const d = new Date(t), n = new Date(now);
  if (sameDay(t, now)) return '오늘';
  if (sameDay(t, addDays(now, -1))) return '어제';
  const md = `${d.getMonth() + 1}월 ${d.getDate()}일 ${DAY[d.getDay()]}요일`;
  return d.getFullYear() === n.getFullYear() ? md : `${d.getFullYear()}년 ${md}`;
}

// 첫 화면 머리: '12월 14일 ~ 18일', 달이 바뀌면 '11월 30일 ~ 12월 4일'
export function weekRange(now = Date.now()) {
  const a = new Date(weekStart(now)), b = new Date(addDays(weekStart(now), 4));
  return a.getMonth() === b.getMonth()
    ? `${a.getMonth() + 1}월 ${a.getDate()}일 ~ ${b.getDate()}일`
    : `${a.getMonth() + 1}월 ${a.getDate()}일 ~ ${b.getMonth() + 1}월 ${b.getDate()}일`;
}

export function pad(n) { return String(n).padStart(2, '0'); }
// 오전 9:05 · 오후 1:40
export function fmtClock(t) { const d = new Date(t), h = d.getHours(); return `${h < 12 ? '오전' : '오후'} ${((h + 11) % 12) + 1}:${pad(d.getMinutes())}`; }
export function fmtDay(t) { const d = new Date(t); return `${d.getMonth() + 1}. ${d.getDate()}. ${DAY[d.getDay()]}`; }
export function fmtTime(t) { const d = new Date(t); return `${pad(d.getHours())}:${pad(d.getMinutes())}`; }
export function sameDay(a, b) { return new Date(a).toDateString() === new Date(b).toDateString(); }

// 저장 파일 형식 확인. 상담일지가 나중에 같은 형식을 불러온다
const okStudent = s => !!s && Number.isInteger(s.no) && typeof s.name === 'string';
const okRecord = r => !!r && typeof r.id === 'string' && Number.isFinite(r.at) && Array.isArray(r.nos)
  && r.nos.length > 0 && r.nos.every(Number.isInteger) && typeof r.text === 'string' && KINDS.includes(r.kind);

export function validData(d) {
  if (!d || typeof d !== 'object') return false;
  if (!Array.isArray(d.roster) || !Array.isArray(d.records)) return false;
  return d.roster.every(okStudent) && d.records.every(okRecord);
}

// 읽을 때: 틀린 줄만 빼고 나머지는 살린다. 뼈대부터 틀리면 data 는 null
export function sanitizeData(d) {
  if (!d || typeof d !== 'object' || !Array.isArray(d.roster) || !Array.isArray(d.records)) return { data: null, dropped: 0 };
  const roster = d.roster.filter(okStudent), records = d.records.filter(okRecord);
  const dropped = (d.roster.length - roster.length) + (d.records.length - records.length);
  return { data: { ...d, version: 1, roster, records }, dropped };
}
