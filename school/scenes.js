// 학교대항전 그림 — 앱(practice-app components/schoolBattle)과 같은 자리·같은 움직임. 자리는 가로 360 기준 시안 좌표 × --u(school.css).
// 그림은 전부 aria-hidden, style에는 숫자만 쓴다(서버 글은 school.js가 textContent로만).
const at = (x, y, w, h) => `left:calc(${x} * var(--u));top:calc(${y} * var(--u));width:calc(${w} * var(--u));height:calc(${h} * var(--u))`;

function node(doc, tag, className, style) {
  const e = doc.createElement(tag);
  if (className) e.className = className;
  if (style) e.setAttribute('style', style);
  return e;
}
function img(doc, name, className, style) {
  const e = node(doc, 'img', className, style);
  e.setAttribute('src', `img/${name}.png`);
  e.setAttribute('alt', '');
  return e;
}
function decor(doc, className, style, ...children) {
  const e = node(doc, 'div', className, style);
  e.setAttribute('aria-hidden', 'true');
  e.append(...children);
  return e;
}
// 안쪽은 흔들흔들, 바깥은 통통 — 움직임 둘을 두 겹으로
function hopping(doc, name, style, delay) {
  const outer = node(doc, 'span', 'hop', `${style};--d:${delay}s`);
  outer.append(img(doc, name, 'sway'));
  return outer;
}

function school(doc, y) {
  return [
    img(doc, 'school', 'abs', at(68, y, 224, 205.4)),
    node(doc, 'span', 'hand', at(180, y + 81, 8.4, 2)),
    img(doc, 'flag', 'abs flag', at(180.9, y + 4.7, 28, 18.7)),
    img(doc, 'bunting-left', 'abs bunting', at(-7, y + 27, 156, 62)),
    img(doc, 'bunting-right', 'abs bunting', at(211, y + 27, 156, 62)),
  ];
}
const shadow = (doc, cx, y, w) => img(doc, 'shadow', 'abs', at(cx - w / 2, y - 5, w, 10));
const PLAY = 306 / 321; // 연주 그림 가로/세로
// [그림, 왼쪽, 발끝 높이, 크기, 늦추기(초), 음표 자리]
const TRIO = [
  ['play-winds', 6, 202, 112, 0, [28, 121]],
  ['play-guitar', 246, 202, 112, -0.5, [327, 112]],
  ['play-strings', 126, 214, 112, -0.25, [200, 120]],
];

function yard(doc) {
  const out = [...school(doc, 0), node(doc, 'span', 'ground')];
  TRIO.forEach(([name, x, feet, size, delay, [nx, ny]], i) => {
    out.push(shadow(doc, x + size * PLAY * 0.48, feet, size * 0.62), hopping(doc, name, at(x, feet - size * 0.9, size * PLAY, size), delay));
    for (let k = 0; k < 3; k += 1) out.push(node(doc, 'span', `note c${((i * 2 + k * 2) % 6) + 1}`, `${at(nx, ny, 14, 18)};--d:${(-(k / 3 + i * 0.21) * 2.667).toFixed(2)}s;--dx:${(k - 1) * 9}px`));
  });
  return decor(doc, 'picture yard', null, ...out);
}

function sleeper(doc, name, x, y, w, i, flip, awake) {
  const h = (w * 141) / 270;
  const box = node(doc, 'span', flip ? 'abs flip' : 'abs', at(x, y - w * 0.5, w, h));
  box.append(img(doc, name, awake ? 'still' : 'breathe'));
  const out = [shadow(doc, x + w / 2, y, w * 0.9), box];
  if (!awake) {
    for (const k of [0, 1]) {
      const z = node(doc, 'span', 'zz', `${at(x + w * (flip ? 0.72 : 0.2), y - w * 0.55, 14, 16)};--d:${-(k * 2 + i * 1.2)}s`);
      z.textContent = 'z';
      out.push(z);
    }
  }
  return out;
}

const nap = (doc) => decor(doc, 'picture nap', null, cloud(doc, 22, 4, 54, 0), cloud(doc, 268, 30, 44, -3.2), ...school(doc, 24), node(doc, 'span', 'ground'),
  ...sleeper(doc, 'asleep-marine', 18, 216, 118, 0, false), ...sleeper(doc, 'asleep-gingham', 222, 216, 118, 1, true), ...sleeper(doc, 'asleep-polka', 120, 242, 118, 2, false));

const cloud = (doc, x, y, w, delay) => img(doc, 'cloud', 'cloud', `left:calc(${x} * var(--u));top:${y}px;width:calc(${w} * var(--u));--d:${delay}s`);

// 맨 위 그림 하나 — yard(시작 전) · nap(집계 중) · party(깃발 줄). head = 머리글(없어도 된다)
export function scene(doc, kind, head) {
  const box = node(doc, 'div', `scene scene-${kind}`);
  if (kind === 'party') {
    if (head) box.append(head);
    box.append(decor(doc, 'strings', null, img(doc, 'bunting-top-left', 'abs bunting', at(-7, 0, 188, 44)), img(doc, 'bunting-top-right', 'abs bunting', at(179, 0, 188, 44))));
    return box;
  }
  // 집계 중은 머리글이 길어 두 줄이 될 수 있다 — 구름을 그림 칸 안에 둔다
  if (kind === 'yard') box.append(decor(doc, 'sky', null, img(doc, 'sun', 'sun', 'left:calc(292 * var(--u));top:58px;width:calc(52 * var(--u))'), cloud(doc, 10, 84, 50, 0), cloud(doc, 268, 122, 44, -3.2)));
  if (head) box.append(head);
  box.append(kind === 'nap' ? nap(doc) : yard(doc));
  return box;
}

// 짧은 화면의 무쵸 하나 — 기간 아님(낮잠) · 연결 안 됨(엎드려 눈 뜸)
export function lone(doc, awake) {
  return decor(doc, 'lone', null, ...sleeper(doc, awake ? 'awake-tiedye' : 'asleep-tiedye', 115, 74, 130, 0, false, awake));
}

const WALK = ['marine', 'polka', 'gingham', 'floral', 'check'];
// 달리는 칸 — share: 1위 시간에 견준 몫(0~1) · others: 위에 있는 다른 학교 수(옷 돌려 입기)
export function track(doc, { share, index, others, mine, champion }) {
  const run = node(doc, 'div', 'runner');
  run.append(
    node(doc, 'span', 'dust'), node(doc, 'span', 'dust two'), img(doc, 'shadow', 'foot'),
    hopping(doc, `walk-${mine ? 'tiedye' : WALK[others % WALK.length]}`, '--w:30px', -index * 0.17),
  );
  const s = Number(share.toFixed(4));
  const paper = champion ? Array.from({ length: 9 }, (_, i) => node(doc, 'span', `paper c${(i % 6) + 1}`, `left:${44 + i * 15}px;--d:${((((i * 0.37) % 1) * -2.667)).toFixed(2)}s`)) : [];
  return decor(doc, 'track', `--s:${s};--a:${(0.3 + index * 0.05).toFixed(2)}s;--t:${(2.3 + share * 0.8 - index * 0.05).toFixed(2)}s;--i:${index}`, node(doc, 'span', 'dashes'), ...paper, run);
}

export function goal(doc) {
  return decor(doc, 'goal', null, node(doc, 'span', 'pole'), img(doc, 'flag', 'flag'));
}
