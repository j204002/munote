// notices.json(앱 공지 새 글 점의 기준 날짜)이 4개 언어 공지 페이지의 최신 글 날짜와 같은지 — 공지 글을 고치면 둘을 함께 올린다
// 한 언어에만 있는 글은 <article data-only="ko">로 적고 여기서 세지 않는다 — 점은 네 언어가 같이 쓰는 날짜라, 올리면 새 글이 없는 언어에도 점이 뜬다
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const root = new URL('../../', import.meta.url);
const read = (f) => readFileSync(new URL(f, root), 'utf8');
const shared = (html) => html.replace(/<article data-only="(?:ko|en|es|de)">[\s\S]*?<\/article>/g, '');

test('notices.json latest = 공지 페이지 최신 글 날짜(4개 언어 동일)', () => {
  const { latest } = JSON.parse(read('notices.json'));
  assert.match(latest, /^\d{4}-\d{2}-\d{2}$/);
  for (const f of ['notices.html', 'notices-en.html', 'notices-es.html', 'notices-de.html']) {
    const dates = [...shared(read(f)).matchAll(/<p class="note">(\d{4}-\d{2}-\d{2})<\/p>/g)].map((m) => m[1]).sort();
    assert.ok(dates.length > 0, `${f}: 글 날짜 없음`);
    assert.equal(dates[dates.length - 1], latest, `${f}: 최신 글 날짜 ${dates[dates.length - 1]} ≠ notices.json ${latest}`);
  }
});

test('한 언어에만 있는 글은 세지 않고, 표시 없는 글은 센다', () => {
  const post = (attr, d) => `<article${attr}>\n<p class="note">${d}</p>\n</article>`;
  assert.equal(shared(post(' data-only="ko"', '2026-12-29')).includes('2026-12-29'), false);
  const both = shared(post(' data-only="ko"', '2026-12-29') + post('', '2026-12-22'));
  assert.equal(both.includes('2026-12-29'), false);
  assert.equal(both.includes('2026-12-22'), true);
  assert.equal(shared(post('', '2026-12-29')).includes('2026-12-29'), true);
  assert.equal(shared(post(' data-only="fr"', '2026-12-29')).includes('2026-12-29'), true); // 모르는 표시는 그냥 센다
});
