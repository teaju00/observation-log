// 관찰일지: 이 휴대폰 브라우저 저장소에만 저장한다. 서버로 보내는 코드는 없다.
import { sanitizeData } from './logic.js';

const KEY = 'observation-log.v1';
const EMPTY = () => ({ version: 1, roster: [], records: [] });

// 읽지 못한 것은 지우지 않고 다른 이름으로 따로 둔다. notice 가 있으면 화면이 알려 준다
export let notice = null;
function keepAside(raw) {
  try { localStorage.setItem(`${KEY}.broken-${Date.now()}`, raw); return true; } catch { return false; }
}
export function load() {
  notice = null;
  let raw = null;
  try { raw = localStorage.getItem(KEY); } catch { return EMPTY(); }
  if (!raw) return EMPTY();
  let parsed;
  try { parsed = JSON.parse(raw); } catch { parsed = null; }
  const { data, dropped } = sanitizeData(parsed);
  if (data && !dropped) return data;
  const kept = keepAside(raw);
  notice = data
    ? `읽지 못한 기록 ${dropped}개를 빼고 열었습니다.` + (kept ? ' 원래 내용은 따로 보관했습니다.' : '')
    : '저장된 기록을 읽지 못했습니다.' + (kept ? ' 원래 내용은 지우지 않고 따로 보관했습니다.' : '');
  if (data) save(data);
  else if (kept) { try { localStorage.removeItem(KEY); } catch { /* 그대로 둔다 */ } }
  return data ?? EMPTY();
}

export function save(data) {
  try {
    localStorage.setItem(KEY, JSON.stringify(data));
    return true;
  } catch {
    return false;
  }
}

const DRAFTS = 'observation-log.drafts';
export function loadDrafts() {
  try { const d = JSON.parse(localStorage.getItem(DRAFTS)); return d && typeof d === 'object' ? d : {}; } catch { return {}; }
}
export function saveDrafts(d) {
  try { localStorage.setItem(DRAFTS, JSON.stringify(d)); } catch { /* 적던 글은 못 남겨도 기록에는 영향 없음 */ }
}

export function wipe() {
  localStorage.removeItem(KEY);
  localStorage.removeItem(DRAFTS);
}

// 브라우저가 저장 공간이 모자랄 때 지우지 않도록 요청(설치한 앱에서 잘 받아 줌)
export async function askPersist() {
  try {
    if (navigator.storage?.persist && !(await navigator.storage.persisted())) await navigator.storage.persist();
  } catch { /* 지원하지 않으면 그냥 둔다 */ }
}
