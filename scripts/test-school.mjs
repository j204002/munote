// 학교대항전 웹 공유 페이지 · 공식 규칙 · 링크 그림 검사 — node scripts/test-school.mjs
// 그리기 함수(school/school.js)를 브라우저 없이 부른다. 가짜 문서(FakeDoc)로 글이 어떻게 놓이는지 본다.
import { readFileSync, readdirSync, existsSync, mkdtempSync, copyFileSync, rmSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import assert from 'node:assert/strict';

const abs = (p) => fileURLToPath(new URL(p, import.meta.url));
const read = (p) => readFileSync(abs(p), 'utf8');

let n = 0;
const eq = (got, want, name) => { assert.deepEqual(got, want, name); n++; };
const ok = (cond, name) => { assert.ok(cond, name); n++; };

const mod = await import(pathToFileURL(abs('../school/school.js')).href);
const { SUPABASE_URL, ANON_KEY, fetchPublic, viewModel, render, formatHours, formatKst, codeFromSearch, GO_LINK } = mod;

// ── 공개 값 ──
ok(/^https:\/\/[a-z0-9]+\.supabase\.co$/.test(SUPABASE_URL), 'SUPABASE_URL은 공개 주소');
ok(typeof ANON_KEY === 'string' && ANON_KEY.length > 20, 'ANON_KEY(앱이 싣는 공개 값)');
ok(!/service_role|secret/i.test(ANON_KEY), '비공개 키가 아니다');

// ── 시간 글: 앱 formatHours와 같은 규칙 ──
eq(formatHours(0), '0', '0초');
eq(formatHours(-5), '0', '음수');
eq(formatHours(1), '0.1', '아주 짧아도 0.1');
eq(formatHours(3600), '1', '1시간');
eq(formatHours(5400), '1.5', '1.5시간');
eq(formatHours(36000), '10', '10시간');
eq(formatHours(45000), '12.5', '12.5시간');
eq(formatHours(223 * 3600), '223', '223시간');

// ── 계산 시각: 한국 시간 M/D HH:mm — 기계의 시간대와 상관없이 ──
eq(formatKst(Date.parse('2027-01-05T05:07:00Z')), '1/5 14:07', 'UTC 05:07 → KST 14:07');
eq(formatKst(Date.parse('2027-01-31T15:30:00Z')), '2/1 00:30', '날짜가 넘어가는 경우');
eq(formatKst(Date.parse('2027-01-05T00:00:00Z')), '1/5 09:00', '두 자리 시각');
eq(formatKst(null), '', '시각 없음');
eq(formatKst('garbage'), '', '이상한 값');

// ── 주소 꼬리에서 학교 코드 ──
eq(codeFromSearch('?code=S1234567'), 'S1234567', 'code');
eq(codeFromSearch('?s=U-SNU'), 'U-SNU', 's도 받는다(설계 §8.2 표기)');
eq(codeFromSearch(''), null, '없음');
eq(codeFromSearch('?code='), null, '빈 값');
eq(codeFromSearch('?code=<script>'), null, '이상한 글자는 null');
eq(codeFromSearch('?code=' + 'A'.repeat(40)), null, '너무 긴 값은 null');

// ── 서버 응답 가짜 ──
const NOW = Date.parse('2027-01-10T03:00:00Z'); // KST 1/10 12:00
const row = (rank, short, sec, members, extra = {}) => ({ code: 'S' + rank + '00', short_name: short, name: short + ' 정식', rank, total_sec: sec, members, ...extra });
const secondary = [row(1, '선화예고', 900000, 30), row(2, '부산예고', 800000, 25), row(3, '서울예고', 700000, 20)];
const university = [row(1, '한예종', 1200000, 40), row(2, '한양대', 600000, 18)];
const BASE = {
  enabled: true,
  starts_at: '2026-12-31T15:00:00+00:00', ends_at: '2027-01-31T15:00:00+00:00', final_at: '2027-02-01T03:00:00+00:00',
  results_published: false, computed_at: '2027-01-10T02:07:00+00:00', is_final: false,
  school: null, leagues: { secondary, university },
};
const mySchool = { code: 'S200', short_name: '부산예고', name: '부산예고 정식', league: 'secondary', rank: 2, total_sec: 800000, members: 25,
  above: { rank: 1, short_name: '선화예고', gap_sec: 100000 } };

// 1) 꺼짐 → off
eq(viewModel({ enabled: false }, null, NOW).state, 'off', '꺼짐');
eq(viewModel(null, null, NOW).state, 'off', '응답이 비어도 안내만');
eq(viewModel({ enabled: false, school: mySchool, leagues: { secondary } }, 'S200', NOW).top ?? [], [], '꺼짐이면 순위를 담지 않는다');

// 2) 틀린 코드 / 코드 없음 → board
const vBoard = viewModel({ ...BASE, school: null }, 'WRONG', NOW);
eq(vBoard.state, 'board', '틀린 코드');
eq(viewModel({ ...BASE }, null, NOW).state, 'board', '코드 없음');
eq(vBoard.school, null, '학교 카드 없음');
eq(vBoard.boards.secondary.length, 3, '중·고 순위');
eq(vBoard.boards.university.length, 2, '대학 순위');

// 3) 맞는 코드 → school
const vSchool = viewModel({ ...BASE, school: mySchool }, 'S200', NOW);
eq(vSchool.state, 'school', '맞는 코드');
eq(vSchool.league, 'secondary', '학교의 리그');
eq(vSchool.top.map((r) => r.short_name), ['선화예고', '부산예고', '서울예고'], '그 리그 위 10');
eq(vSchool.school, { short_name: '부산예고', league: 'secondary', rank: 2, total_sec: 800000, members: 25,
  above: { rank: 1, short_name: '선화예고', gap_sec: 100000 } }, '학교 카드 필드만');
eq(vSchool.computedAt, Date.parse('2027-01-10T02:07:00+00:00'), '계산 시각');
eq(vSchool.daysLeft, 22, '끝까지 며칠(1/10 12시 → 2/1 0시 = 21.5일 → 22)');
eq(vSchool.phase, 'live', '대항전 기간 중');
eq(viewModel({ ...BASE }, null, Date.parse('2026-12-30T00:00:00Z')).phase, 'before', '시작 전');
eq(viewModel({ ...BASE }, null, Date.parse('2027-02-02T00:00:00Z')).phase, 'ended', '끝남');
eq(viewModel({ ...BASE }, null, Date.parse('2027-02-02T00:00:00Z')).daysLeft, 0, '끝나면 0일');

// 4) 사람 정보가 섞여 와도 담지 않는다(허용 목록)
const dirty = {
  ...BASE, display_name: 'LEAK_TOP', user_id: 'LEAK_UID_TOP',
  school: { ...mySchool, display_name: 'LEAK_NAME', user_id: 'LEAK_UID', email: 'leak@x.y', above: { ...mySchool.above, display_name: 'LEAK_ABOVE', user_id: 'LEAK_UID2' } },
  classmates: [{ display_name: 'LEAK_MATE', user_id: 'LEAK_UID3', jan_sec: 5 }],
  leagues: {
    secondary: secondary.map((r) => ({ ...r, display_name: 'LEAK_ROW', user_id: 'LEAK_UID4', nickname: 'LEAK_NICK' })),
    university: university.map((r) => ({ ...r, user_id: 'LEAK_UID5' })),
  },
};
for (const code of ['S200', null]) {
  const dump = JSON.stringify(viewModel(dirty, code, NOW));
  ok(!/LEAK|leak@|display_name|user_id|nickname|email|classmates/.test(dump), `사람 정보는 결과에 없다(code=${code})`);
}

// ── 가짜 문서 — textContent·createElement만 쓰는지 본다 ──
class FakeNode {
  constructor(tag) { this.tag = tag; this.children = []; this.attrs = {}; this._text = ''; this.className = ''; }
  set textContent(v) { this._text = String(v); this.children = []; }
  get textContent() { return this._text + this.children.map((c) => c.textContent).join(''); }
  setAttribute(k, v) { this.attrs[k] = String(v); }
  append(...xs) { for (const x of xs) this.children.push(typeof x === 'string' ? Object.assign(new FakeNode('#text'), { _text: x }) : x); }
  appendChild(x) { this.children.push(x); return x; }
  replaceChildren(...xs) { this.children = []; this._text = ''; this.append(...xs); }
  all() { return [this, ...this.children.flatMap((c) => c.all())]; }
}
function fakeDoc() {
  const root = new FakeNode('main');
  const doc = {
    createElement: (t) => new FakeNode(t),
    createTextNode: (t) => Object.assign(new FakeNode('#text'), { _text: String(t) }),
    getElementById: (id) => (id === 'app' ? root : null),
  };
  Object.defineProperty(doc, 'innerHTML', { set() { throw new Error('innerHTML 금지'); } });
  return { doc, root };
}
const draw = (vm) => { const { doc, root } = fakeDoc(); render(doc, vm); return root; };
const links = (root) => root.all().filter((x) => x.tag === 'a').map((x) => x.attrs.href);

// off — 안내 한 줄만(버튼·순위 없음)
const rOff = draw(viewModel({ enabled: false }, null, NOW));
ok(/학교대항전/.test(rOff.textContent) && /지금은/.test(rOff.textContent), '꺼짐: 안내 한 줄');
eq(links(rOff), [], '꺼짐: 스토어 버튼 없음');
ok(!/위/.test(rOff.textContent), '꺼짐: 순위 없음');

// board — 리그 순위만(학교 카드 없음)
const rBoard = draw(vBoard);
ok(rBoard.textContent.includes('선화예고') && rBoard.textContent.includes('한예종'), 'board: 두 리그 순위');
ok(!/\d위 \S+까지/.test(rBoard.textContent), 'board: 학교 카드(위 학교까지) 없음');
ok(rBoard.textContent.includes('끝까지 22일'), 'board: 끝까지 n일');

// 대학 줄이 비면 대학교 순위판을 그리지 않는다(1회는 중·고등학교만)
{
  const vSec = viewModel({ ...BASE, leagues: { secondary, university: [] } }, null, NOW);
  const rSec = draw(vSec);
  ok(rSec.textContent.includes('중·고등학교 순위') && rSec.textContent.includes('선화예고'), '중·고등학교 순위판은 항상');
  ok(!rSec.textContent.includes('대학교'), '대학 줄이 없으면 대학교 순위판 없음');
  const rNone = draw(viewModel({ ...BASE, leagues: { secondary } }, null, NOW));
  ok(!rNone.textContent.includes('대학교'), 'university 칸이 없어도 그린다');
}

// school — 학교 카드 + 그 리그 순위
const rSchool = draw(vSchool);
const t = rSchool.textContent;
ok(t.includes('부산예고') && t.includes('2위') && t.includes('222.2시간') && t.includes('25명'), 'school: 이름·순위·합계·인원');
ok(t.includes('1위 선화예고까지 27.8시간'), 'school: 위 학교까지');
ok(t.includes('1/10 11:07 계산'), 'school: 계산 시각(KST)');
ok(t.includes('끝까지 22일'), 'school: 끝까지 n일');
ok(t.includes('중·고등학교') && !t.includes('한예종'), 'school: 내 리그 순위만');
ok(t.includes('앱 받고 우리 학교에 시간 보태기'), 'school: 받기 안내');
ok(t.includes('닉네임은 앱 안에서, 같은 학교 참여자 중 서로 친구인 사람에게만 보여요.'), 'school: 닉네임 안내');
ok(t.includes('만 14세 이상 회원만 참여할 수 있어요.'), 'school: 14세 이상 안내');
ok(t.indexOf('만 14세 이상 회원만') < t.indexOf('닉네임은 앱 안에서'), 'school: 14세 줄이 닉네임 줄보다 먼저');
eq(links(rSchool), [GO_LINK], '스토어 버튼은 go 링크 하나');
eq(GO_LINK, '../go/?utm_source=school&utm_medium=share&utm_campaign=school_battle_2027', 'go 링크(유입 표시)');

// 1위면 위 학교가 없다
const vFirst = viewModel({ ...BASE, school: { ...mySchool, rank: 1, above: null } }, 'S200', NOW);
ok(draw(vFirst).textContent.includes('지금 1위'), '1위 문구');


// ── 1월 1일 0시부터 첫 연습이 계산될 때까지: 연습 시간이 0인 학교는 서버가 순위를 비워 보낸다(rank null · 0112) ──
// 빈 순위를 0으로 읽어 "0위"·"지금 1위예요"가 나오면 안 된다(전체 코드 리뷰 A8-01, 2026-12-22)
{
  const zero = [{ ...row(1, '선화예고', 0, 30), rank: null }, { ...row(2, '부산예고', 0, 25), rank: null }];
  const zeroSchool = { ...mySchool, rank: null, total_sec: 0, above: null };
  const vm = viewModel({ ...BASE, school: zeroSchool, leagues: { secondary: zero, university } }, 'S200', NOW);
  eq(vm.school.rank, null, '빈 순위는 null 그대로(0이 아니다)');
  eq(vm.top.map((r) => r.rank), [null, null], '순위판 줄의 빈 순위도 null 그대로');
  const x = draw(vm).textContent;
  ok(!/\d+위|null|undefined|NaN/.test(x), '빈 순위: "0위"·"1위"·null 글자 없음');
  ok(!x.includes('지금 1위'), '빈 순위: "지금 1위예요" 없음');
  ok(x.includes('아직 순위가 없어요.'), '빈 순위: 카드에 아직 순위가 없다는 안내');
  ok(x.includes('부산예고') && x.includes('25명') && x.includes('선화예고'), '빈 순위: 학교 이름과 인원은 그대로');
  const b = draw(viewModel({ ...BASE, leagues: { secondary: zero, university } }, null, NOW));
  eq(b.all().filter((e) => e.className === 'rank').map((e) => e.textContent), ['-', '-', '1위', '2위'], '전체 순위판: 빈 순위는 - · 시간이 있는 리그는 그대로');
  // 옛 서버(0112 적용 전)가 순위를 보내면 그대로 그린다 — 웹이 먼저 게시돼도 안 깨진다
  ok(draw(viewModel({ ...BASE, school: { ...mySchool, rank: 1, total_sec: 0, above: null } }, 'S200', NOW)).textContent.includes('1위'), '옛 서버 모양(1위 · 0초)도 안 깨진다');
  // 위 학교에 시간이 있어도 내 학교가 0초면 순위가 없다
  const y = draw(viewModel({ ...BASE, school: { ...mySchool, rank: null, total_sec: 0 } }, 'S200', NOW)).textContent.split('순위가 없어요')[0];
  ok(!/\d위|지금 1위/.test(y.split('부산예고')[1] ?? ''), '0초 학교: 카드에 순위 글자 없음');
  // 순위로 읽을 수 없는 값은 모두 빈 순위다 — 0위는 없다
  for (const bad of [undefined, 0, '', 'x', -1, NaN]) eq(viewModel({ ...BASE, school: { ...mySchool, rank: bad } }, 'S200', NOW).school.rank, null, `순위가 아닌 값(${String(bad)})은 null`);
  eq(viewModel({ ...BASE, school: { ...mySchool, rank: '3' } }, 'S200', NOW).school.rank, 3, '숫자 글자는 숫자로');
  // 결과 발표 뒤에는 '아직'이라고 하지 않는다
  const fin = draw(viewModel({ ...BASE, school: zeroSchool, results_published: true, is_final: true, leagues: { secondary: zero, university } }, 'S200', Date.parse('2027-02-02T00:00:00Z'))).textContent;
  ok(fin.includes('순위가 없어요.') && !fin.includes('아직') && !/\d+위/.test(fin), '발표 뒤 빈 순위: 아직 없이 "순위가 없어요."');
}

// ── 시작 전 · 끝난 뒤(결과 발표 전) · 발표 뒤 — 앱과 같이 live·발표 뒤에만 순위 ──
{
  const BEFORE = Date.parse('2026-12-30T00:00:00Z'); // KST 12/30 → 시작까지 2일
  const AFTER = Date.parse('2027-02-02T00:00:00Z');
  const rankish = (txt) => /\d+위|시간|지금 1위|까지 \d/.test(txt.split('앱 받고')[0].replace(/시작까지 \d+일/, ''));
  for (const [label, data, code] of [['학교', { ...BASE, school: mySchool }, 'S200'], ['전체', { ...BASE }, null]]) {
    const r = draw(viewModel(data, code, BEFORE));
    const x = r.textContent;
    ok(x.includes('제1회 학교대항전 · 시작까지 2일'), `시작 전(${label}): 머리글`);
    ok(x.includes('순위는 1월 1일부터 보여요.'), `시작 전(${label}): 순위 자리 안내`);
    ok(!rankish(x) && !x.includes('선화예고') && !x.includes('한예종'), `시작 전(${label}): 순위·합계·학교 줄 없음`);
    ok(!r.all().some((e) => e.tag === 'ol'), `시작 전(${label}): 순위 목록 없음`);
    if (code) {
      ok(x.includes('부산예고') && x.includes('25명 참여') && x.includes('1월 1일 시작') && x.includes('중·고등학교'), '시작 전: 학교 카드(이름·n명 참여·1월 1일 시작)');
      ok(!x.includes('2위') && !x.includes('222.2') && !x.includes('지금 1위'), '시작 전: 카드에 순위·합계 없음');
    }
    ok(x.includes('앱 받고 우리 학교에 시간 보태기'), `시작 전(${label}): 받기 안내는 그대로`);
  }
  for (const published of [false]) {
    for (const [label, code, school] of [['학교', 'S200', mySchool], ['전체', null, null]]) {
      for (const isFinal of [false, true]) {
        const r = draw(viewModel({ ...BASE, school, results_published: published, is_final: isFinal }, code, AFTER));
        const x = r.textContent;
        ok(x.includes('제1회 학교대항전 · 대항전 기간이 끝났어요') && !x.includes('최종 결과'), `끝남·발표 전(${label}, final=${isFinal}): 머리글`);
        ok(x.includes('집계 중이에요.') && x.includes('결과는 2월 1일에 알려 드려요.'), `끝남·발표 전(${label}): 집계 안내 두 줄`);
        ok(!rankish(x) && !x.includes('선화예고') && !r.all().some((e) => e.tag === 'ol'), `끝남·발표 전(${label}): 순위 없음`);
        if (code) ok(x.includes('부산예고') && x.includes('25명 참여') && !x.split('앱 받고')[0].includes('시간'), '끝남·발표 전: 카드는 이름·n명 참여만');
      }
    }
  }
  const pub = draw(viewModel({ ...BASE, school: mySchool, results_published: true, is_final: true }, 'S200', AFTER)).textContent;
  ok(pub.includes('제1회 학교대항전 · 최종 결과') && pub.includes('2위') && pub.includes('선화예고'), '발표 뒤: 최종 결과 + 순위');
  const pubNoFinal = draw(viewModel({ ...BASE, results_published: true, is_final: false }, null, AFTER)).textContent;
  ok(pubNoFinal.includes('최종 결과') && pubNoFinal.includes('선화예고'), '발표 뒤: results_published만으로 최종 결과');
  const liveT = draw(vSchool).textContent;
  ok(liveT.includes('제1회 학교대항전 · 끝까지 22일') && liveT.includes('2위') && liveT.includes('222.2시간') && !liveT.includes('1월 1일 시작'), '진행 중은 그대로');
}

// 오류 — 짧은 한 줄
const rErr = draw({ state: 'error' });
ok(rErr.textContent.includes('잠시 뒤 다시 열어 주세요.'), '오류 문구');
eq(links(rErr), [], '오류: 버튼 없음');

// 다시 그려도 쌓이지 않는다
{ const { doc, root } = fakeDoc(); render(doc, vSchool); const a = root.textContent; render(doc, vSchool); eq(root.textContent, a, '두 번 그려도 같다'); }

// ── 가져오기 ──
{
  const calls = [];
  const okFetch = async (url, init) => { calls.push({ url, init }); return { ok: true, status: 200, json: async () => ({ enabled: false }) }; };
  eq(await fetchPublic('S200', okFetch), { enabled: false }, '응답 JSON을 돌려준다');
  eq(calls[0].url, `${SUPABASE_URL}/rest/v1/rpc/school_battle_public`, '주소');
  eq(calls[0].init.method, 'POST', 'POST');
  eq(JSON.parse(calls[0].init.body), { p_school_code: 'S200' }, '본문');
  eq(calls[0].init.headers.apikey, ANON_KEY, 'apikey');
  eq(calls[0].init.headers.Authorization, `Bearer ${ANON_KEY}`, 'Authorization');
  eq(calls[0].init.headers['Content-Type'], 'application/json', 'Content-Type');
  ok(calls[0].init.signal && typeof calls[0].init.signal.aborted === 'boolean', '시간 제한 신호(AbortController)');
  await fetchPublic('', okFetch);
  eq(JSON.parse(calls[1].init.body), { p_school_code: null }, '빈 코드는 null');
  await fetchPublic(null, okFetch);
  eq(JSON.parse(calls[2].init.body), { p_school_code: null }, 'null도 null');
  await assert.rejects(fetchPublic('S1', async () => ({ ok: false, status: 500, json: async () => ({}) })), '서버 오류는 던진다'); n++;
  await assert.rejects(fetchPublic('S1', async () => { throw new TypeError('offline'); }), '네트워크 오류는 던진다'); n++;
  const hang = (url, init) => new Promise((_, rej) => init.signal.addEventListener('abort', () => rej(new Error('aborted'))));
  const t0 = Date.now();
  await assert.rejects(fetchPublic('S1', hang, 30), '시간이 지나면 끊는다'); n++;
  ok(Date.now() - t0 < 2000, '끊기가 빠르다');
}

// ── 페이지 규칙 ──
const page = read('../school/index.html');
const rules = read('../school/rules/index.html');
const js = read('../school/school.js');
for (const [name, h] of [['school/index.html', page], ['school/rules/index.html', rules]]) {
  ok(/<meta name="robots" content="noindex, nofollow"/.test(h), `${name}: noindex`);
  ok(/<html lang="ko">/.test(h), `${name}: 한국어`);
}
ok(/<meta property="og:image" content="https:\/\/oneumart\.com\/munote\/img\/school-battle-og-v2\.png"/.test(page), 'og:image는 https 절대 주소');
ok(/<meta property="og:title" content="우리 학교 연습 순위는\?"/.test(page), 'og:title');
ok(/<meta property="og:description" content="MU:note 제1회 학교대항전"/.test(page), 'og:description')
ok(page.includes('<title>MU:note 제1회 학교대항전</title>') && page.includes('<meta name="description" content="MU:note 제1회 학교대항전"'), '공유 페이지 title·description 제1회')
ok(rules.includes('<title>MU:note 제1회 학교대항전 공식 규칙</title>') && rules.includes('<h1>MU:note 제1회 학교대항전 공식 규칙</h1>'), '규칙 title·h1 제1회')
ok(!js.includes('1월 학교대항전') && !page.includes('1월 학교대항전') && !rules.includes('1월 학교대항전'), '1월 학교대항전 이름이 남지 않았다');
ok(/<script type="module" src="school\.js\?v=\d+"><\/script>/.test(page), 'school.js를 module로');
ok(!read('../sitemap.xml').includes('/munote/school'), 'sitemap에 없음');
ok(!/innerHTML|outerHTML|insertAdjacentHTML|document\.write/.test(js), 'school.js에 innerHTML류 없음');
ok(!/eval\(|new Function/.test(js), 'school.js에 eval 없음');
// 2026-12-23 대표님 "특별한 이벤트니까 이것만 형형색색인거야. 이건 예외인거지" — 공유 페이지만 색이 있고 규칙 페이지는 흑백 그대로
ok(!/style>|#[0-9a-fA-F]{3,6}\b/.test(page), 'school/index.html: 색은 school.css 한 곳에만');
ok(!/innerHTML|outerHTML|insertAdjacentHTML|document\.write|eval\(|new Function/.test(read('../school/scenes.js')), 'scenes.js에 innerHTML류·eval 없음');
ok(!/#[0-9a-fA-F]{3,6}/.test(rules.replace(/#(fafafa|111|8e8e8e|fff|ffffff|e5e5e5|ebebeb|privacy)\b/gi, '')), '규칙 페이지: 흑백 밖 색 없음');

// ── 공식 규칙: 설계 §8.2 순서 ──
const order = ['주최', '기간', '참여 자격', '세는 법', '참여 학교', '선물', '발표', '학교 변경', '참여 취소', '부정 기록', '가입 전', '개인정보', 'Apple', '문의처'];
const heads = [...rules.matchAll(/<h2[^>]*>([^<]+)<\/h2>/g)].map((m) => m[1]);
let at = -1;
for (const key of order) {
  const i = heads.findIndex((h, idx) => idx > at && h.includes(key));
  ok(i > at, `규칙 순서: ${key} (제목 목록: ${heads.join(' | ')})`);
  at = i;
}
ok(rules.includes('Apple은 이 이벤트의 후원사가 아니며 관련이 없습니다.'), 'Apple 문장 그대로');
ok(rules.includes('2027'), '2027');
ok(rules.includes('가입한 뒤'), '가입한 뒤');
ok(rules.includes('munote@oneumart.com'), '문의처');
ok(/주최[\s\S]{0,200}munote/.test(rules), '주최 munote');
ok(/id="privacy"/.test(rules), '#privacy 구역');
ok(rules.includes('2027년 3월 31일까지 보관한 뒤 지워요.'), '보관 기한(앱 동의 글과 같다)');
ok(rules.includes('부정 기록으로 쌓은 시간이 확인되면 그 참여자의 1월 시간 전체를 빼고 다시 계산하며, 선물에서 제외할 수 있습니다.'), '부정 기록 문장(1월 시간 전체 빼기)');
ok(rules.includes('<li>최종 계산: 2027년 2월 1일 12시(한국 시간)</li>'), '최종 계산에 (한국 시간)');
ok(rules.includes('연습 음표와 같은 기준으로 인정된 시간만 세요. 같은 시간에 겹친 기록은 한 번만 세고, 끝난 지 7일이 지나 올라온 기록은 세지 않아요.'), '세는 법: 인정 기준·겹침·7일');
ok(rules.includes('최종 계산 시각까지 올라온 기록만 세요(인터넷이 꺼져 있어 늦게 올라온 기록은 세지 않아요).'), '세는 법: 최종 계산 시각까지');
ok(rules.includes('합계가 같아 1위 학교가 둘 이상이면 그 학교들 모두 같은 기준으로 선물을 드려요.'), '선물: 동점 1위');
ok(rules.includes('선물은 모두 MU:note 앱 안에서 쓰는 아이템이에요. 현금으로 바꾸거나 다른 계정에 넘길 수 없고, 받기 전에 계정을 지우면 받을 수 없어요.'), '선물: 앱 안 아이템');
ok(rules.includes('<p>부정 기록으로 쌓은 시간이 확인되면'), '부정 기록 문장이 이 말로 시작한다');
ok(rules.includes('이번 1회 학교대항전은 중·고등학교만 참여할 수 있어요.'), '참여 학교 문장');
ok(rules.includes('<p>만 14세 이상 MU:note 회원 가운데 중·고등학교 학생이면 참여할 수 있어요. 회원 한 명이 학교 하나로 한 번 참여합니다.</p>'), '참여 자격 문단(한 문장으로)');
ok((rules.match(/참여할 수 있어요/g) || []).length === 2, '참여할 수 있어요는 참여 학교·참여 자격에 한 번씩');
ok(rules.includes('1등 학교 상품은 무쵸 옷이에요. 정말 특별하게 1등 학교 교복으로 무쵸 옷을 만들어 드립니다(+ 추가 시크릿 선물).'), '선물 문장(대표님 글)');
ok(rules.includes('대항전 기간: 2027년 1월 1일 0시부터 2027년 1월 31일 24시까지(한국 시간)'), '기간 줄');
// 서버 0118(2027-01-01)부터 10분마다 계산한다 — 서버 시간표가 바뀌면 이 글도 같이 바꾼다
ok(rules.includes('합계는 10분마다 업데이트하고,') && !rules.includes('1시간마다 업데이트') && !rules.includes('다시 계산하고'), '업데이트 표현');
ok(!/대학교|과잠|리그/.test(rules), '규칙에 대학교·과잠·리그 없음');
ok(!/겨루|겨뤄/.test(rules + js + page), '겨루다 표현 없음(규칙·school.js·공유 페이지)');
ok(!/2회/.test(rules), '2회 약속 없음');
ok(rules.includes('2027년 1월 1일') && rules.includes('2027년 2월 1일'), '기간 날짜(설정 기본값)');
ok(rules.includes('만 14세 이상'), '만 14세 이상');
ok(rules.includes('10시간') && rules.includes('1시간'), '하루 10시간 · 참여 뒤 1시간');
ok(!/@(?!oneumart\.com)[a-z0-9.-]+\.[a-z]+/i.test(page + rules), '문의 메일 말고 다른 메일 없음');
ok(!/\b0\d{1,2}-\d{3,4}-\d{4}\b/.test(page + rules), '전화번호 없음');

// ── 버튼 글: 끝난 뒤(집계 중·발표 뒤)는 "MU:note 받기" + 참여 안내 두 줄 없음, 시작 전·진행 중은 그대로 ──
{
  const LIVE = NOW;
  const BEFORE2 = Date.parse('2026-12-30T00:00:00Z');
  const AFTER2 = Date.parse('2027-02-02T00:00:00Z');
  const JOIN = '앱 받고 우리 학교에 시간 보태기';
  const L14 = '만 14세 이상 회원만 참여할 수 있어요.';
  const LNICK = '닉네임은 앱 안에서, 같은 학교 참여자 중 서로 친구인 사람에게만 보여요.';
  const btn = (root) => root.all().find((x) => x.tag === 'a');
  for (const [label, published] of [['집계 중', false], ['발표 뒤', true]]) {
    const r = draw(viewModel({ ...BASE, school: mySchool, results_published: published, is_final: published }, 'S200', AFTER2));
    const x = r.textContent;
    eq(btn(r).textContent, 'MU:note 받기', `끝남(${label}): 버튼 글`);
    eq(links(r), [GO_LINK], `끝남(${label}): 같은 go 링크`);
    ok(!x.includes(JOIN) && !x.includes(L14) && !x.includes(LNICK), `끝남(${label}): 참여 안내 문구 없음`);
  }
  for (const [label, now] of [['시작 전', BEFORE2], ['진행 중', LIVE]]) {
    const x = draw(viewModel({ ...BASE, school: mySchool }, 'S200', now)).textContent;
    ok(x.includes(JOIN) && x.includes(L14) && x.includes(LNICK), `${label}: 버튼·안내 두 줄 그대로`);
  }
}

// 앱의 동의 글과 같은 내용 — 앱 저장소(옆 폴더)에 있을 때 대조
const NO_APP = process.argv.includes('--no-app');
// 앱 폴더: 기본은 ../../practice-app-sb, 환경변수 SCHOOL_APP_DIR이 있으면 그 폴더(게시 때 practice-app으로 돌릴 때)
const APP_DIR = process.env.SCHOOL_APP_DIR ? process.env.SCHOOL_APP_DIR.replace(/\/+$/, '') : abs('../../practice-app-sb');
const koPath = `${APP_DIR}/locales/ko.json`;
// 앱 저장소는 APP_DIR(기본 ../../practice-app-sb = MUnote/practice-app-sb · SCHOOL_APP_DIR로 바꿀 수 있음). 없으면 조용히 넘기지 않고 실패한다.
// 앱 저장소 없이 돌릴 때만 --no-app (그러면 앱에 기대는 대조 둘 — 동의 글·대외비 이름 검사 — 을 건너뛴다고 출력).
if (NO_APP) console.log(`건너뜀(--no-app): 앱 동의 글 대조`);
else if (!existsSync(koPath)) {
  console.error(`앱 저장소의 ko.json을 찾지 못했다: ${koPath}\n앱 없이 돌리려면 --no-app 을 붙인다(동의 글 대조는 건너뜀).`);
  process.exit(1);
}
if (!NO_APP && existsSync(koPath)) {
  eq(JSON.parse(readFileSync(koPath, 'utf8')).schoolBattle?.title, '제1회 학교대항전', '앱 제목도 제1회 학교대항전');
  const body = JSON.parse(readFileSync(koPath, 'utf8')).schoolBattle?.consent?.body;
  ok(typeof body === 'string' && body.length > 20, '앱 동의 글을 읽었다');
  const sentences = body.split('\n').filter(Boolean);
  const privacySection = rules.slice(rules.indexOf('id="privacy"'));
  for (const s of sentences) ok(privacySection.includes(s), `동의 글 문장이 규칙에 있다: ${s.slice(0, 18)}…`);
}

// ── 개인정보처리방침 2026-12-29판(학교대항전) — 4개 언어 + 2026-12-22 보관본 ──
{
  const LANGS = [
    { sfx: '', arch: 'privacy-2026-12-22.html', term: '학교대항전', meta: '시행일 2026-12-29 · 버전 2026-12-29', archNote: '이 페이지는 2026-12-22판입니다. 2026-12-29부터는 <a href="privacy.html">새 개인정보처리방침</a>이 적용됩니다.' },
    { sfx: '-en', arch: 'privacy-2026-12-22-en.html', term: 'School Battle', meta: 'Effective 2026-12-29 · Version 2026-12-29', archNote: 'This page is the 2026-12-22 version. From 2026-12-29, the <a href="privacy-en.html">new Privacy Policy</a> applies.' },
    { sfx: '-es', arch: 'privacy-2026-12-22-es.html', term: 'Batalla escolar', meta: 'Vigente desde 2026-12-29 · Versión 2026-12-29', archNote: 'Esta página es la versión 2026-12-22. Desde 2026-12-29 se aplica la <a href="privacy-es.html">nueva política de privacidad</a>.' },
    { sfx: '-de', arch: 'privacy-2026-12-22-de.html', term: 'Schulduell', meta: 'Gültig ab 2026-12-29 · Version 2026-12-29', archNote: 'Diese Seite ist die Version 2026-12-22. Ab 2026-12-29 gilt die <a href="privacy-de.html">neue Datenschutzerklärung</a>.' },
  ];
  const KO = {
    row: '<tr><td>학교대항전(선택)</td><td>고른 학교, 참여한 시각, 참여 동의 버전, 대항전 시간(1월 연습 시간 합계와 참여한 뒤의 합계), 집계에서 뺀 경우 그 사유</td><td>학교대항전에 참여할 때, 그 뒤 10분마다 계산</td></tr>',
    note: '<p class="note"><strong>학교대항전</strong>은 참여할 때 따로 동의를 받습니다. 학교는 참여자가 직접 고르며 따로 확인하지 않습니다. 같은 학교를 고른 참여자에게는 내 1월 연습 시간이 보이고, 그중 서로 친구인 사람에게만 내 이름(친구 탭의 이름)이 함께 보입니다. 학교별 연습 시간 합계·순위·참여 인원은 앱과 홈페이지에서 누구에게나 보입니다. 나와 차단 관계인 사람(어느 쪽이 차단했든)과는 참여자 목록에서 서로 보이지 않습니다. 가입 때 적은 학교는 학교 찾기를 미리 채우는 데만 씁니다.</p>',
    purpose: '<li>학교대항전 운영 — 학교별 연습 시간 합계와 순위를 계산해 보여 주고, 부정 기록을 확인하고, 1위 학교 참여자에게 선물을 지급하기 위해</li>',
    keep: '<li>학교대항전 정보(고른 학교·참여 시각·동의 버전·대항전 시간·집계에서 뺀 기록) — 2027년 3월 31일까지 보관한 뒤 삭제. 참여 동의를 거두면 참여 정보를 바로 지우고(집계에서 뺀 기록은 3월 31일까지 보관), 계정을 삭제하면 함께 즉시 삭제. 사람 정보가 없는 학교별 합계·순위는 남을 수 있습니다.</li>',
    rev: '2026-12-29: 학교대항전(선택) 추가 — 수집 항목·이용 목적·보유 기간, 누구에게 무엇이 보이는지',
  };
  const section = (html, n) => { const a = html.indexOf(`<h2>${n}.`); const b = html.indexOf('<h2>', a + 5); return html.slice(a, b); };
  const lastLi = (html) => { const l = html.match(/<li>[\s\S]*?<\/li>/g); return l[l.length - 1]; };
  for (const L of LANGS) {
    const page = read(`../privacy${L.sfx}.html`);
    ok(page.includes(L.meta), `${L.sfx || 'ko'} 방침 머리 2026-12-29`);
    ok(!/(시행일|Effective|Vigente desde|Gültig ab) 2026-12-22/.test(page), `${L.sfx || 'ko'} 방침에 옛 시행일이 남지 않았다`);
    ok(page.includes(`href="${L.arch}"`), `${L.sfx || 'ko'} 방침이 2026-12-22 보관본으로 이어진다`);
    ok(page.indexOf(`href="${L.arch}"`) < page.indexOf(`href="privacy-2026-12-04${L.sfx}.html"`), `${L.sfx || 'ko'} 이전 판 목록 맨 앞이 2026-12-22`);
    ok(page.includes('2026-12-29'), `${L.sfx || 'ko'} 개정 기록에 2026-12-29`);
    const s1 = section(page, 1), s2 = section(page, 2), s4 = section(page, 4);
    // 2027-01-01 문구 정정 — 서버 계산이 10분마다(0118)로 바뀌어 규칙 페이지와 같은 간격을 적는다
    const every = { '': '그 뒤 10분마다 계산', '-en': 'then calculated every 10 minutes afterwards', '-es': 'calculado cada 10 minutos', '-de': 'danach alle 10 Minuten berechnet' }[L.sfx];
    ok(s1.includes(`${every}</td></tr>`), `${L.sfx || 'ko'} §1 대항전 시간은 10분마다 계산`);
    ok(!/매시간 계산|calculated every hour|calculado cada hora|stündlich berechnet/.test(page), `${L.sfx || 'ko'} 방침에 옛 계산 간격이 남지 않았다`);
    ok(/<span class="note">2027-01-01 ?\((문구 정정|wording correction|corrección de redacción|Korrektur des Wortlauts)\): /.test(page), `${L.sfx || 'ko'} 개정 기록에 2027-01-01 문구 정정`);
    ok(s1.includes(L.term), `${L.sfx || 'ko'} §1에 ${L.term}`);
    ok((s1.match(new RegExp(`<tr><td>[^<]*${L.term}[^<]*</td>`, 'g')) || []).length === 1, `${L.sfx || 'ko'} §1 표에 학교대항전 행 하나`);
    ok(new RegExp(`<p class="note"><strong>${L.term}</strong>`).test(s1), `${L.sfx || 'ko'} §1 설명에 굵은 ${L.term} 단락`);
    ok(lastLi(s2).includes(L.term), `${L.sfx || 'ko'} §2 맨 끝 항목이 학교대항전`);
    ok(lastLi(s4).includes(L.term) && /2027/.test(lastLi(s4)), `${L.sfx || 'ko'} §4 맨 끝 항목이 학교대항전(2027 보관)`);
    // 학교대항전 행은 친구 알림 행 바로 뒤, 단락은 '놀러가면' 단락 바로 뒤
    const rows = s1.match(/<tr>[\s\S]*?<\/tr>/g);
    const ri = rows.findIndex((r) => r.includes(L.term));
    ok(ri > 0 && /<td>[^<]*(친구 알림|Friend notifications|Avisos de amigos|Freunde-Benachrichtigungen)/.test(rows[ri - 1]), `${L.sfx || 'ko'} 행 위치: 친구 알림 바로 뒤`);
    const notes = s1.match(/<p class="note">[\s\S]*?<\/p>/g);
    const ni = notes.findIndex((r) => r.startsWith(`<p class="note"><strong>${L.term}</strong>`));
    ok(ni > 0 && /<p class="note">(친구의 연습실에 놀러가면|When you visit a friend|Cuando visitas la sala|Wenn du den Übungsraum)/.test(notes[ni - 1]), `${L.sfx || 'ko'} 단락 위치: 놀러가기 단락 바로 뒤`);
    // 보관본
    ok(existsSync(abs(`../${L.arch}`)), `${L.arch} 있다`);
    const ar = read(`../${L.arch}`);
    ok(ar.includes('<meta name="robots" content="noindex">'), `${L.arch} noindex`);
    ok(/2026-12-22 · /.test(ar) && !ar.includes('2026-12-29 · '), `${L.arch} 버전은 2026-12-22`);
    ok(ar.includes(L.archNote), `${L.arch} 윗글: 2026-12-29부터 새 방침`);
    ok(!/<p class="meta">[^\n]*href="privacy(-en|-es|-de)?\.html"/.test(ar), `${L.arch} 말 바꿈 링크는 보관본끼리`);
    ok(!ar.includes('학교대항전') && !ar.includes('School Battle') && !ar.includes('Batalla escolar') && !ar.includes('Schulduell'), `${L.arch}에 학교대항전 글이 없다(12-22판 그대로)`);
    // 12-04 보관본은 새 방침 링크가 12-22 보관본을 가리킨다
    const a04 = read(`../privacy-2026-12-04${L.sfx}.html`);
    ok(a04.includes(`href="${L.arch}"`), `12-04${L.sfx} 보관본의 '새 방침' 링크가 12-22 보관본`);
  }
  // 한국어 정확한 글
  const ko = read('../privacy.html');
  ok(ko.includes('<p class="note"><strong>이 방침은 2026-12-29부터 적용됩니다. 그 전까지는 <a href="privacy-2026-12-22.html">2026-12-22판</a>이 적용됩니다.</strong></p>'), 'ko 윗글');
  for (const k of ['row', 'note', 'purpose', 'keep']) ok(ko.includes(KO[k]), `ko 학교대항전 ${k} 정확한 글`);
  ok(ko.includes(`<span class="note">${KO.rev}</span><br>\n  <span class="note">2026-12-22:`), 'ko 개정 기록이 맨 위');
  ok(ko.includes('<a href="privacy-2026-12-22.html">2026-12-22판</a> · <a href="privacy-2026-12-04.html">2026-12-04판</a>'), 'ko 이전 판 목록');
  // 12-22판 보관본은 지금 live 방침의 12-22 글 그대로(학교대항전만 빠짐) — 방침 본문 길이가 12-22판 + 학교대항전 4곳
  const koArch = read('../privacy-2026-12-22.html');
  for (const k of ['row', 'note', 'purpose', 'keep']) ok(!koArch.includes(KO[k]), `ko 보관본에 ${k} 없음`);
}

// ── 링크 그림 ──
const png = readFileSync(abs('../img/school-battle-og-v2.png'));
eq(png.subarray(0, 8).toString('hex'), '89504e470d0a1a0a', 'PNG 서명');
eq([png.readUInt32BE(16), png.readUInt32BE(20)], [1200, 630], '1200×630');

// ── 대외비 검사: 새 파일 전부를 zip으로 묶어 앱 저장소의 검사기로 읽는다(바이트까지). 검사기가 없으면 실패한다 ──
if (NO_APP) console.log('건너뜀(--no-app): 대외비 검사(앱 저장소의 검사기 필요)');
else {
  const scanPath = `${APP_DIR}/scripts/lib/confidentialScan.mjs`;
  assert.ok(existsSync(scanPath), `대외비 검사기가 없다: ${scanPath}`);
  const { scanArchiveForName, verdict } = await import(pathToFileURL(scanPath).href);
  const dir = mkdtempSync(join(tmpdir(), 'school-scan-'));
  try {
    const files = ['school/index.html', 'school/school.js', 'school/scenes.js', 'school/school.css', ...readdirSync(abs('../school/img')).map((f) => `school/img/${f}`), 'school/rules/index.html', 'img/school-battle-og.png', 'img/school-battle-og-v2.png', 'scripts/test-school.mjs'];
    const names = files.map((f, i) => { const to = join(dir, `${i}-${f.split('/').pop()}`); copyFileSync(abs('../' + f), to); return `${i}-${f.split('/').pop()}`; });
    const zip = join(dir, 'new-files.zip');
    execFileSync('zip', ['-q', zip, ...names], { cwd: dir });
    const res = scanArchiveForName(zip);
    ok(res.scanned === files.length, `검사한 파일 수 ${res.scanned}`);
    const v = verdict(res);
    ok(v.pass, `대외비 이름 없음: ${v.detail}`);
  } finally { rmSync(dir, { recursive: true, force: true }); }
}


// ── 계정 삭제 페이지: 학교대항전 참여 정보 줄(연습 음표 줄 바로 뒤) · 방침 en/es '즉시' ──
{
  const DEL = [
    ['delete-account.html', '연습 음표를 계산하려고 기록별로 남긴 정보(인정한 연습 시간 등)', '학교대항전 참여 정보(고른 학교·참여 시각·동의 버전·대항전 시간·집계에서 뺀 기록)'],
    ['delete-account-en.html', 'Information kept per record to calculate practice notes', 'School Battle participation information (the school you chose, when you joined, consent version, battle time, records left out of the tally)'],
    ['delete-account-es.html', 'La información que se guarda por cada registro para calcular las notas de práctica', 'Información de participación en la Batalla escolar (escuela elegida, momento de participación, versión del consentimiento, tiempo de la batalla, registros dejados fuera del recuento)'],
    ['delete-account-de.html', 'Die Angaben, die je Aufzeichnung zur Berechnung der Übungsnoten gespeichert wurden', 'Teilnahmedaten zum Schulduell (gewählte Schule, Teilnahmezeitpunkt, Einwilligungsversion, Duellzeit, aus der Wertung genommene Aufzeichnungen)'],
  ];
  for (const [f, prev, line] of DEL) {
    const h = read(`../${f}`);
    const lis = [...h.matchAll(/<li>([\s\S]*?)<\/li>/g)].map((m) => m[1]);
    const i = lis.findIndex((x) => x.includes(prev));
    ok(i >= 0, `${f}: 연습 음표 줄 있다`);
    ok(lis[i + 1] === line, `${f}: 연습 음표 줄 바로 뒤에 학교대항전 줄`);
    ok(h.split(line).length === 2, `${f}: 학교대항전 줄은 한 번`);
  }
  for (const [f, want] of [['privacy-en.html', 'and when you delete your account it is deleted immediately together with it.'], ['privacy-es.html', 'y si eliminas tu cuenta se elimina de inmediato junto con ella.'], ['privacy-de.html', 'sofort gelöscht']]) {
    ok(read(`../${f}`).includes(want), `${f}: 계정 삭제 시 '즉시'`);
  }
}


// ── 새 디자인(2026-12-23 확정 — 무쵸 + 움직임 + 형형색색 · design-mockups/school-battle/08-mucho-colors) ──
{
  const sceneOf = (root) => root.all().map((e) => /(?:^| )scene-(\w+)/.exec(e.className)?.[1]).filter(Boolean);
  const BEFORE = Date.parse('2026-12-30T00:00:00Z');
  const AFTER = Date.parse('2027-02-02T00:00:00Z');
  const withSchool = { ...BASE, school: mySchool };
  const roots = {
    before: draw(viewModel(withSchool, 'S200', BEFORE)),
    live: draw(vSchool),
    board: rBoard,
    tally: draw(viewModel(withSchool, 'S200', AFTER)),
    done: draw(viewModel({ ...withSchool, results_published: true }, 'S200', AFTER)),
    off: rOff,
    error: draw({ state: 'error' }),
  };
  eq(Object.fromEntries(Object.entries(roots).map(([k, r]) => [k, sceneOf(r)])),
    { before: ['yard'], live: ['party'], board: ['party'], tally: ['nap'], done: ['party'], off: ['party'], error: ['party'] }, '화면마다 맨 위 그림 하나');
  for (const [k, r] of Object.entries(roots)) {
    const inHidden = new Set(r.all().filter((e) => e.attrs['aria-hidden'] === 'true').flatMap((e) => e.all()));
    const imgs = r.all().filter((e) => e.tag === 'img');
    ok(imgs.length > 0 && imgs.every((e) => e.attrs.alt === '' && inHidden.has(e)), `${k}: 그림은 읽어 주기에서 뺀다`);
    ok(imgs.every((e) => /^img\/[a-z0-9-]+\.png$/.test(e.attrs.src) && existsSync(abs(`../school/${e.attrs.src}`))), `${k}: 그림 파일이 다 있다`);
    ok(r.all().every((e) => !e.attrs.style || /^[-a-z0-9:;.()* +,%]+$/i.test(e.attrs.style)), `${k}: style에는 자리 숫자만(서버 글 없음)`);
  }
  // 달리기: 위 다섯은 달리는 줄, 여섯째부터는 한 줄 글 · 내 학교는 어디에 있든 표시
  const ten = Array.from({ length: 10 }, (_, i) => row(i + 1, `학교${i + 1}`, (10 - i) * 36000, 5));
  const lanesOf = (r) => r.all().filter((e) => e.tag === 'li' && /(^| )lane( |$)/.test(e.className));
  const rowsOf10 = (r) => r.all().filter((e) => e.tag === 'li' && /(^| )row( |$)/.test(e.className));
  const mine8 = draw(viewModel({ ...BASE, school: { ...mySchool, code: 'S800', rank: 8 }, leagues: { secondary: ten } }, 'S800', NOW));
  eq([lanesOf(mine8).length, rowsOf10(mine8).length], [5, 5], '위 5곳은 달리고 6~10위는 줄글');
  eq([...lanesOf(mine8), ...rowsOf10(mine8)].filter((e) => /(^| )mine( |$)/.test(e.className)).map((e) => e.textContent.includes('학교8')), [true], '내 학교 한 줄만 표시');
  // 달린 거리: 1위가 가장 멀고 0시간은 출발선
  const dist = (r) => lanesOf(r).map((li) => Number(/--s:([\d.]+)/.exec(li.all().map((e) => e.attrs.style ?? '').join(';'))[1]));
  eq(dist(mine8), [1, 0.9, 0.8, 0.7, 0.6], '달린 거리 = 1위 시간에 견준 몫');
  const zeros = ten.map((r) => ({ ...r, rank: null, total_sec: 0 }));
  const z = draw(viewModel({ ...BASE, leagues: { secondary: zeros } }, null, NOW));
  eq(dist(z), [0, 0, 0, 0, 0], '모두 0시간: 출발선(NaN 없음)');
  ok(z.all().some((e) => /(^| )start( |$)/.test(e.className)), '모두 0시간: 차례로 폴짝');
  // 정적 파일
  const html = read('../school/index.html');
  const css = read('../school/school.css');
  ok(/href="school\.css\?v=\d+"/.test(html) && html.includes('불러오는 중'), '페이지가 school.css를 쓴다 · 불러오는 중 글');
  // 사이트가 파일을 10분 보관한다 — 셋 중 하나를 고치면 셋의 ?v= 숫자를 같이 올려야 옛 파일과 섞이지 않는다
  const versions = [/school\.css\?v=(\d+)/.exec(html)?.[1], /school\.js\?v=(\d+)/.exec(html)?.[1], /scenes\.js\?v=(\d+)/.exec(js)?.[1]];
  ok(versions[0] && versions.every((v) => v === versions[0]), 'css · js · scenes의 ?v= 숫자가 같다');
  // 깃발 줄 바탕(위치 잡힌 그림)이 글을 덮지 않게 — 불러오는 중 · JavaScript 안내 · 공식 규칙 링크
  for (const c of ['notice', 'foot-note']) ok(new RegExp(`\\.${c} \\{[^}]*position: relative`).test(css), `.${c}: 하늘 그림 위에 보인다`);
  ok(/overflow-wrap: break-word; overflow-wrap: anywhere/.test(css), '긴 학교 이름: iOS 15.3 이하에서도 줄이 바뀐다');
  ok(/@media \(prefers-reduced-motion: reduce\)[^}]*\{[^}]*animation: none !important/.test(css), '동작 줄이기: 움직임을 멈춘다');
  ok(!/(left|top|width|height|margin)[^;{}]*\}\s*(to|\d+%)/.test(css.split('@keyframes').slice(1).join('')), '움직임은 transform·opacity만');
  for (const src of [...`${html}${css}`.matchAll(/(?:src="|url\()(img\/[^")]+)/g)].map((m) => m[1])) ok(existsSync(abs(`../school/${src}`)), `${src} 있다`);
}

console.log(`school: ${n}개 통과`);
