// 학교대항전 웹 공유 페이지 · 공식 규칙 · 링크 그림 검사 — node scripts/test-school.mjs
// 그리기 함수(school/school.js)를 브라우저 없이 부른다. 가짜 문서(FakeDoc)로 글이 어떻게 놓이는지 본다.
import { readFileSync, existsSync, mkdtempSync, copyFileSync, rmSync } from 'node:fs';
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
ok(/<meta property="og:image" content="https:\/\/oneumart\.com\/munote\/img\/school-battle-og\.png"/.test(page), 'og:image는 https 절대 주소');
ok(/<meta property="og:title" content="우리 학교 연습 순위는\?"/.test(page), 'og:title');
ok(/<meta property="og:description" content="MU:note 1월 학교대항전"/.test(page), 'og:description');
ok(/<script type="module" src="school\.js"><\/script>/.test(page), 'school.js를 module로');
ok(!read('../sitemap.xml').includes('/munote/school'), 'sitemap에 없음');
ok(!/innerHTML|outerHTML|insertAdjacentHTML|document\.write/.test(js), 'school.js에 innerHTML류 없음');
ok(!/eval\(|new Function/.test(js), 'school.js에 eval 없음');
ok(/#fafafa/.test(page) && /#111/.test(page) && /#8e8e8e/.test(page), '흑백 세 색');
ok(!/#[0-9a-fA-F]{3,6}/.test(page.replace(/#(fafafa|111|8e8e8e|fff|ffffff|e5e5e5|ebebeb)\b/gi, '')), 'school/index.html: 흑백 밖 색 없음');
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
ok(rules.includes('1등 학교 상품은 무쵸 옷이에요. 정말 특별하게 1등 학교 교복으로 무쵸 옷을 만들어 드립니다(+ 추가 비밀 스페셜 선물).'), '선물 문장(대표님 글)');
ok(rules.includes('대항전 기간: 2027년 1월 1일 0시부터 2027년 1월 31일 24시까지(한국 시간)'), '기간 줄');
ok(rules.includes('합계는 1시간마다 업데이트하고,') && !rules.includes('다시 계산하고'), '업데이트 표현');
ok(!/대학교|과잠|리그/.test(rules), '규칙에 대학교·과잠·리그 없음');
ok(!/겨루|겨뤄/.test(rules + js + page), '겨루다 표현 없음(규칙·school.js·공유 페이지)');
ok(!/2회/.test(rules), '2회 약속 없음');
ok(rules.includes('2027년 1월 1일') && rules.includes('2027년 2월 1일'), '기간 날짜(설정 기본값)');
ok(rules.includes('만 14세 이상'), '만 14세 이상');
ok(rules.includes('10시간') && rules.includes('1시간'), '하루 10시간 · 참여 뒤 1시간');
ok(!/@(?!oneumart\.com)[a-z0-9.-]+\.[a-z]+/i.test(page + rules), '문의 메일 말고 다른 메일 없음');
ok(!/\b0\d{1,2}-\d{3,4}-\d{4}\b/.test(page + rules), '전화번호 없음');

// 앱의 동의 글과 같은 내용 — 앱 저장소(옆 폴더)에 있을 때 대조
const koPath = abs('../../practice-app-sb/locales/ko.json');
if (existsSync(koPath)) {
  const body = JSON.parse(readFileSync(koPath, 'utf8')).schoolBattle?.consent?.body;
  ok(typeof body === 'string' && body.length > 20, '앱 동의 글을 읽었다');
  const sentences = body.split('\n').filter(Boolean);
  const privacySection = rules.slice(rules.indexOf('id="privacy"'));
  for (const s of sentences) ok(privacySection.includes(s), `동의 글 문장이 규칙에 있다: ${s.slice(0, 18)}…`);
}

// ── 링크 그림 ──
const png = readFileSync(abs('../img/school-battle-og.png'));
eq(png.subarray(0, 8).toString('hex'), '89504e470d0a1a0a', 'PNG 서명');
eq([png.readUInt32BE(16), png.readUInt32BE(20)], [1200, 630], '1200×630');

// ── 대외비 검사: 새 파일 전부를 zip으로 묶어 앱 저장소의 검사기로 읽는다(바이트까지). 검사기가 없으면 실패한다 ──
const scanPath = abs('../../practice-app-sb/scripts/lib/confidentialScan.mjs');
assert.ok(existsSync(scanPath), `대외비 검사기가 없다: ${scanPath}`);
const { scanArchiveForName, verdict } = await import(pathToFileURL(scanPath).href);
const dir = mkdtempSync(join(tmpdir(), 'school-scan-'));
try {
  const files = ['school/index.html', 'school/school.js', 'school/rules/index.html', 'img/school-battle-og.png', 'scripts/test-school.mjs'];
  const names = files.map((f, i) => { const to = join(dir, `${i}-${f.split('/').pop()}`); copyFileSync(abs('../' + f), to); return `${i}-${f.split('/').pop()}`; });
  const zip = join(dir, 'new-files.zip');
  execFileSync('zip', ['-q', zip, ...names], { cwd: dir });
  const res = scanArchiveForName(zip);
  ok(res.scanned === files.length, `검사한 파일 수 ${res.scanned}`);
  const v = verdict(res);
  ok(v.pass, `대외비 이름 없음: ${v.detail}`);
} finally { rmSync(dir, { recursive: true, force: true }); }

console.log(`school: ${n}개 통과`);
