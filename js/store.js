// 관찰일지: 이 휴대폰 브라우저 저장소에만 저장한다. 서버로 보내는 코드는 없다.
import { validData } from './logic.js';

const KEY = 'observation-log.v1';
const EMPTY = () => ({ version: 1, roster: [], records: [] });

export function load() {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return EMPTY();
    const d = JSON.parse(raw);
    return validData(d) ? { version: 1, ...d } : EMPTY();
  } catch {
    return EMPTY();
  }
}

export function save(data) {
  try {
    localStorage.setItem(KEY, JSON.stringify(data));
    return true;
  } catch {
    return false;
  }
}

export function wipe() {
  localStorage.removeItem(KEY);
}

// 브라우저가 저장 공간이 모자랄 때 지우지 않도록 요청(설치한 앱에서 잘 받아 줌)
export async function askPersist() {
  try {
    if (navigator.storage?.persist && !(await navigator.storage.persisted())) await navigator.storage.persist();
  } catch { /* 지원하지 않으면 그냥 둔다 */ }
}
