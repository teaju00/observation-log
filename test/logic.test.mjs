// node --test test/
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  parseRoster, weekStart, homeSections, searchRoster, makeRecord,
  warnByHour, validData, countKinds, recordsOf, rosterText, sanitizeData, rosterChanges,
  weekDays, dayOfWeek, weekStarts, indexByStudent, topKind, dayLabel, weekRange, fmtClock, addDays,
} from '../js/logic.js';

const at = (y, m, d, h = 9, mi = 0) => new Date(y, m - 1, d, h, mi).getTime();
const SUN = at(2026, 12, 20, 12); // 일요일
const rec = (no, kind, t, id = String(Math.random())) => ({ id, at: t, edited: null, nos: Array.isArray(no) ? no : [no], text: 'x', kind });

test('명단: 여러 모양의 줄을 읽고 번호순으로 정렬', () => {
  const { roster, bad } = parseRoster('2\t이서윤\n1 김민준\n3. 박도윤\n4번 최서연\n5, 정 하준\n\n');
  assert.deepEqual(roster.map(s => s.no), [1, 2, 3, 4, 5]);
  assert.equal(roster[4].name, '정 하준');
  assert.equal(bad.length, 0);
});

test('명단: 번호 없는 줄과 겹친 번호는 알려 줌', () => {
  const { roster, bad } = parseRoster('1 김민준\n김없음\n1 또김');
  assert.equal(roster.length, 1);
  assert.equal(bad.length, 2);
  assert.match(bad[1].why, /두 번/);
});

test('명단: 글로 되돌리면 다시 같은 명단', () => {
  const { roster } = parseRoster('1 김민준\n2 이서윤');
  assert.deepEqual(parseRoster(rosterText(roster)).roster, roster);
});

test('주 시작은 월요일 0시, 일요일도 같은 주', () => {
  assert.equal(weekStart(SUN), at(2026, 12, 14, 0));
  assert.equal(weekStart(at(2026, 12, 14, 0, 1)), at(2026, 12, 14, 0));
});

test('첫 화면: 강점 · 일상 없는 학생이 위, 지도만 있는 학생이 맨 앞', () => {
  const roster = [1, 2, 3, 4].map(no => ({ no, name: 'n' + no }));
  const records = [
    rec(2, 'good', at(2026, 12, 15)),
    rec(3, 'warn', at(2026, 12, 16)),
    rec(4, 'good', at(2026, 12, 9)), // 지난주라 세지 않음
  ];
  const { waiting, done } = homeSections(roster, records, SUN);
  assert.deepEqual(waiting.map(s => s.no), [3, 1, 4]);
  assert.equal(waiting[0].flag, true);
  assert.deepEqual(done.map(s => s.no), [2]);
});

test('첫 화면: 여러 명 기록은 각 학생 모두에게 셈', () => {
  const roster = [1, 2].map(no => ({ no, name: 'n' + no }));
  const { done } = homeSections(roster, [rec([1, 2], 'plain', at(2026, 12, 17))], SUN);
  assert.equal(done.length, 2);
});

test('찾기: 숫자는 번호 앞자리, 글자는 이름', () => {
  const roster = [1, 2, 12, 21].map(no => ({ no, name: no === 21 ? '홍은우' : '김' + no }));
  assert.deepEqual(searchRoster(roster, '1').map(s => s.no), [1, 12]);
  assert.deepEqual(searchRoster(roster, '은우').map(s => s.no), [21]);
  assert.equal(searchRoster(roster, '  ').length, 4);
});

test('기록 만들기: 빈 글 · 학생 없음 · 이상한 종류는 거절, 학생 번호 겹침은 하나로', () => {
  assert.throws(() => makeRecord({ nos: [1], text: '  ', kind: 'good' }));
  assert.throws(() => makeRecord({ nos: [], text: 'a', kind: 'good' }));
  assert.throws(() => makeRecord({ nos: [1], text: 'a', kind: 'bad' }));
  const r = makeRecord({ nos: [3, 3, 5], text: ' 인사함 ', kind: 'good', now: 5, id: 'a' });
  assert.deepEqual(r, { id: 'a', at: 5, edited: null, nos: [3, 5], text: '인사함', kind: 'good' });
});

test('시간대: 지도만 시간별로 세고 범위 밖은 따로', () => {
  const rs = [rec(1, 'warn', at(2026, 12, 15, 9)), rec(1, 'warn', at(2026, 12, 15, 9, 30)), rec(1, 'good', at(2026, 12, 15, 9)), rec(1, 'warn', at(2026, 12, 15, 20))];
  const { hours, counts, outside } = warnByHour(rs);
  assert.equal(counts[hours.indexOf(9)], 2);
  assert.equal(outside, 1);
});

test('개수와 학생별 기록', () => {
  const rs = [rec(1, 'warn', 2), rec([1, 2], 'good', 1), rec(2, 'plain', 3)];
  assert.deepEqual(countKinds(rs), { good: 1, plain: 1, warn: 1 });
  assert.deepEqual(recordsOf(rs, 1).map(r => r.at), [1, 2]);
});

test('저장 형식 확인', () => {
  assert.equal(validData({ roster: [{ no: 1, name: 'a' }], records: [rec(1, 'good', 1, 'x')] }), true);
  assert.equal(validData({ roster: [{ no: '1', name: 'a' }], records: [] }), false);
  assert.equal(validData({ roster: [], records: [{ id: 'x', at: 1, nos: [1], text: 'a', kind: 'meh' }] }), false);
  assert.equal(validData(null), false);
});

test('명단: 학번(4~5자리)은 끝 두 자리를 번호로, 따로 알려 줌', () => {
  const { roster, bad, fromId } = parseRoster('30215\t김민준\n30216 이서윤\n3101 박도윤');
  assert.deepEqual(roster.map(s => [s.no, s.name]), [[1, '박도윤'], [15, '김민준'], [16, '이서윤']]);
  assert.equal(bad.length, 0);
  assert.equal(fromId, 3);
});

test('명단: 표에서 복사한 줄은 이름 칸만 쓰고 뒤 칸은 버림', () => {
  const { roster } = parseRoster('1\t박도윤\t남\n2\t30202\t이서윤\t여');
  assert.deepEqual(roster.map(s => [s.no, s.name]), [[1, '박도윤'], [2, '이서윤']]);
});

test('읽기: 형식이 틀린 기록만 빼고 나머지는 살림', () => {
  const good = rec(1, 'good', SUN, 'a');
  const d = { version: 1, roster: [{ no: 1, name: '김' }, { no: 'x' }], records: [good, { id: 'b', kind: 'new' }] };
  const { data, dropped } = sanitizeData(d);
  assert.deepEqual(data.records, [good]);
  assert.deepEqual(data.roster, [{ no: 1, name: '김' }]);
  assert.equal(dropped, 2);
  assert.equal(sanitizeData(null).data, null);
  assert.equal(sanitizeData({ roster: 1 }).data, null);
});

test('명단 바꾸기: 같은 번호에 이름이 바뀌고 기록이 있으면 알려 줌', () => {
  const old = [{ no: 1, name: '김민준' }, { no: 2, name: '이서윤' }, { no: 3, name: '박도윤' }];
  const neu = [{ no: 1, name: '김민준' }, { no: 2, name: '김하늘' }, { no: 3, name: '이서윤' }];
  const recs = [rec(2, 'warn', SUN), rec(2, 'good', SUN), rec(1, 'good', SUN)];
  assert.deepEqual(rosterChanges(old, neu, recs), [{ no: 2, from: '이서윤', to: '김하늘', count: 2 }]);
});

test('출석부 칸: 이번 주 월~금, 요일 번호, 주 밖은 -1', () => {
  const days = weekDays(SUN);
  assert.equal(days.length, 5);
  assert.equal(days[0], at(2026, 12, 14, 0));
  assert.equal(days[4], at(2026, 12, 18, 0));
  assert.equal(dayOfWeek(at(2026, 12, 16, 10), SUN), 2);
  assert.equal(dayOfWeek(SUN, SUN), 6);
  assert.equal(dayOfWeek(at(2026, 12, 13, 23), SUN), -1);
  assert.equal(dayOfWeek(at(2026, 12, 21, 0), SUN), -1);
});

test('최근 4주 월요일과 날짜 더하기', () => {
  assert.deepEqual(weekStarts(4, SUN), [at(2026, 11, 23, 0), at(2026, 11, 30, 0), at(2026, 12, 7, 0), at(2026, 12, 14, 0)]);
  assert.equal(addDays(at(2026, 12, 31, 0), 1), at(2027, 1, 1, 0));
});

test('번호별 색인: 함께 쓴 기록은 두 학생 모두에게, 시간순', () => {
  const a = rec([1, 2], 'good', at(2026, 12, 16), 'a'), b = rec(1, 'warn', at(2026, 12, 15), 'b');
  const m = indexByStudent([a, b]);
  assert.deepEqual(m.get(1).map(r => r.id), ['b', 'a']);
  assert.deepEqual(m.get(2).map(r => r.id), ['a']);
  assert.equal(m.get(3), undefined);
});

test('칸 하나의 종류: 강점 > 일상 > 지도, 없으면 빈 글', () => {
  assert.equal(topKind([rec(1, 'warn', SUN), rec(1, 'plain', SUN)]), 'plain');
  assert.equal(topKind([rec(1, 'warn', SUN), rec(1, 'good', SUN), rec(1, 'plain', SUN)]), 'good');
  assert.equal(topKind([rec(1, 'warn', SUN)]), 'warn');
  assert.equal(topKind([]), '');
});

test('날짜 이름: 오늘 · 어제 · 요일, 다른 해는 연도까지', () => {
  assert.equal(dayLabel(at(2026, 12, 20, 8), SUN), '오늘');
  assert.equal(dayLabel(at(2026, 12, 19, 23), SUN), '어제');
  assert.equal(dayLabel(at(2026, 12, 17, 9), SUN), '12월 17일 목요일');
  assert.equal(dayLabel(at(2025, 3, 3, 9), SUN), '2025년 3월 3일 월요일');
  assert.equal(weekRange(SUN), '12월 14일 ~ 18일');
  assert.equal(weekRange(at(2026, 12, 2)), '11월 30일 ~ 12월 4일');
  assert.equal(fmtClock(at(2026, 12, 18, 13, 5)), '오후 1:05');
  assert.equal(fmtClock(at(2026, 12, 18, 0, 30)), '오전 12:30');
});
