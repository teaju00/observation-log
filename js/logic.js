// 관찰일지: 화면과 상관없는 계산만 모은 곳. 시험은 test/logic.test.mjs
export const KIND = { good: '좋음', plain: '그냥', warn: '지적' };
export const KINDS = Object.keys(KIND);
export const DAY = ['일', '월', '화', '수', '목', '금', '토'];
const DAY_MS = 864e5;

// 명단 붙여넣기: 한 줄에 '번호 이름'. 탭 · 쉼표 · 마침표 · 여러 칸 띄움 모두 받음
export function parseRoster(text) {
  const roster = [], bad = [];
  const seen = new Set();
  String(text).split(/\r?\n/).forEach((raw, i) => {
    const line = raw.trim();
    if (!line) return;
    const m = line.match(/^(\d{1,3})\s*(?:번)?[\s,.\t)]*\s*(.+)$/);
    if (!m) { bad.push({ line: i + 1, text: line, why: '번호와 이름을 찾지 못함' }); return; }
    const no = Number(m[1]);
    const name = m[2].trim().replace(/\s+/g, ' ');
    if (no < 1) { bad.push({ line: i + 1, text: line, why: '번호는 1부터' }); return; }
    if (seen.has(no)) { bad.push({ line: i + 1, text: line, why: `${no}번이 두 번 나옴` }); return; }
    seen.add(no);
    roster.push({ no, name });
  });
  roster.sort((a, b) => a.no - b.no);
  return { roster, bad };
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

// 첫 화면 명단 순서: 이번 주 좋음 · 그냥이 없는 학생(지적만 있는 학생이 먼저, 그다음 번호순),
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

export function pad(n) { return String(n).padStart(2, '0'); }
export function fmtDay(t) { const d = new Date(t); return `${d.getMonth() + 1}. ${d.getDate()}. ${DAY[d.getDay()]}`; }
export function fmtTime(t) { const d = new Date(t); return `${pad(d.getHours())}:${pad(d.getMinutes())}`; }
export function sameDay(a, b) { return new Date(a).toDateString() === new Date(b).toDateString(); }

// 저장 파일 형식 확인. 상담일지가 나중에 같은 형식을 불러온다
export function validData(d) {
  if (!d || typeof d !== 'object') return false;
  if (!Array.isArray(d.roster) || !Array.isArray(d.records)) return false;
  const okStudent = s => Number.isInteger(s.no) && typeof s.name === 'string';
  const okRecord = r => typeof r.id === 'string' && Number.isFinite(r.at) && Array.isArray(r.nos)
    && r.nos.every(Number.isInteger) && typeof r.text === 'string' && KINDS.includes(r.kind);
  return d.roster.every(okStudent) && d.records.every(okRecord);
}
