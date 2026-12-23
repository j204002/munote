// 학교대항전 웹 공유 페이지 — school_battle_public(학교 단위 합계·인원·순위만)을 불러 그린다.
// 사람 정보(닉네임·사용자 번호)는 서버가 보내지 않고, 보내더라도 viewModel이 허용 목록으로만 옮겨 담는다.
// 서버 글은 textContent로만 쓴다(HTML로 해석하지 않는다). 검사: node scripts/test-school.mjs
// 그림·움직임은 scenes.js + school.css(2026-12-23 확정 디자인 — 이 이벤트만 형형색색).
// 아래 두 값은 앱이 싣는 공개 값(EXPO_PUBLIC_SUPABASE_URL · EXPO_PUBLIC_SUPABASE_ANON_KEY)과 같다 — 비밀이 아니다.
import { goal, lone, scene, track } from './scenes.js?v=2'; // 숫자는 index.html의 둘과 같이 올린다(사이트가 10분 보관)

export const SUPABASE_URL = 'https://etffostlbheklwdlzdrj.supabase.co';
export const ANON_KEY = 'sb_publishable_3NuVMUezE_jpLoRitgqL1w_sLV9LWS5';
export const GO_LINK = '../go/?utm_source=school&utm_medium=share&utm_campaign=school_battle_2027';

const DAY_MS = 86400000;
const LEAGUE_NAME = { secondary: '중·고등학교', university: '대학교' };

const num = (v) => (Number.isFinite(Number(v)) ? Number(v) : 0);
const str = (v) => (typeof v === 'string' ? v : '');
// 순위는 비어 올 수 있다(연습 시간이 0인 학교 — 서버 0112). num()은 null을 0으로 읽어 "0위"가 된다
const rankOf = (v) => { const r = num(v); return Number.isInteger(r) && r >= 1 ? r : null; };
const ms = (v) => { const t = Date.parse(v); return Number.isFinite(t) ? t : null; };

// 앱 lib/schoolBattle.ts formatHours와 같은 규칙: 0.1시간 단위로 반올림, 딱 떨어지면 소수점 없이.
export function formatHours(sec) {
  if (!(sec > 0)) return '0';
  const tenths = Math.max(1, Math.round(sec / 360));
  return tenths % 10 === 0 ? String(tenths / 10) : (tenths / 10).toFixed(1);
}

// 한국 시간 "M/D HH:mm" — 기계의 시간대와 상관없이 Asia/Seoul로 고정
export function formatKst(timeMs) {
  if (!Number.isFinite(timeMs)) return '';
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: 'Asia/Seoul', month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
  }).formatToParts(new Date(timeMs));
  const p = Object.fromEntries(parts.map((x) => [x.type, x.value]));
  return `${p.month}/${p.day} ${p.hour}:${p.minute}`;
}

// 주소 꼬리(?code=…)에서 학교 코드. 영문·숫자·- 20자 이하만 받는다(아니면 null → 순위만 보인다).
export function codeFromSearch(search) {
  const q = new URLSearchParams(String(search || ''));
  const raw = (q.get('code') ?? q.get('s') ?? '').trim();
  return /^[A-Za-z0-9-]{1,20}$/.test(raw) ? raw : null;
}

export async function fetchPublic(code, fetchImpl = globalThis.fetch, timeoutMs = 10000) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetchImpl(`${SUPABASE_URL}/rest/v1/rpc/school_battle_public`, {
      method: 'POST',
      headers: { apikey: ANON_KEY, Authorization: `Bearer ${ANON_KEY}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ p_school_code: code ? String(code) : null }),
      signal: ctrl.signal,
    });
    if (!res.ok) throw new Error(`school_battle_public ${res.status}`);
    return await res.json();
  } finally {
    clearTimeout(timer);
  }
}

// 학교 한 줄 — 허용 목록 필드만
function rowOf(r, mineCode) {
  return {
    rank: rankOf(r?.rank),
    short_name: str(r?.short_name) || str(r?.name),
    total_sec: num(r?.total_sec),
    members: num(r?.members),
    mine: !!mineCode && r?.code === mineCode,
  };
}
const rowsOf = (list, mineCode) => (Array.isArray(list) ? list.slice(0, 10).map((r) => rowOf(r, mineCode)) : []);

export function viewModel(data, code, nowMs) {
  if (!data || data.enabled !== true) return { state: 'off', school: null, league: null, top: [], boards: null, computedAt: null, daysLeft: 0, daysToStart: 0, phase: 'off', isFinal: false, published: false };
  const startsAt = ms(data.starts_at);
  const endsAt = ms(data.ends_at);
  const phase = startsAt != null && nowMs < startsAt ? 'before' : endsAt != null && nowMs >= endsAt ? 'ended' : 'live';
  const s = data.school;
  const school = s && typeof s === 'object' ? {
    short_name: str(s.short_name) || str(s.name),
    league: s.league === 'university' ? 'university' : 'secondary',
    rank: rankOf(s.rank),
    total_sec: num(s.total_sec),
    members: num(s.members),
    above: s.above && typeof s.above === 'object'
      ? { rank: num(s.above.rank), short_name: str(s.above.short_name), gap_sec: num(s.above.gap_sec) }
      : null,
  } : null;
  const leagues = data.leagues && typeof data.leagues === 'object' ? data.leagues : {};
  const mine = school ? str(s.code) : null;
  return {
    state: school ? 'school' : 'board',
    school,
    league: school ? school.league : null,
    top: school ? rowsOf(leagues[school.league], mine) : [],
    boards: { secondary: rowsOf(leagues.secondary, null), university: rowsOf(leagues.university, null) },
    computedAt: ms(data.computed_at),
    daysLeft: endsAt != null ? Math.max(0, Math.ceil((endsAt - nowMs) / DAY_MS)) : 0,
    daysToStart: startsAt != null ? Math.max(0, Math.ceil((startsAt - nowMs) / DAY_MS)) : 0,
    phase,
    isFinal: data.is_final === true,
    published: data.results_published === true,
  };
}

// ── 그리기: createElement + textContent만 ──
function el(doc, tag, className, text) {
  const e = doc.createElement(tag);
  if (className) e.className = className;
  if (text != null) e.textContent = text;
  return e;
}

function headline(doc, vm) {
  const when = vm.phase === 'before' ? `시작까지 ${vm.daysToStart}일`
    : vm.phase === 'ended' ? (vm.published ? '최종 결과' : '대항전 기간이 끝났어요')
    : `끝까지 ${vm.daysLeft}일`;
  const h = el(doc, 'header', 'head');
  h.append(el(doc, 'p', 'brand', 'MU:note'), el(doc, 'h1', null, `제1회 학교대항전 · ${when}`));
  return h;
}

// 앱과 같이: 순위·합계는 진행 중(live)과 결과 발표 뒤에만 보인다
const showsRanks = (vm) => vm.phase === 'live' || (vm.phase === 'ended' && vm.published);

function schoolCard(doc, vm) {
  const s = vm.school;
  const card = el(doc, 'section', 'card');
  card.append(el(doc, 'p', 'league', LEAGUE_NAME[s.league]), el(doc, 'h2', 'school', s.short_name));
  if (showsRanks(vm)) {
    if (s.rank != null) card.append(el(doc, 'p', 'big', `${s.rank}위`));
    card.append(
      el(doc, 'p', 'meta', `합계 ${formatHours(s.total_sec)}시간 · ${s.members}명`),
      el(doc, 'p', 'meta', s.rank == null ? (vm.phase === 'live' ? '아직 순위가 없어요.' : '순위가 없어요.')
        : s.above ? `${s.above.rank}위 ${s.above.short_name}까지 ${formatHours(s.above.gap_sec)}시간` : '지금 1위예요'),
    );
    if (vm.computedAt != null) card.append(el(doc, 'p', 'time', `${formatKst(vm.computedAt)} 계산`));
  } else {
    card.append(el(doc, 'p', 'meta', `${s.members}명 참여`));
    if (vm.phase === 'before') card.append(el(doc, 'p', 'meta', '1월 1일 시작'));
  }
  return card;
}

// 순위 대신 보이는 안내(시작 전 · 집계 중)
function holdNotice(doc, vm) {
  const sec = el(doc, 'section', 'hold');
  if (vm.phase === 'before') sec.append(el(doc, 'p', null, '순위는 1월 1일부터 보여요.'));
  else sec.append(el(doc, 'p', null, '집계 중이에요.'), el(doc, 'p', null, '결과는 2월 1일에 알려 드려요.'));
  return sec;
}

const LANES = 5;

function rankText(doc, rank) {
  const e = el(doc, 'span', 'rank', rank == null ? '-' : String(rank));
  if (rank != null) e.append(el(doc, 'span', 'sr', '위'));
  return e;
}
const sumText = (doc, r) => el(doc, 'span', 'sum', `${formatHours(r.total_sec)}시간 · ${r.members}명`);

// 달리는 한 줄 — 1위 시간에 견준 만큼 달려간다
function lane(doc, rows, index, finished) {
  const r = rows[index];
  const max = Math.max(...rows.map((x) => x.total_sec), 0);
  const medal = r.rank != null && r.rank <= 3 ? ` m${r.rank}` : '';
  const li = el(doc, 'li', `lane l${index + 1}${medal}${r.mine ? ' mine' : ''}`);
  const names = el(doc, 'span', 'names');
  names.append(el(doc, 'span', 'name', r.short_name), sumText(doc, r));
  const who = el(doc, 'span', 'who');
  who.append(rankText(doc, r.rank), names);
  li.append(who, track(doc, {
    share: max > 0 ? Math.min(1, Math.max(0, r.total_sec / max)) : 0,
    index, mine: r.mine, champion: finished && r.rank === 1,
    others: rows.slice(0, index).filter((x) => !x.mine).length,
  }));
  return li;
}

// 순위 — 위 다섯은 달리기, 여섯째부터 한 줄 글
function board(doc, title, rows, finished) {
  const sec = el(doc, 'section', 'board');
  sec.append(el(doc, 'h2', null, title));
  if (!rows.length) {
    sec.append(el(doc, 'p', 'hold', '아직 순위가 없어요.'));
    return sec;
  }
  const mode = finished ? ' finish' : rows.every((r) => r.total_sec <= 0) ? ' start' : '';
  const race = el(doc, 'div', `race${mode}`);
  const ol = el(doc, 'ol', 'rows');
  const top = rows.slice(0, LANES);
  top.forEach((_, i) => ol.append(lane(doc, top, i, finished)));
  for (const r of rows.slice(LANES)) {
    const li = el(doc, 'li', r.mine ? 'row mine' : 'row');
    li.append(rankText(doc, r.rank), el(doc, 'span', 'name', r.short_name), sumText(doc, r));
    ol.append(li);
  }
  race.append(ol, goal(doc));
  sec.append(race);
  return sec;
}

function cta(doc, ended) {
  const box = el(doc, 'section', 'cta');
  const a = el(doc, 'a', 'btn', ended ? 'MU:note 받기' : '앱 받고 우리 학교에 시간 보태기');
  a.setAttribute('href', GO_LINK);
  box.append(a);
  if (!ended) {
    box.append(
      el(doc, 'p', 'small', '만 14세 이상 회원만 참여할 수 있어요.'),
      el(doc, 'p', 'small', '닉네임은 앱 안에서, 같은 학교 참여자 중 서로 친구인 사람에게만 보여요.'),
    );
  }
  return box;
}

// 짧은 화면 — 깃발 줄 아래 무쵸 하나와 한 줄
const short = (doc, text, awake) => [scene(doc, 'party', null), lone(doc, awake), el(doc, 'p', 'notice', text)];

export function render(doc, vm) {
  const root = doc.getElementById('app');
  if (!root) return;
  if (vm.state === 'error') {
    root.replaceChildren(...short(doc, '잠시 뒤 다시 열어 주세요.', true));
    return;
  }
  if (vm.state === 'off') {
    root.replaceChildren(...short(doc, '지금은 학교대항전 기간이 아니에요.', false));
    return;
  }
  const ranks = showsRanks(vm);
  const ended = vm.phase === 'ended';
  const body = el(doc, 'div', 'body');
  const card = vm.state === 'school' ? schoolCard(doc, vm) : null;
  if (ranks) {
    if (card) body.append(card, board(doc, `${LEAGUE_NAME[vm.league]} 순위`, vm.top, ended));
    else {
      body.append(board(doc, '중·고등학교 순위', vm.boards.secondary, ended));
      if (vm.boards.university.length > 0) body.append(board(doc, '대학교 순위', vm.boards.university, ended)); // 1회는 중·고등학교만 — 서버가 대학 줄을 보내면 그때 보인다
      if (vm.computedAt != null) body.append(el(doc, 'p', 'time', `${formatKst(vm.computedAt)} 계산`));
    }
  } else {
    // 시작 전: 카드 → 안내 · 집계 중: 안내 → 카드(시안)
    const hold = holdNotice(doc, vm);
    body.append(...(card ? (ended ? [hold, card] : [card, hold]) : [hold]));
  }
  body.append(cta(doc, ended));
  root.replaceChildren(scene(doc, ranks ? 'party' : ended ? 'nap' : 'yard', headline(doc, vm)), body);
}

// ── 브라우저에서만 시작 ──
export async function boot(doc = globalThis.document, loc = globalThis.location) {
  const code = codeFromSearch(loc?.search);
  try {
    render(doc, viewModel(await fetchPublic(code), code, Date.now()));
  } catch {
    render(doc, { state: 'error' });
  }
}
if (typeof document !== 'undefined' && document.getElementById('app')) boot();
