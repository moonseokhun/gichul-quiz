/* 귀로 듣는 기출 — 웹 문제풀이 (빌드 없이 동작하는 단일 스크립트) */
'use strict';

const app = document.getElementById('app');
const STANDALONE = navigator.standalone === true || matchMedia('(display-mode: standalone)').matches;   // 홈 화면 아이콘으로 열었나
let OFFLINE = '';
if (STANDALONE) document.body.classList.add('app');
const NUM_WORD = ['', '일번', '이번', '삼번', '사번', '오번'];

// ── 작은 도우미 ─────────────────────────────────────────────────────────────
function h(tag, props, ...kids) {
  const el = document.createElement(tag);
  if (props) {
    for (const [k, v] of Object.entries(props)) {
      if (v == null || v === false) continue;
      if (k === 'class') el.className = v;
      else if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
      else el.setAttribute(k, v === true ? '' : v);
    }
  }
  for (const c of kids.flat(Infinity)) {
    if (c == null || c === false) continue;
    el.append(c instanceof Node ? c : document.createTextNode(String(c)));
  }
  return el;
}
const kids = (xs) => xs.flat(Infinity).filter((x) => x != null && x !== false);
function mount(...nodes) { app.replaceChildren(...kids(nodes)); window.scrollTo(0, 0); }
const encPath = (p) => p.split('/').map(encodeURIComponent).join('/');
const store = {
  get(k, d) { try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : d; } catch (e) { return d; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* 저장 불가 환경 */ } },
};
const examKey = (path) => 'gichul:' + path;
function shuffle(a) { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; }

// ── 음성 (브라우저 내장 TTS) ────────────────────────────────────────────────
const canSpeak = 'speechSynthesis' in window;
let READ_ID = 0;       // 읽기가 바뀔 때마다 올라감 → 앞의 읽기는 스스로 멈춘다
let UTTER = null;      // 크롬이 읽는 도중 지워 버리지 않게 잡아 둔다
function koVoice() {
  const vs = speechSynthesis.getVoices().filter((x) => /^ko/i.test(x.lang || ''));
  return vs.find((x) => /natural|online/i.test(x.name)) || vs.find((x) => /google|yuna|premium|enhanced/i.test(x.name)) || vs[0] || null;
}
function voicesReady() {      // 목소리 목록은 페이지가 열린 뒤 조금 늦게 온다
  return new Promise((res) => {
    if (speechSynthesis.getVoices().length) { res(); return; }
    let t = null;
    const done = () => { clearTimeout(t); speechSynthesis.removeEventListener('voiceschanged', done); res(); };
    t = setTimeout(done, 1500);
    speechSynthesis.addEventListener('voiceschanged', done);
  });
}
const UNIT = [[/㎡/g, ' 제곱미터'], [/㎥/g, ' 세제곱미터'], [/㎜/g, ' 밀리미터'], [/㎝/g, ' 센티미터'], [/㎞/g, ' 킬로미터'], [/㎏/g, ' 킬로그램'], [/℃/g, '도'], [/(\d)\s*[~∼～]\s*(\d)/g, '$1에서 $2']];
const forVoice = (t) => UNIT.reduce((s, [a, b]) => s.replace(a, b), String(t || '')).replace(/\s+/g, ' ').trim();
function pieces(text) {       // 긴 글을 한 번에 읽히면 중간에 끊기는 브라우저가 있어 문장·쉼표에서 나눈다
  const out = [];
  let cur = '';
  for (const w of (forVoice(text).match(/[^.?!,]+[.?!,]*\s*|[.?!,]+\s*/g) || [])) {
    if (cur && (cur + w).length > 90) { out.push(cur.trim()); cur = ''; }
    cur += w;
  }
  if (cur.trim()) out.push(cur.trim());
  return out;
}
function sayOne(text) {       // 끝나면 true, 소리를 못 내면 false
  return new Promise((res) => {
    const u = new SpeechSynthesisUtterance(text);
    const v = koVoice();
    u.lang = 'ko-KR';
    if (v) u.voice = v;
    u.rate = +store.get('gichul:rate', 1) || 1;
    UTTER = u;
    let t = null;
    const end = (ok) => { clearTimeout(t); u.onend = null; u.onerror = null; res(ok); };
    u.onend = () => end(true);
    u.onerror = (e) => end(e.error === 'canceled' || e.error === 'interrupted');
    t = setTimeout(() => { speechSynthesis.cancel(); end(true); }, 5000 + (text.length * 450) / u.rate);
    speechSynthesis.speak(u);
  });
}
async function sayAll(text, alive) {
  for (const p of pieces(text)) {
    if (!alive()) return false;
    if (!(await sayOne(p))) return false;
  }
  return alive();
}
function speak(text, after) {
  if (!canSpeak || !text) return;
  stopSpeak();
  const id = READ_ID;
  sayAll(text, () => READ_ID === id).then((ok) => { if (ok && after) after(); });
}
function stopSpeak() { READ_ID++; if (canSpeak) speechSynthesis.cancel(); }
function readQuestion(q) {
  const parts = [];
  if (q.stem) parts.push(q.stem);
  if (q.box) parts.push(q.box.join(' '));
  (q.choices || []).forEach((t, i) => parts.push(`${NUM_WORD[i + 1] || (i + 1) + '번'}, ${t}.`));
  if (!parts.length) parts.push('그림을 보고 정답 번호를 고르세요.');
  speak(parts.join(' '));
}

// ── 수익 장치 (site.json: 구독 버튼 · 추천 교재 · 광고 · 후원) ─────────────────
let SITE = {};
fetch('site.json', { cache: 'no-cache' }).then((r) => (r.ok ? r.json() : {})).then((d) => {
  SITE = d || {};
  if (SITE.adsense_client) {
    const s = document.createElement('script');
    s.async = true; s.crossOrigin = 'anonymous';
    s.src = 'https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=' + encodeURIComponent(SITE.adsense_client);
    document.head.append(s);
  }
}).catch(() => {});
function subscribeBox(note) {
  if (!SITE.channel) return null;
  return h('div', { class: 'money sub' },
    h('p', null, note || '매 회차 새 영상이 올라와요. 귀로 듣고, 여기서 풀어 보세요.'),
    h('a', { class: 'btn sub', href: SITE.channel + '?sub_confirmation=1', target: '_blank', rel: 'noopener' },
      '🔔 ' + (SITE.subscribe_text || '유튜브 구독하기')));
}
function booksBox(group) {
  const list = (SITE.books || {})[group] || [];
  if (!list.length) return null;
  return h('div', { class: 'money books' },
    h('b', null, '📚 추천 교재'),
    h('ul', null, list.map((b) => h('li', null, h('a', { href: b.url, target: '_blank', rel: 'noopener sponsored' }, b.title)))),
    SITE.book_disclosure ? h('p', { class: 'disclosure' }, SITE.book_disclosure) : null);
}
function adBox() {
  if (!SITE.adsense_client || !SITE.adsense_slot) return null;
  const ins = h('ins', { class: 'adsbygoogle', style: 'display:block', 'data-ad-client': SITE.adsense_client,
    'data-ad-slot': SITE.adsense_slot, 'data-ad-format': 'auto', 'data-full-width-responsive': 'true' });
  setTimeout(() => { try { (window.adsbygoogle = window.adsbygoogle || []).push({}); } catch (e) { /* 광고 차단 */ } }, 50);
  return h('div', { class: 'money ad' }, ins);
}
function supportLink() {
  if (!SITE.support_url) return null;
  return h('a', { class: 'btn ghost', href: SITE.support_url, target: '_blank', rel: 'noopener' }, SITE.support_text || '후원하기');
}

// ── 데이터 ─────────────────────────────────────────────────────────────────
let INDEX = null;
const QUIZ = {};
async function getIndex() {
  if (!INDEX) {
    const r = await fetch('exams.json', { cache: 'no-cache' });
    if (!r.ok) throw new Error('목록을 불러오지 못했습니다');
    INDEX = await r.json();
    INDEX.exams = INDEX.exams.filter((e) => e.count > 0);      // 문제가 아직 없는 회차는 감춤
  }
  return INDEX;
}
// ── 모아 보기: 자주 나온 문제 · 틀린 문제 · 오늘 복습 ('mix/자격증/종류' 라는 가짜 회차) ──
const isMix = (path) => path.startsWith('mix/');
const groupOf = (path) => path.split('/')[isMix(path) ? 1 : 0];
const imgSrc = (path, q, src) => encPath(q.from ? q.from.path : path) + '/' + src;
const MIX_NAME = { freq: '자주 나온 문제', wrong: '틀린 문제 모음', due: '오늘 복습', daily: '외우기' };
const BATCH = 10;      // 한 번에 새로 외우는 문제 수
let FREQ = null;       // 여러 회차에 되풀이된 문제 {자격증: [{n, m: [[회차, 번호], …]}]}
const SEEN = new Map();
async function getFreq() {
  if (!FREQ) {
    try { const r = await fetch('freq.json', { cache: 'no-cache' }); FREQ = r.ok ? await r.json() : {}; } catch (e) { FREQ = {}; }
    const label = new Map((await getIndex()).exams.map((e) => [e.path, e.label || e.name]));
    for (const rows of Object.values(FREQ)) for (const r of rows) {
      const names = [...new Set(r.m.map(([p]) => label.get(p) || p))];
      for (const [p, no] of r.m) SEEN.set(p + '#' + no, names);
    }
  }
  return FREQ;
}
const today = () => Math.floor((Date.now() - new Date().getTimezoneOffset() * 60000) / 86400000);
const STEP = [0, 1, 3, 7, 15, 30];                          // 맞힐 때마다 다음 복습까지 며칠
const homeOf = (path, q) => (q.from ? [q.from.path, q.from.no] : [path, q.no]);
function mark(path, q, ok) {
  const s = store.get('gichul:srs', {});
  const k = homeOf(path, q).join('#');
  if (ok && s[k] && s[k][1] > today()) return;              // 같은 날 또 맞힌 것은 한 번으로 친다
  const box = ok ? Math.min(STEP.length - 1, (s[k] ? s[k][0] : 0) + 1) : 0;
  s[k] = [box, today() + STEP[box]];
  store.set('gichul:srs', s);
}
function noteWrong(path, q, ok) {                            // 오답 노트: 맞히면 빼고 틀리면 더한다
  const [p, no] = homeOf(path, q);
  const st = store.get(examKey(p), {});
  const w = new Set(st.wrong || []);
  if (ok !== w.has(no)) return;
  if (ok) w.delete(no); else w.add(no);
  st.wrong = [...w];
  store.set(examKey(p), st);
}
async function mixRefs(group, kind) {
  const idx = await getIndex();
  const es = idx.exams.filter((e) => e.group === group);
  if (kind === 'freq') return ((await getFreq())[group] || []).map((r) => r.m[0]);
  if (kind === 'wrong') return es.flatMap((e) => (store.get(examKey(e.path), {}).wrong || []).map((no) => [e.path, no]));
  if (kind === 'daily') {                                   // 복습할 것 + 아직 안 외운 것(자주 나온 문제 먼저, 그다음 최신 회차부터)
    const s = store.get('gichul:srs', {});
    const due = await mixRefs(group, 'due');
    const rows = (await getFreq())[group] || [];
    const twin = new Set(rows.flatMap((r) => r.m.slice(1).map((x) => x.join('#'))));       // 같은 문제는 한 번만
    const fresh = [];
    const add = (ref) => { const k = ref.join('#'); if (fresh.length < BATCH && !s[k] && !twin.has(k)) fresh.push(ref); };
    rows.forEach((r) => add(r.m[0]));
    const top = new Set(rows.map((r) => r.m[0].join('#')));
    for (const e of es) for (let no = 1; no <= e.count && fresh.length < BATCH; no++) if (!top.has(e.path + '#' + no)) add([e.path, no]);
    return [...due.slice(0, BATCH), ...fresh];
  }
  const mine = new Set(es.map((e) => e.path));
  const t = today();
  return Object.entries(store.get('gichul:srs', {})).filter(([, v]) => v[1] <= t).map(([k]) => { const i = k.lastIndexOf('#'); return [k.slice(0, i), +k.slice(i + 1)]; }).filter(([p]) => mine.has(p));
}
async function mixQuiz(path, refs) {
  const [, group, kind] = path.split('/');
  const list = refs || await mixRefs(group, kind);
  const idx = await getIndex();
  const label = new Map(idx.exams.map((e) => [e.path, e.label || e.name]));
  const paths = [...new Set(list.map(([p]) => p))].filter((p) => label.has(p));
  const got = new Map(await Promise.all(paths.map(async (p) => [p, await getQuiz(p)])));
  const questions = [];
  for (const [p, no] of list) {
    const q = got.has(p) ? got.get(p).questions.find((x) => x.no === no) : null;
    if (q) questions.push({ ...q, no: questions.length + 1, subject: null, from: { path: p, no, name: label.get(p) } });
  }
  return { name: `${group} ${MIX_NAME[kind]}`, cert: group, group, questions, pass: { subject_min: 0, avg_min: 60 } };
}
const TRAP = /(옳지 ?않은|틀린|아닌|거리가 ?먼|관계가 ?먼|관계가 ?없는|관련이 ?없는|부적합한|부적당한|부적절한|적합하지 ?않은|적당하지 ?않은|적절하지 ?않은|알맞지 ?않은|바르지 ?않은|잘못된|해당하지 ?않는|해당되지 ?않는|속하지 ?않는|포함되지 ?않는|필요하지 ?않은|없는 ?것)/;
const stemText = (t) => t.split(TRAP).map((s, i) => (i % 2 ? h('em', { class: 'trap' }, s) : s));     // '옳지 않은' 같은 함정 단어를 빨갛게
function originTag(q) {
  if (q.seen) return h('span', { class: 'seen', title: q.seen.join(', ') }, `🔥 ${q.seen.length}번 출제`);
  return null;
}
function originLine(q) {
  if (!q.seen && !q.from) return null;
  return h('p', { class: 'from' }, q.seen ? '나온 회차: ' + q.seen.join(' · ') : `${q.from.name} ${q.from.no}번`);
}

async function getQuiz(path) {
  if (isMix(path)) return mixQuiz(path, null);
  if (!QUIZ[path]) {
    const r = await fetch(encPath(path) + '/quiz.json', { cache: 'no-cache' });
    if (!r.ok) throw new Error('문제를 불러오지 못했습니다');
    const quiz = await r.json();
    await getFreq();
    for (const q of quiz.questions) { const s = SEEN.get(path + '#' + q.no); if (s) q.seen = s; }
    QUIZ[path] = quiz;
  }
  return QUIZ[path];
}

// ── 합격 기준 ──────────────────────────────────────────────────────────────
// 기사·산업기사·공인중개사·주택관리사: 과목마다 40점 이상 + 전 과목 평균 60점 이상
// 기능사: 100점 만점 60점 이상 (과락 없음)
function passRule(quiz) {
  if (quiz.pass) return quiz.pass;
  return /기능사/.test((quiz.cert || '') + (quiz.name || '')) ? { subject_min: 0, avg_min: 60 } : { subject_min: 40, avg_min: 60 };
}
function passText(quiz) {
  const r = passRule(quiz);
  return r.subject_min ? `과목별 ${r.subject_min}점 이상 · 평균 ${r.avg_min}점 이상` : `${r.avg_min}점 이상`;
}
const subjName = (s) => (typeof s === 'number' ? `${s}과목` : String(s));
const fmtTime = (ms) => { const s = Math.floor(ms / 1000); return `${Math.floor(s / 60)}분 ${String(s % 60).padStart(2, '0')}초`; };
let CLOCK = null;
function stopClock() { if (CLOCK) { clearInterval(CLOCK); CLOCK = null; } }

// ── 라우팅 ─────────────────────────────────────────────────────────────────
let PLAY = null;   // 푸는 중인 상태
async function route() {
  stopSpeak();
  stopClock();
  stopWatch();
  stopAuto();
  wakeOff();
  PLAY = null;
  const hash = location.hash.replace(/^#\/?/, '');
  try {
    if (hash.startsWith('c/')) return await viewCert(decodeURIComponent(hash.slice(2)));
    if (hash.startsWith('q/')) return await viewStart(decodeURIComponent(hash.slice(2)));
    if (hash.startsWith('e/')) {
      // 영상 설명란·댓글·QR의 짧은 주소 (#/e/<회차>/<문제번호> 면 그 문제부터 영상과 함께)
      const [eid, qn] = hash.slice(2).split('/');
      const idx = await getIndex();
      const ex = idx.exams.find((x) => x.id === eid);
      if (!ex) throw new Error('이 회차를 찾지 못했습니다. 전체 자격증에서 골라 주세요.');
      if (qn) {
        const quiz = await getQuiz(ex.path);
        if (watchable(quiz)) return await viewWatch(ex.path, quiz, +qn);
      }
      return await viewStart(ex.path);
    }
    return await viewHome();
  } catch (e) {
    mount(h('p', { class: 'empty' }, e.message || String(e)));
  }
}
window.addEventListener('hashchange', route);

// ── 홈: 자격증 목록 ─────────────────────────────────────────────────────────
async function viewHome() {
  const idx = await getIndex();
  const groups = new Map();
  for (const e of idx.exams) {
    if (!groups.has(e.group)) groups.set(e.group, []);
    groups.get(e.group).push(e);
  }
  const hero = h('section', { class: 'hero' },
    h('img', { src: 'assets/logo.png', alt: '' }),
    h('div', null,
      h('h1', null, '귀로 듣는 ', h('b', null, '기출')),
      h('p', null, '눈 감고 들어도 합격하는 모든 자격증 기출문제 — 직접 풀어 보세요'),
      h('div', { class: 'chips' },
        [...groups.keys()].slice(0, 6).map((g) => h('a', { class: 'chip', href: '#/c/' + encodeURIComponent(g) }, g)),
        h('span', { class: 'chip fill' }, `총 ${idx.exams.reduce((s, e) => s + e.count, 0)}문제`),
        SITE.channel ? h('a', { class: 'chip', href: SITE.channel, target: '_blank', rel: 'noopener' }, '▶ 유튜브 채널') : null)));
  const play = store.get('gichul:play', null);
  const heard = canSpeak ? store.get('gichul:heard', null) : null;
  const last = store.get('gichul:group', null);              // 마지막에 외우던 자격증을 맨 위에
  const learn = await Promise.all([...groups.keys()].sort((a, b) => (b === last) - (a === last)).map(learnCard));
  const go = play || heard ? h('div', { class: 'card go' },
    h('h2', null, '이어서 하기'),
    play ? h('button', { class: 'btn ghost wide', onclick: () => resumePlay(play) },
      `${play.memo ? '📖 훑어보기' : play.exam ? '📝 모의고사' : '✏️ 풀기'} · ${play.name} ${play.i + 1}번부터`) : null,
    heard ? h('button', { class: 'btn ghost wide', onclick: async () => { openVoice(); const quiz = await getQuiz(heard.path); startListen(heard.path, quiz, { order: 'seq', subject: 'all' }, heard.i); } },
      `🎧 듣기 · ${heard.name} ${heard.i + 1}번부터`) : null) : null;
  const ios = /iPhone|iPad|iPod/.test(navigator.userAgent);
  const tip = ios && !STANDALONE && !store.get('gichul:tipOff', false) ? h('div', { class: 'card go' },
    h('h2', null, '아이폰 앱으로 쓰기'),
    h('p', { class: 'meta' }, '사파리 공유 버튼(네모에 위 화살표) → "홈 화면에 추가" → 추가. 그다음부터는 홈 화면 아이콘을 누르면 바로 열려요.'),
    h('button', { class: 'btn ghost', onclick: () => { store.set('gichul:tipOff', true); route(); } }, '닫기')) : null;
  if (!groups.size) return mount(hero, h('p', { class: 'empty' }, '아직 올라온 시험이 없습니다.'));
  const grid = h('div', { class: 'grid' },
    [...groups.entries()].map(([g, es]) => h('a', { class: 'cert', href: '#/c/' + encodeURIComponent(g) },
      h('h3', null, g),
      h('p', null, `시험 ${es.length}회 · ${es.reduce((s, e) => s + e.count, 0)}문제`))));
  mount(hero, tip, learn, go, h('div', { class: 'section-title' }, '회차별로 풀기'), grid, h('p', { class: 'offline', id: 'offline' }, OFFLINE));
  if (STANDALONE) saveOffline();
}

async function learned(group) {      // [외운 문제, 전체(겹치는 문제 빼고)]
  const idx = await getIndex();
  const es = idx.exams.filter((e) => e.group === group);
  const mine = new Set(es.map((e) => e.path));
  const twins = ((await getFreq())[group] || []).reduce((a, r) => a + r.m.length - 1, 0);
  const known = Object.entries(store.get('gichul:srs', {})).filter(([k, v]) => v[0] > 0 && mine.has(k.slice(0, k.lastIndexOf('#')))).length;
  return [known, es.reduce((a, e) => a + e.count, 0) - twins];
}
const learnBtn = (path, label, cls) => h('button', { class: cls || 'btn watch', onclick: async (ev) => {
  if (canSpeak) openVoice();
  ev.currentTarget.disabled = true;
  const quiz = await getQuiz(path);
  startLearn(path, quiz);
} }, label);
async function learnCard(group) {
  const [known, total] = await learned(group);
  const due = (await mixRefs(group, 'due')).length;
  return h('div', { class: 'card go' },
    h('h2', null, group),
    h('div', { class: 'meter' }, h('i', { style: `width:${Math.max(known ? 1 : 0, (known / total) * 100)}%` })),
    h('p', { class: 'meta' }, `외운 문제 ${known} / ${total}` + (due ? ` · 오늘 복습 ${due}문제` : '')),
    learnBtn(`mix/${group}/daily`, '▶ 외우기 시작'));
}

async function quickBox(group) {
  const n = {};
  for (const k of ['freq', 'due', 'wrong']) n[k] = (await mixRefs(group, k)).length;
  const go = (k, icon, note) => h('a', { class: 'qk' + (n[k] ? '' : ' off'), href: n[k] ? '#/q/' + encodeURIComponent(`mix/${group}/${k}`) : null },
    h('b', null, icon + ' ' + MIX_NAME[k]), h('span', null, n[k] ? `${n[k]}문제${note}` : '아직 없어요'));
  return h('div', { class: 'card go' },
    h('h2', null, '골라서 보기'),
    h('div', { class: 'quick' }, n.freq ? go('freq', '🔥', ' · 2번 이상 출제') : null, go('due', '📅', ''), go('wrong', '❌', '')),
    h('p', { class: 'hint' }, '한 번 푼 문제는 맞히면 1일 → 3일 → 7일 → 15일 뒤에, 틀리면 바로 "오늘 복습"에 다시 나와요.'));
}

// ── 자격증: 회차 목록 ──────────────────────────────────────────────────────
function scoreChip(path) {
  const st = store.get(examKey(path), null);
  if (!st || !st.best) return h('span', { class: 'score-chip' }, '안 풀어봄');
  const passed = st.best.pass != null ? st.best.pass : st.best.score >= 60;
  return h('span', { class: 'score-chip' + (passed ? ' good' : ' bad') }, `${passed ? '합격' : '불합격'} ${st.best.score}점`);
}
async function viewCert(group) {
  const idx = await getIndex();
  const quick = [await learnCard(group), await quickBox(group)];
  const es = idx.exams.filter((e) => e.group === group);
  const row = (e) => h('li', null,
    h('div', { class: 'nm' }, h('b', null, e.label || e.name), h('span', null, `${e.count}문제 · ${e.updated}`)),
    scoreChip(e.path),
    h('a', { class: 'btn small', href: '#/q/' + encodeURIComponent(e.path) }, '풀기'));
  // 한 그룹에 여러 과목(법령)이 섞여 있으면 과목별로 묶어서 1회부터
  const rank = (c) => (/시행규칙/.test(c) ? 2 : /시행령/.test(c) ? 1 : 0);
  const base = (c) => c.replace(/\s*(시행령|시행규칙)?\s*빈칸\s*$/, '');
  const certs = [...new Set(es.map((e) => e.cert || group))].sort((x, y) => base(x).localeCompare(base(y), 'ko') || rank(x) - rank(y));
  const multi = certs.length > 1;
  const num = (e) => parseInt((e.label || '').replace(/\D+/g, ''), 10) || 0;
  const list = !multi ? h('ul', { class: 'exam-list' }, es.map(row))
    : h('div', null, certs.map((c) => h('section', { class: 'cert-sec' },
      h('h3', null, c.replace(/\s*빈칸\s*$/, '')),
      h('ul', { class: 'exam-list' }, es.filter((e) => (e.cert || group) === c).sort((x, y) => num(x) - num(y)).map(row)))));
  mount(
    h('div', { class: 'headband' },
      h('button', { class: 'back', onclick: () => { location.hash = '#/'; } }, '← 전체 자격증'),
      h('span', { class: 'titlepill' }, group)),
    quick,
    h('div', { class: 'card' },
      h('h2', null, group),
      h('p', { class: 'meta' }, multi ? `${certs.length}과목 · 시험 ${es.length}회 · ${es.reduce((t, e) => t + e.count, 0)}문제` : `시험 ${es.length}회 · 최신 회차부터`),
      es.length ? list : h('p', { class: 'meta' }, '시험이 없습니다.')));
}

// ── 시작 화면: 풀이 방식 고르기 ────────────────────────────────────────────
async function viewStart(path) {
  const quiz = await getQuiz(path);
  if (!quiz.questions.length) { mount(h('div', { class: 'card' }, h('h2', null, quiz.name), h('p', { class: 'meta' }, '지금은 볼 문제가 없어요.'), h('a', { class: 'btn', href: '#/c/' + encodeURIComponent(groupOf(path)) }, '회차 고르기'))); return; }
  const st = store.get(examKey(path), {});
  const wrong = new Set(st.wrong || []);
  const subjects = [...new Set(quiz.questions.map((q) => q.subject).filter((s) => s != null))];
  const opt = { order: 'seq', subject: 'all', mode: store.get('gichul:mode', 'exam') };

  function seg(key, items) {
    const box = h('div', { class: 'seg' });
    const draw = () => box.replaceChildren(...items.map(([v, label]) =>
      h('button', { class: opt[key] === v ? 'on' : '', onclick: () => { opt[key] = v; draw(); } }, label)));
    draw();
    return box;
  }
  const subjLabel = (s) => (typeof s === 'number' ? `${s}과목` : String(s));
  const group = groupOf(path);
  mount(
    h('div', { class: 'headband' },
      h('button', { class: 'back', onclick: () => { location.hash = '#/c/' + encodeURIComponent(group); } }, '← ' + group),
      h('span', { class: 'titlepill' }, quiz.name)),
    h('div', { class: 'card' },
      h('h2', null, quiz.name),
      watchable(quiz) ? h('button', { class: 'btn watch', onclick: () => viewWatch(path, quiz, 0) }, '▶ 영상 보면서 풀기') : null,
      watchable(quiz) ? h('p', { class: 'hint first' }, '영상이 문제를 읽으면 아래에 보기가 떠요. 누르면 바로 채점되고, 답할 때까지 영상이 기다려 줘요.') : null,
      !watchable(quiz) && quiz.video && quiz.video.youtube
        ? h('a', { class: 'btn ghost', href: `https://youtu.be/${quiz.video.youtube}`, target: '_blank', rel: 'noopener' }, '유튜브에서 영상 보기') : null,
      h('p', { class: 'meta' }, `${quiz.questions.length}문제` + (isMix(path) ? '' : ` · 합격 기준: ${passText(quiz)}`)
        + (st.best ? ` · 최고 ${st.best.score}점${st.best.pass != null ? (st.best.pass ? ' 합격' : ' 불합격') : ''}` : '')),
      learnBtn(path, '🧠 외우기 — 10문제씩'),
      canSpeak ? h('button', { class: 'btn ghost wide', onclick: () => startListen(path, quiz, opt, 0) }, '🎧 전체 듣기 — 한 번 누르면 끝까지') : null,
      canSpeak && st.listen > 0 && st.listen < quiz.questions.length
        ? h('button', { class: 'btn ghost wide', onclick: () => startListen(path, quiz, { order: 'seq', subject: 'all' }, st.listen) }, `이어 듣기 (${st.listen + 1}번부터)`) : null,
      canSpeak ? h('p', { class: 'hint first' }, '듣기는 문제 → 보기 → 정답을 읽고 저절로 넘어가요. 아래에서 고른 순서·범위대로 읽어요.') : null,
      h('div', { class: 'opt' }, h('span', null, '방식'), seg('mode', [
        ['exam', '모의고사 (끝나고 합격·불합격)'], ['solve', '풀기 (한 문제씩 바로 채점)'], ['memo', '훑어보기 (정답 같이 보기)']])),
      h('div', { class: 'opt' }, h('span', null, '순서'), seg('order', [['seq', '순서대로'], ['shuffle', '섞어서']])),
      subjects.length > 1 ? h('div', { class: 'opt' }, h('span', null, '범위'),
        seg('subject', [['all', '전체'], ...subjects.map((s) => [String(s), subjLabel(s)])])) : null,
      h('div', { class: 'actions' },
        h('button', { class: 'btn', onclick: () => startPlay(path, quiz, opt, null) }, '▶ 시작'),
        wrong.size ? h('button', { class: 'btn ghost', onclick: () => startPlay(path, quiz, opt, wrong) }, `틀린 문제만 다시 (${wrong.size})`) : null),
      h('p', { class: 'hint' }, '모의고사는 실제 시험처럼 다 풀고 "답안 제출"을 누르면 바로 합격·불합격이 나옵니다. 답을 고르면 저절로 다음 문제로 넘어가고, "자동 넘김"을 눌러 끌 수 있어요. 키보드: 1~5 보기 · Enter 다음 · ← 이전 · S 듣기')),
    booksBox(group),
    adBox());
}

// ── 풀기 ───────────────────────────────────────────────────────────────────
function startPlay(path, quiz, opt, onlyNos) {
  let order = quiz.questions.map((_, i) => i);
  if (opt.subject !== 'all') order = order.filter((i) => String(quiz.questions[i].subject) === opt.subject);
  if (onlyNos) order = order.filter((i) => onlyNos.has(quiz.questions[i].no));
  if (opt.order === 'shuffle') shuffle(order);
  if (!order.length) return;
  store.set('gichul:mode', opt.mode);
  stopClock();
  PLAY = { path, quiz, order, i: 0, picks: {}, full: opt.subject === 'all' && !onlyNos && !isMix(path),
           subject: opt.subject, memo: opt.mode === 'memo', exam: opt.mode === 'exam',
           t0: Date.now(), auto: store.get('gichul:autoRead', false), autoNext: store.get('gichul:autoNext', true) };
  startClock();
  renderPlay();
}
function startClock() {
  if (!PLAY.exam) return;
  CLOCK = setInterval(() => {
    const el = document.getElementById('clock');
    if (el && PLAY) el.textContent = '⏱ ' + fmtTime(Date.now() - PLAY.t0);
  }, 1000);
}
// 풀던 자리 기억 — 앱을 껐다 켜도 이어서 한다
function savePlay(P) {
  store.set('gichul:play', { path: P.path, name: P.quiz.name, order: P.order, i: P.i, picks: P.picks, full: P.full,
    subject: P.subject, memo: P.memo, exam: P.exam, spent: Date.now() - P.t0,
    refs: isMix(P.path) ? P.quiz.questions.map((q) => [q.from.path, q.from.no]) : null });
}
async function resumePlay(s) {
  const quiz = s.refs ? await mixQuiz(s.path, s.refs) : await getQuiz(s.path);
  if (s.order.some((k) => !quiz.questions[k])) { store.set('gichul:play', null); route(); return; }
  stopClock();
  PLAY = { path: s.path, quiz, order: s.order, i: s.i, picks: s.picks || {}, full: s.full, subject: s.subject, memo: s.memo, exam: s.exam,
           t0: Date.now() - (s.spent || 0), auto: store.get('gichul:autoRead', false), autoNext: store.get('gichul:autoNext', true) };
  startClock();
  renderPlay();
}

function renderPlay() {
  const P = PLAY;
  savePlay(P);
  const q = P.quiz.questions[P.order[P.i]];
  const picked = P.memo ? q.answer : P.picks[P.i];
  const done = P.memo || (!P.exam && picked != null);
  const total = P.order.length;
  const ans = q.answer;

  const onPick = (n) => {
    if (P.exam) {                                              // 모의고사: 제출 전까지 바꿀 수 있음
      P.picks[P.i] = n;
      P.quiet = true; renderPlay(); P.quiet = false;                        // 고른 뒤 같은 문제를 다시 읽지 않게
      stopSpeak();
      autoNext(500);
      return;
    }
    if (P.picks[P.i] != null) return;
    P.picks[P.i] = n;
    if (ans) { mark(P.path, q, n === ans); noteWrong(P.path, q, n === ans); }
    renderPlay();
    if (P.auto && ans && canSpeak) speak(`정답은 ${NUM_WORD[ans] || ans + '번'}. ${(q.choices || [])[ans - 1] || ''}`, () => autoNext(600));
    else { stopSpeak(); autoNext(n === ans ? 1200 : 3000); }                // 틀리면 정답을 볼 시간을 더 준다
  };

  let choiceBox;
  if (q.choices && q.choices.length) {
    choiceBox = h('div', { class: 'choices' }, q.choices.map((t, k) => {
      const n = k + 1;
      let cls = 'choice';
      if (done) cls += n === ans ? ' correct' : n === picked ? ' wrong' : ' dim';
      else if (P.exam && n === picked) cls += ' picked';
      return h('button', { class: cls, disabled: done, onclick: () => onPick(n) },
        h('span', { class: 'num' }, n), h('span', { class: 'tx' }, t),
        done && n === ans ? h('span', { class: 'tag' }, '정답') : null);
    }));
  } else {
    const cnt = q.n || 4;
    choiceBox = h('div', { class: 'numrow' }, Array.from({ length: cnt }, (_, k) => {
      const n = k + 1;
      let cls = 'choice';
      if (done) cls += n === ans ? ' correct' : n === picked ? ' wrong' : ' dim';
      else if (P.exam && n === picked) cls += ' picked';
      return h('button', { class: cls, disabled: done, onclick: () => onPick(n) }, h('span', { class: 'num' }, n));
    }));
  }

  let fb = null;
  if (P.exam) {
    fb = null;
  } else if (P.memo) {
    fb = q.answer ? null : h('p', { class: 'feedback' }, '이 문제는 정답 정보가 없습니다.');
  } else if (done) {
    if (!ans) fb = h('p', { class: 'feedback' }, '이 문제는 정답 정보가 없습니다.');
    else if (picked === ans) fb = h('p', { class: 'feedback ok' }, '정답입니다!');
    else fb = h('p', { class: 'feedback no' }, `아쉬워요 — 정답은 ${ans}번`);
  }

  const last = P.i === total - 1;
  const autoBtn = h('button', { class: 'speak' + (P.autoNext ? ' on' : ''), title: '답을 고르면 저절로 다음 문제로', onclick: () => {
    P.autoNext = !P.autoNext; store.set('gichul:autoNext', P.autoNext); if (!P.autoNext) stopAuto();
    autoBtn.className = 'speak' + (P.autoNext ? ' on' : '');
    autoBtn.textContent = P.autoNext ? '자동 넘김 켬' : '자동 넘김';
  } }, P.autoNext ? '자동 넘김 켬' : '자동 넘김');
  const speakBtns = canSpeak ? [
    h('button', { class: 'speak', title: '문제 읽어주기 (S)', onclick: () => readQuestion(q) }, '🔊 듣기'),
    h('button', { class: 'speak' + (P.auto ? ' on' : ''), title: '문제가 바뀔 때마다 자동으로 읽기',
      onclick: () => { P.auto = !P.auto; store.set('gichul:autoRead', P.auto); if (!P.auto) stopSpeak(); renderPlay(); } },
      P.auto ? '자동 듣기 켬' : '자동 듣기'),
  ] : null;

  mount(
    h('div', { class: 'headband' },
      h('button', { class: 'back', onclick: () => { if (confirm('풀이를 멈추고 나갈까요? 첫 화면에서 이어서 할 수 있어요.')) route(); } }, '← 그만두기'),
      P.exam ? h('span', { class: 'clock', id: 'clock' }, '⏱ ' + fmtTime(Date.now() - P.t0)) : null,
      h('span', { class: 'titlepill' }, P.quiz.name)),
    h('div', { class: 'bar' }, h('i', { style: `width:${((P.i + 1) / total) * 100}%` })),
    h('div', { class: 'card' },
      h('div', { class: 'qhead' },
        h('span', { class: 'qbadge' }, `Q ${P.i + 1}`),
        h('span', { class: 'qcount' }, `/ ${total}`
          + (P.exam ? ` · 푼 문제 ${Object.keys(P.picks).length}` : '')),
        q.subject != null ? h('span', { class: 'qsubj' }, typeof q.subject === 'number' ? `${q.subject}과목` : q.subject) : null,
        originTag(q), speakBtns, autoBtn),
      q.stem ? h('p', { class: 'stem' }, stemText(q.stem)) : null,
      q.box && q.box.length ? h('div', { class: 'qbox' }, q.box.map((t) => h('p', null, t))) : null,
      q.images && q.images.length ? h('div', { class: 'qimgs' },
        q.images.map((src) => h('img', { src: imgSrc(P.path, q, src), alt: '문제 그림', loading: 'lazy' }))) : null,
      choiceBox,
      fb,
      originLine(q),
      h('div', { class: 'qfoot' },
        h('button', { class: 'btn ghost', disabled: P.i === 0, onclick: () => { stopAuto(); P.i--; stopSpeak(); renderPlay(); } }, '← 이전'),
        P.exam && !last ? h('button', { class: 'btn ghost submit', onclick: submitExam }, '답안 제출') : null,
        h('button', { class: 'btn', onclick: next }, last ? (P.memo ? '끝' : P.exam ? '답안 제출 · 채점' : '결과 보기') : '다음 문제 →'))));
  if (P.quiet) return;
  if (P.auto && P.memo && q.answer) {
    const t = (q.choices || [])[q.answer - 1] || '';
    speak(`${q.stem || ''} 정답은 ${NUM_WORD[q.answer] || q.answer + '번'}. ${t}`, () => autoNext(800));
  } else if (P.auto && !done) readQuestion(q);
}

let AUTO = null;       // 자동 넘김 예약
function stopAuto() { clearTimeout(AUTO); AUTO = null; }
function autoNext(ms) {
  const P = PLAY;
  stopAuto();
  if (!P || !P.autoNext || P.i >= P.order.length - 1) return;               // 마지막 문제에서는 제출·결과를 직접 누른다
  const i = P.i;
  AUTO = setTimeout(() => { if (PLAY === P && P.i === i && P.autoNext) next(); }, ms);
}

function next() {
  const P = PLAY;
  stopAuto();
  stopSpeak();
  if (P.i < P.order.length - 1) { P.i++; renderPlay(); } else if (P.memo) { renderMemoEnd(); } else if (P.exam) { submitExam(); } else { renderResult(); }
}

// 모의고사 제출 → 바로 채점 · 합격/불합격
function submitExam() {
  const P = PLAY;
  const left = P.order.length - Object.keys(P.picks).length;
  if (left > 0 && !confirm(`안 푼 문제가 ${left}개 있어요. 제출하고 바로 채점할까요?`)) return;
  stopClock();
  renderResult();
}

// 암기 모드 끝: 채점 없이 다시 보기 / 풀기로 확인
function renderMemoEnd() {
  const P = PLAY;
  store.set('gichul:play', null);
  const group = groupOf(P.path);
  const { path, quiz } = P;
  mount(
    h('div', { class: 'headband' },
      h('button', { class: 'back', onclick: () => { location.hash = '#/c/' + encodeURIComponent(group); } }, '← ' + group),
      h('span', { class: 'titlepill' }, quiz.name)),
    h('div', { class: 'card' },
      h('h2', null, `${P.order.length}문제 다 봤어요!`),
      h('p', { class: 'meta' }, '이제 풀기 모드로 얼마나 외웠는지 확인해 보세요.'),
      h('div', { class: 'actions' },
        h('button', { class: 'btn', onclick: () => startPlay(path, quiz, { order: 'shuffle', subject: 'all', mode: 'solve' }, null) }, '▶ 섞어서 풀어보기'),
        h('button', { class: 'btn ghost', onclick: () => startPlay(path, quiz, { order: 'shuffle', subject: 'all', mode: 'memo' }, null) }, '섞어서 다시 보기'),
        h('a', { class: 'btn ghost', href: '#/c/' + encodeURIComponent(group) }, '다른 회차'))));
  PLAY = null;
}

// ── 외우기: 문제와 정답만 보기 → 3문제 뒤 떠올리기 → 7문제 뒤 한 번 더 → 외움 ─────
function startLearn(path, quiz) {
  stopClock(); stopSpeak(); stopAuto();
  const s = store.get('gichul:srs', {});
  const t = today();
  const due = [], fresh = [];
  quiz.questions.forEach((q, i) => {
    if (!q.answer) return;
    const b = s[homeOf(path, q).join('#')];
    if (!b) fresh.push(i); else if (b[1] <= t) due.push(i);
  });
  const queue = [...due.slice(0, BATCH).map((i) => ({ i, st: 2, old: true })), ...fresh.slice(0, BATCH).map((i) => ({ i, st: 0 }))];
  store.set('gichul:group', groupOf(path));
  PLAY = { path, quiz, queue, learn: true, order: [], i: 0, picks: {}, total: queue.length, done: 0, miss: 0, pick: null, batch: queue.map((x) => x.i),
           voice: canSpeak && store.get('gichul:learnVoice', true) };
  if (!queue.length) { renderLearnEnd(); return; }
  wakeOn();
  learnNext();
}
function learnNext() {
  const P = PLAY;
  stopAuto(); stopSpeak();
  P.cur = P.queue.shift();
  P.pick = null;
  if (!P.cur) { renderLearnEnd(); return; }
  renderLearn(true);
  learnSay();
}
function learnLater(ms) { const P = PLAY; const c = P.cur; stopAuto(); AUTO = setTimeout(() => { if (PLAY === P && P.cur === c) learnNext(); }, ms); }
const answerSay = (q) => `정답은 ${NUM_WORD[q.answer] || q.answer + '번'}. ${(q.choices || [])[q.answer - 1] || ''}`;
function learnSay() {
  const P = PLAY;
  if (!P.voice) return;
  const q = P.quiz.questions[P.cur.i];
  const ask = [q.stem || '그림 문제입니다.', ...(q.box || [])].join(' ');
  if (P.cur.st === 0) speak(ask + ' ' + answerSay(q), () => { if (PLAY === P) learnDone(1500); });
  else speak(ask);
}
function learnDone(ms) {         // 처음 본 문제 → 3문제 뒤에 떠올려 보기
  const P = PLAY;
  if (!P.cur.put) { P.cur.put = true; P.queue.splice(Math.min(3, P.queue.length), 0, { ...P.cur, st: 1, put: false }); }
  if (ms) learnLater(ms); else learnNext();
}
function learnPick(n) {
  const P = PLAY;
  const c = P.cur;
  if (c.st === 0 || P.pick != null) return;
  const q = P.quiz.questions[c.i];
  const ok = n === q.answer;
  P.pick = n;
  stopSpeak();
  if (ok && c.st === 2) { P.done++; mark(P.path, q, true); noteWrong(P.path, q, true); }
  else if (ok) P.queue.splice(Math.min(7, P.queue.length), 0, { ...c, st: 2, again: true });
  else {
    P.miss++;
    if (c.old) mark(P.path, q, false);
    noteWrong(P.path, q, false);
    P.queue.splice(Math.min(3, P.queue.length), 0, { ...c, st: 1, again: true });
  }
  renderLearn(false);
  if (ok) learnLater(800);
  else if (P.voice) speak(answerSay(q), () => { if (PLAY === P) learnLater(1200); });
  else learnLater(3000);
}
function renderLearn(top) {
  const P = PLAY;
  const c = P.cur;
  const q = P.quiz.questions[c.i];
  const ans = q.answer;
  const show = c.st === 0;
  const done = P.pick != null;
  const y = window.scrollY;
  const tag = show ? '새 문제 — 정답만 기억하세요' : c.st === 1 ? '방금 본 문제 — 떠올려 보세요' : c.old && !c.again ? '복습' : '한 번 더 맞히면 외움';
  const btn = (n, t) => h('button', { class: 'choice' + (done ? (n === ans ? ' correct' : n === P.pick ? ' wrong' : ' dim') : ''), disabled: done, onclick: () => learnPick(n) },
    h('span', { class: 'num' }, n), t != null ? h('span', { class: 'tx' }, t) : null, done && n === ans && t != null ? h('span', { class: 'tag' }, '정답') : null);
  const cs = q.choices || [];
  mount(
    h('div', { class: 'headband' },
      h('button', { class: 'back', onclick: () => route() }, '← 그만하기'),
      h('span', { class: 'titlepill' }, `외운 문제 ${P.done} / ${P.total}`)),
    h('div', { class: 'bar' }, h('i', { style: `width:${(P.done / P.total) * 100}%` })),
    h('div', { class: 'card' },
      h('div', { class: 'qhead' },
        h('span', { class: 'ltag' + (show ? ' new' : '') }, tag), originTag(q),
        canSpeak ? h('button', { class: 'speak' + (P.voice ? ' on' : ''), onclick: () => {
          P.voice = !P.voice; store.set('gichul:learnVoice', P.voice); stopSpeak(); if (P.voice) openVoice(); renderLearn(false); if (P.voice && P.pick == null) learnSay();
        } }, P.voice ? '🔊 소리 켬' : '🔇 소리 끔') : null),
      q.stem ? h('p', { class: 'stem' }, stemText(q.stem)) : null,
      q.box && q.box.length ? h('div', { class: 'qbox' }, q.box.map((t) => h('p', null, t))) : null,
      q.images && q.images.length ? h('div', { class: 'qimgs' }, q.images.map((src) => h('img', { src: imgSrc(P.path, q, src), alt: '문제 그림' }))) : null,
      show
        ? h('div', { class: 'answer' }, h('span', { class: 'num' }, ans), h('b', null, cs[ans - 1] || `정답 ${ans}번`))
        : cs.length ? h('div', { class: 'choices' }, cs.map((t, k) => btn(k + 1, t)))
          : h('div', { class: 'numrow' }, Array.from({ length: q.n || 4 }, (_, k) => btn(k + 1, null))),
      done ? h('p', { class: 'feedback ' + (P.pick === ans ? 'ok' : 'no') }, P.pick === ans ? (c.st === 2 ? '외웠어요! 🎉' : '맞았어요!') : '괜찮아요 — 곧 다시 물어볼게요') : null,
      show ? h('button', { class: 'btn watch', onclick: () => learnDone(0) }, '다음 →') : null,
      done && P.pick !== ans ? h('button', { class: 'btn ghost wide', onclick: learnNext }, '다음 →') : null));
  if (!top) window.scrollTo(0, y);
}
async function renderLearnEnd() {
  const P = PLAY;
  const { path, quiz, total, batch } = P;
  const group = groupOf(path);
  wakeOff();
  PLAY = null;
  const [known, all] = await learned(group);
  const srs = store.get('gichul:srs', {});
  const daily = path.endsWith('/daily');
  const more = daily ? (await mixRefs(group, 'daily')).length : quiz.questions.filter((q) => q.answer && (!srs[homeOf(path, q).join('#')] || srs[homeOf(path, q).join('#')][1] <= today())).length;
  const listen = { ...quiz, questions: batch.map((i) => quiz.questions[i]) };
  mount(
    h('div', { class: 'headband' },
      h('button', { class: 'back', onclick: () => { if (location.hash.replace(/^#\/?/, '')) location.hash = '#/'; else route(); } }, '← 처음으로'),
      h('span', { class: 'titlepill' }, group)),
    h('div', { class: 'card' },
      h('h2', null, total ? `${total}문제 외웠어요! 🎉` : '지금 외울 문제를 다 외웠어요! 🎉'),
      h('div', { class: 'meter' }, h('i', { style: `width:${(known / all) * 100}%` })),
      h('p', { class: 'meta' }, `${group} ${known} / ${all} · 외운 문제는 내일, 3일 뒤, 7일 뒤에 한 번씩 다시 물어봐요.`),
      more ? learnBtn(path, '▶ 다음 10문제') : null,
      total && canSpeak ? h('button', { class: 'btn ghost wide', onclick: () => { store.set('gichul:what', 'short'); startListen(path, listen, { order: 'seq', subject: 'all', once: true }, 0); } }, '🎧 방금 외운 문제 귀로 듣기') : null,
      h('button', { class: 'btn ghost wide', onclick: () => { if (location.hash.replace(/^#\/?/, '')) location.hash = '#/'; else route(); } }, '오늘은 여기까지')));
}

// ── 전체 듣기: 한 번 누르면 문제 → 보기 → 생각할 시간 → 정답 → 다음 문제 ─────────
let WAKE = null;       // 듣는 동안 휴대폰 화면이 꺼지지 않게 (꺼지면 브라우저가 소리를 멈춘다)
async function wakeOn() {
  try { if (!WAKE && 'wakeLock' in navigator) { WAKE = await navigator.wakeLock.request('screen'); WAKE.addEventListener('release', () => { WAKE = null; }); } } catch (e) { WAKE = null; }
}
function wakeOff() { const w = WAKE; WAKE = null; if (w) w.release().catch(() => {}); }

function openVoice() {         // 아이폰: 누른 순간 한 번 소리를 열어 둬야 이어서 읽을 수 있다
  const hush = new SpeechSynthesisUtterance(' ');
  hush.volume = 0;
  speechSynthesis.speak(hush);
}

function startListen(path, quiz, opt, from) {
  let order = quiz.questions.map((_, i) => i);
  if (opt.subject !== 'all') order = order.filter((i) => String(quiz.questions[i].subject) === opt.subject);
  if (opt.order === 'shuffle') shuffle(order);
  if (!order.length) return;
  stopClock();
  stopSpeak();
  openVoice();
  PLAY = { path, quiz, order, i: from || 0, picks: {}, listen: true, playing: true, run: 0, reveal: false, at: -1, note: '',
           keep: opt.subject === 'all' && opt.order !== 'shuffle' && !opt.once, shuffled: opt.order === 'shuffle',
           think: store.get('gichul:think', 3), what: store.get('gichul:what', 'all'), loop: store.get('gichul:loop', false) };
  wakeOn();
  renderListen(true);
  const P = PLAY;
  voicesReady().then(() => { if (PLAY === P) runListen(); });
}

function saveListen(P, i) {
  if (!P.keep) return;
  const st = store.get(examKey(P.path), {});
  st.listen = i;
  store.set(examKey(P.path), st);
  store.set('gichul:heard', i > 0 ? { path: P.path, name: P.quiz.name, i } : null);
}

async function runListen() {
  const P = PLAY;
  if (!P || !P.listen) return;
  const id = ++P.run;
  const alive = () => PLAY === P && P.run === id && P.playing;
  const wait = async (ms, tick) => {
    const end = Date.now() + ms;
    while (alive() && Date.now() < end) { if (tick) tick(Math.ceil((end - Date.now()) / 1000)); await new Promise((r) => setTimeout(r, 100)); }
    return alive();
  };
  const say = async (text) => {
    const ok = await sayAll(text, alive);
    if (!ok && alive()) {                                   // 소리를 못 내면 조용히 넘어가지 않고 멈춘다
      P.playing = false;
      P.note = '이 브라우저에서 한국어 음성을 재생하지 못했어요. 크롬·엣지·사파리에서 열어 주세요.';
      renderListen(false);
    }
    return ok;
  };
  stopSpeak();
  if (!(await wait(80))) return;                            // 사파리는 멈춘 직후에 바로 읽으라고 하면 놓친다
  while (alive()) {
    const q = P.quiz.questions[P.order[P.i]];
    P.reveal = false; P.at = -1; P.note = '';
    renderListen(true);
    saveListen(P, P.i);
    const head = [`문제 ${P.i + 1}.`, q.stem || '그림 문제입니다. 화면을 보세요.', ...(q.box || [])];
    if (q.stem && q.images && q.images.length) head.push('그림은 화면을 보세요.');
    if (!(await say(head.join(' ')))) return;
    if (P.what === 'all') {
      const cs = q.choices || [];
      for (let k = 0; k < cs.length; k++) {
        P.at = k; renderListen(false);
        if (!(await say(`${NUM_WORD[k + 1] || k + 1 + '번'}. ${cs[k]}`))) return;
      }
      P.at = -1; renderListen(false);
      if (P.think > 0 && !(await wait(P.think * 1000, (s) => { if (P.note !== `생각할 시간 ${s}초`) { P.note = `생각할 시간 ${s}초`; renderListen(false); } }))) return;
    }
    P.note = ''; P.reveal = true; renderListen(false);
    const a = q.answer;
    if (!(await say(a ? `정답은 ${NUM_WORD[a] || a + '번'}. ${(q.choices || [])[a - 1] || ''}` : '이 문제는 정답 정보가 없습니다.'))) return;
    if (!(await wait(700))) return;
    if (P.i < P.order.length - 1) { P.i++; continue; }
    saveListen(P, 0);
    if (!P.loop) { renderListenEnd(); return; }
    if (P.shuffled) shuffle(P.order);
    P.i = 0;
  }
}

function listenGo(d) {        // 앞뒤 문제로
  const P = PLAY;
  P.i = Math.max(0, Math.min(P.order.length - 1, P.i + d));
  P.playing = true;
  runListen();
}
function listenToggle() {
  const P = PLAY;
  P.playing = !P.playing;
  if (P.playing) { wakeOn(); runListen(); } else { P.run++; stopSpeak(); P.at = -1; P.note = '멈춤 — 다시 누르면 이 문제부터 읽어요'; renderListen(false); }
}

function renderListen(top) {
  const P = PLAY;
  const q = P.quiz.questions[P.order[P.i]];
  const total = P.order.length;
  const ans = q.answer;
  const pick = (key, storeKey, items, restart) => h('div', { class: 'seg' }, items.map(([v, label]) =>
    h('button', { class: P[key] === v ? 'on' : '', onclick: () => { P[key] = v; store.set(storeKey, v); renderListen(false); if (restart && P.playing) runListen(); } }, label)));
  P.rate = +store.get('gichul:rate', 1) || 1;
  const row = (n, t, k) => {
    const cls = 'choice' + (P.reveal ? (n === ans ? ' correct' : ' dim') : P.at === k ? ' reading' : '');
    return h('div', { class: cls }, h('span', { class: 'num' }, n), t != null ? h('span', { class: 'tx' }, t) : null,
      P.reveal && n === ans && t != null ? h('span', { class: 'tag' }, '정답') : null);
  };
  const y = window.scrollY;
  const more = P.more;
  mount(
    h('div', { class: 'headband' },
      h('button', { class: 'back', onclick: () => route() }, '← 그만 듣기'),
      h('span', { class: 'titlepill' }, P.quiz.name)),
    h('div', { class: 'bar' }, h('i', { style: `width:${((P.i + 1) / total) * 100}%` })),
    h('div', { class: 'card listen' },
      h('div', { class: 'qhead' },
        h('span', { class: 'qbadge' }, `Q ${P.i + 1}`),
        h('span', { class: 'qcount' }, `/ ${total}`),
        q.subject != null ? h('span', { class: 'qsubj' }, subjName(q.subject)) : null, originTag(q)),
      q.stem ? h('p', { class: 'stem' }, stemText(q.stem)) : null,
      q.box && q.box.length ? h('div', { class: 'qbox' }, q.box.map((t) => h('p', null, t))) : null,
      q.images && q.images.length ? h('div', { class: 'qimgs' }, q.images.map((src) => h('img', { src: imgSrc(P.path, q, src), alt: '문제 그림' }))) : null,
      q.choices && q.choices.length
        ? h('div', { class: 'choices' }, q.choices.map((t, k) => row(k + 1, t, k)))
        : h('div', { class: 'numrow' }, Array.from({ length: q.n || 4 }, (_, k) => row(k + 1, null, k)))),
    h('div', { class: 'lbar' },
      h('p', { class: 'lnote' }, P.note || (P.reveal ? `정답 ${ans || '-'}번` : '읽는 중')),
      h('div', { class: 'lbtns' },
        h('button', { class: 'btn ghost', title: '이전 문제', disabled: P.i === 0, onclick: () => listenGo(-1) }, '← 이전'),
        h('button', { class: 'btn play', onclick: listenToggle }, P.playing ? '⏸ 멈춤' : '▶ 계속'),
        h('button', { class: 'btn ghost', title: '다음 문제', disabled: P.i === total - 1, onclick: () => listenGo(1) }, '다음 →'),
        h('button', { class: 'btn ghost', onclick: () => { P.more = !P.more; renderListen(false); } }, more ? '설정 닫기' : '설정')),
      more ? h('div', { class: 'lset' },
        h('div', { class: 'opt' }, h('span', null, '속도'), pick('rate', 'gichul:rate', [[0.8, '0.8배'], [1, '1배'], [1.2, '1.2배'], [1.5, '1.5배'], [2, '2배']], true)),
        h('div', { class: 'opt' }, h('span', null, '생각할 시간'), pick('think', 'gichul:think', [[0, '없음'], [3, '3초'], [5, '5초'], [10, '10초']])),
        h('div', { class: 'opt' }, h('span', null, '읽는 내용'), pick('what', 'gichul:what', [['all', '문제 · 보기 · 정답'], ['short', '문제 · 정답만 빠르게']], true)),
        h('div', { class: 'opt' }, h('span', null, '끝까지 들으면'), pick('loop', 'gichul:loop', [[false, '멈춤'], [true, '처음부터 반복']]))) : null));
  if (!top) window.scrollTo(0, y);
}

function renderListenEnd() {
  const { path, quiz, order } = PLAY;
  const group = groupOf(path);
  wakeOff();
  mount(
    h('div', { class: 'headband' },
      h('button', { class: 'back', onclick: () => { location.hash = '#/c/' + encodeURIComponent(group); } }, '← ' + group),
      h('span', { class: 'titlepill' }, quiz.name)),
    h('div', { class: 'card' },
      h('h2', null, `${order.length}문제 다 들었어요!`),
      h('p', { class: 'meta' }, '이제 직접 풀면서 얼마나 외웠는지 확인해 보세요.'),
      h('div', { class: 'actions' },
        h('button', { class: 'btn', onclick: () => startPlay(path, quiz, { order: 'shuffle', subject: 'all', mode: 'solve' }, null) }, '▶ 섞어서 풀어보기'),
        h('button', { class: 'btn ghost', onclick: () => startListen(path, quiz, { order: 'seq', subject: 'all' }, 0) }, '🎧 처음부터 다시 듣기'),
        h('a', { class: 'btn ghost', href: '#/c/' + encodeURIComponent(group) }, '다른 회차'))),
    subscribeBox('다음 회차도 귀로 들으며 굳혀 보세요.'));
  PLAY = null;
}
document.addEventListener('visibilitychange', () => {       // 다른 앱에 갔다 오면 소리가 끊겨 있을 수 있다 → 그 문제부터 다시
  if (document.visibilityState !== 'visible' || !PLAY || !PLAY.listen || !PLAY.playing) return;
  wakeOn();
  if (!speechSynthesis.speaking && !/^생각할/.test(PLAY.note)) runListen();
});

// ── 결과 ───────────────────────────────────────────────────────────────────
function renderResult() {
  const P = PLAY;
  if (!P.watch) store.set('gichul:play', null);
  if (P.watch) stopWatch();
  const qs = P.quiz.questions;
  let correct = 0;
  const wrongList = [];
  const bySubj = new Map();
  P.order.forEach((qi, k) => {
    const q = qs[qi];
    const ok = q.answer && P.picks[k] === q.answer;
    if (ok) correct++;
    else wrongList.push({ q, pick: P.picks[k] });
    if (q.subject != null) {
      const s = bySubj.get(q.subject) || { c: 0, n: 0 };
      s.n++; if (ok) s.c++;
      bySubj.set(q.subject, s);
    }
  });
  const total = P.order.length;
  const score = Math.round((correct / total) * 100);

  // 기록: 최고 점수 · 오답 노트(이번에 맞힌 건 빼고 틀린 건 더함)
  const key = examKey(P.path);
  P.order.forEach((qi, k) => {
    const q = qs[qi];
    if (P.picks[k] == null || !q.answer) return;
    const ok = P.picks[k] === q.answer;
    noteWrong(P.path, q, ok);
    if (P.exam || P.watch) mark(P.path, q, ok);
  });
  const st = store.get(key, {});

  // 과목별 점수 → 합격/불합격 (과목별 40점 이상 · 평균 60점 이상, 기능사는 60점 이상)
  const rule = passRule(P.quiz);
  const subj = [...bySubj.entries()].map(([s, v]) => ({ s, pct: Math.round((v.c / v.n) * 1000) / 10 }));
  const avg = subj.length ? Math.round(subj.reduce((a, r) => a + r.pct, 0) / subj.length * 10) / 10 : score;
  const failSubj = rule.subject_min ? subj.filter((r) => r.pct < rule.subject_min) : [];
  const pass = avg >= rule.avg_min && failSubj.length === 0;
  const subjRows = subj.map((r) => h('div', { class: 'subj' },
    h('span', null, subjName(r.s)),
    h('span', { class: 't' }, h('i', { class: r.pct < (rule.subject_min || 0) ? 'low' : '', style: `width:${r.pct}%` })),
    h('span', { class: r.pct < (rule.subject_min || 0) ? 'cut' : '' }, `${r.pct}점` + (r.pct < (rule.subject_min || 0) ? ' 과락' : ''))));
  let verdict = null;
  if (P.full) {
    const why = pass ? `평균 ${avg}점 · 과락 없음`
      : (failSubj.length ? `${failSubj.map((r) => subjName(r.s)).join(', ')} 과락 (${rule.subject_min}점 미만)` : '')
        + (avg < rule.avg_min ? `${failSubj.length ? ' · ' : ''}평균 ${avg}점 (${rule.avg_min}점 미만)` : '');
    verdict = h('div', { class: 'verdict-box' },
      h('div', { class: 'stamp ' + (pass ? 'pass' : 'fail') }, pass ? '합격' : '불합격'),
      h('div', { class: 'why' }, h('b', null, why), h('span', null, `합격 기준: ${passText(P.quiz)}`)));
  } else if (P.subject !== 'all' && rule.subject_min) {
    const ok = score >= rule.subject_min;
    verdict = h('p', { class: 'feedback ' + (ok ? 'ok' : 'no') },
      `${subjName(P.subject.match(/^\d+$/) ? +P.subject : P.subject)} ${score}점 — ${ok ? '과락 통과' : `과락 (${rule.subject_min}점 미만)`}`);
  }
  if (P.full) {
    st.best = (!st.best || avg > st.best.score) ? { score: avg, pass, date: new Date().toISOString().slice(0, 10) } : st.best;
    store.set(key, st);
  }

  const group = groupOf(P.path);
  const quiz = P.quiz;
  const path = P.path;
  mount(
    h('div', { class: 'headband' },
      h('button', { class: 'back', onclick: () => { location.hash = '#/c/' + encodeURIComponent(group); } }, '← ' + group),
      h('span', { class: 'titlepill' }, quiz.name)),
    h('div', { class: 'card' },
      h('h2', null, P.exam ? '모의고사 결과' : '결과'),
      verdict,
      h('div', { class: 'score' }, h('b', null, P.full ? avg : score),
        h('span', null, `점${P.full && subj.length > 1 ? ' (과목 평균)' : ''} · ${correct} / ${total} 정답`
          + (P.exam ? ` · ${fmtTime(Date.now() - P.t0)}` : ''))),
      subjRows.length > 1 ? subjRows : null,
      h('div', { class: 'actions' },
        wrongList.length ? h('button', { class: 'btn', onclick: () => startPlay(path, quiz, { order: 'seq', subject: 'all', mode: 'solve' }, new Set(wrongList.map((w) => w.q.no))) },
          (wrongList.some((w) => w.pick == null) ? '틀리거나 안 푼 문제' : '틀린 문제') + ` 다시 (${wrongList.length})`) : null,
        h('button', { class: 'btn ghost', onclick: () => viewStart(path) }, '처음부터 다시'),
        h('a', { class: 'btn ghost', href: '#/c/' + encodeURIComponent(group) }, '다른 회차'),
        supportLink())),
    subscribeBox(P.full ? (pass ? '합격권이에요! 다음 회차도 귀로 들으며 굳혀 보세요.' : '틀린 문제는 영상으로 한 번 더 들으면 오래 남아요.') : null),
    booksBox(group),
    adBox(),
    wrongList.length ? h('div', { class: 'card' },
      h('h2', null, '오답 노트'),
      h('ul', { class: 'review' }, wrongList.map(({ q, pick }) => h('li', null,
        h('div', { class: 'rq' }, q.stem || '그림 문제'),
        h('div', { class: 'ra' },
          pick != null ? h('span', { class: 'you' }, `내 답 ${pick}번`) : h('span', { class: 'you' }, '안 풂'),
          ' · ',
          h('span', { class: 'ans' }, q.answer ? `정답 ${q.answer}번` : '정답 정보 없음'),
          q.answer && q.choices && q.choices[q.answer - 1] ? ' — ' + q.choices[q.answer - 1] : ''))))) : null);
  PLAY = null;
}

// ── 영상 보면서 풀기: 유튜브 재생 위치에 맞춰 그 문제의 보기가 뜬다 ─────────────
function watchable(quiz) {
  return !!(quiz.video && quiz.video.youtube && (quiz.video.timeline || []).length);
}
let YT_P = null;
function loadYT() {
  if (window.YT && window.YT.Player) return Promise.resolve();
  if (!YT_P) {
    YT_P = new Promise((res, rej) => {
      const prev = window.onYouTubeIframeAPIReady;
      window.onYouTubeIframeAPIReady = () => { if (prev) prev(); res(); };
      const s = document.createElement('script');
      s.src = 'https://www.youtube.com/iframe_api';
      s.onerror = () => { YT_P = null; rej(new Error('유튜브 플레이어를 불러오지 못했습니다. 인터넷 연결을 확인해 주세요.')); };
      document.head.append(s);
    });
  }
  return YT_P;
}
let WATCH = null;
function stopWatch() {
  if (!WATCH) return;
  clearInterval(WATCH.timer);
  try { WATCH.player.destroy(); } catch (e) { /* 이미 사라짐 */ }
  WATCH = null;
}

async function viewWatch(path, quiz, startNo) {
  stopWatch();
  const tl = quiz.video.timeline;
  const at = new Map(quiz.questions.map((q, i) => [q.no, i]));
  PLAY = { path, quiz, order: tl.map((t) => at.get(t.no)), i: -1, phase: '', picks: {}, full: true,
           watch: true, tl, t0: Date.now(), hold: store.get('gichul:hold', true), waiting: -1 };
  const P = PLAY;
  const group = groupOf(path);
  const holdBtn = h('button', { class: 'toggle' + (P.hold ? ' on' : ''), onclick: () => {
    P.hold = !P.hold; store.set('gichul:hold', P.hold);
    holdBtn.className = 'toggle' + (P.hold ? ' on' : '');
    holdBtn.textContent = P.hold ? '답할 때까지 멈춤 켬' : '답할 때까지 멈춤';
  } }, P.hold ? '답할 때까지 멈춤 켬' : '답할 때까지 멈춤');
  mount(
    h('div', { class: 'headband' },
      h('button', { class: 'back', onclick: () => { location.hash = '#/c/' + encodeURIComponent(group); } }, '← ' + group),
      h('span', { class: 'titlepill' }, quiz.name)),
    h('div', { class: 'player' }, h('div', { id: 'yt' })),
    h('div', { class: 'watchbar' },
      h('span', { class: 'wscore', id: 'wscore' }, `전체 ${tl.length}문제`),
      holdBtn,
      h('button', { class: 'btn small', onclick: () => renderResult() }, '채점 · 합격 확인')),
    h('div', { class: 'card', id: 'wq' },
      h('p', { class: 'meta' }, '▶ 영상을 재생하면 문제가 여기에 나와요. 보기를 누르면 바로 채점돼요.')));
  window.scrollTo(0, 0);
  await loadYT();
  if (PLAY !== P) return;                                // 기다리는 사이 다른 화면으로 갔으면 중단
  const first = startNo ? tl.find((t) => t.no === startNo) : null;
  const player = new YT.Player('yt', {
    videoId: quiz.video.youtube,
    playerVars: { playsinline: 1, rel: 0, modestbranding: 1, start: first ? Math.floor(first.start) : 0 },
  });
  WATCH = { player, timer: setInterval(watchTick, 200) };
}

function watchTick() {
  const P = PLAY;
  if (!P || !P.watch || !WATCH) return;
  const pl = WATCH.player;
  if (!pl || typeof pl.getCurrentTime !== 'function') return;
  const t = pl.getCurrentTime() || 0;
  const k = P.tl.findIndex((x) => t >= x.start && t < x.end);
  const phase = k < 0 ? (t >= P.tl[P.tl.length - 1].end ? 'end' : '') : (t >= P.tl[k].reveal ? 'reveal' : 'ask');
  // 답을 안 골랐으면 정답 공개 직전에 영상을 잠깐 멈춘다
  if (k >= 0 && phase === 'ask' && P.hold && P.picks[k] == null
      && t >= P.tl[k].reveal - 0.7 && pl.getPlayerState && pl.getPlayerState() === 1) {
    pl.pauseVideo();
    P.waiting = k;
    renderWatchQ();
  }
  if (k !== P.i || phase !== P.phase) { P.i = k; P.phase = phase; renderWatchQ(); }
}

function watchPick(n) {
  const P = PLAY;
  const k = P.i;
  if (k < 0 || P.picks[k] != null) return;
  P.picks[k] = n;
  if (P.waiting === k) {
    P.waiting = -1;
    try { WATCH.player.playVideo(); } catch (e) { /* 플레이어 준비 전 */ }
  }
  renderWatchQ();
}

function renderWatchQ() {
  const P = PLAY;
  const box = document.getElementById('wq');
  if (!P || !box) return;
  const vals = Object.entries(P.picks);
  const good = vals.filter(([k, v]) => P.quiz.questions[P.order[+k]].answer === v).length;
  const sc = document.getElementById('wscore');
  if (sc) sc.textContent = `맞힘 ${good} · 푼 문제 ${vals.length} / ${P.tl.length}`;
  if (P.i < 0) {
    box.replaceChildren(P.phase === 'end'
      ? h('div', null, h('h2', null, '영상 끝!'), h('p', { class: 'meta' }, '채점하고 합격인지 확인해 보세요.'),
          h('button', { class: 'btn', onclick: () => renderResult() }, '채점 · 합격 확인'))
      : h('p', { class: 'meta' }, '▶ 영상을 재생하면 문제가 여기에 나와요. 보기를 누르면 바로 채점돼요.'));
    return;
  }
  const k = P.i;
  const q = P.quiz.questions[P.order[k]];
  const picked = P.picks[k];
  const done = picked != null || P.phase === 'reveal';
  const ans = q.answer;
  const mk = (n, label) => {
    let cls = 'choice';
    if (done) cls += n === ans ? ' correct' : n === picked ? ' wrong' : ' dim';
    return h('button', { class: cls, disabled: done, onclick: () => watchPick(n) },
      h('span', { class: 'num' }, n), label != null ? h('span', { class: 'tx' }, label) : null,
      done && n === ans && label != null ? h('span', { class: 'tag' }, '정답') : null);
  };
  const choiceBox = q.choices && q.choices.length
    ? h('div', { class: 'choices' }, q.choices.map((t, i) => mk(i + 1, t)))
    : h('div', { class: 'numrow' }, Array.from({ length: q.n || 4 }, (_, i) => mk(i + 1, null)));
  let fb = null;
  if (picked != null) fb = picked === ans ? h('p', { class: 'feedback ok' }, '정답입니다!') : h('p', { class: 'feedback no' }, `아쉬워요 — 정답은 ${ans}번`);
  else if (P.phase === 'reveal') fb = h('p', { class: 'feedback' }, `정답은 ${ans}번 (안 풂)`);
  else if (P.waiting === k) fb = h('p', { class: 'feedback wait' }, '⏸ 답을 고르면 영상이 이어져요');
  const seek = (kk) => { if (kk >= 0 && kk < P.tl.length && WATCH) { WATCH.player.seekTo(P.tl[kk].start, true); WATCH.player.playVideo(); } };
  box.replaceChildren(...kids([
    h('div', { class: 'qhead' },
      h('span', { class: 'qbadge' }, `Q ${k + 1}`),
      h('span', { class: 'qcount' }, `/ ${P.tl.length}`),
      q.subject != null ? h('span', { class: 'qsubj' }, subjName(q.subject)) : null),
    q.stem ? h('p', { class: 'stem' }, stemText(q.stem)) : null,
    q.box && q.box.length ? h('div', { class: 'qbox' }, q.box.map((t) => h('p', null, t))) : null,
    q.images && q.images.length ? h('p', { class: 'meta' }, '그림은 영상 화면을 보세요.') : null,
    choiceBox,
    fb,
    h('div', { class: 'qfoot' },
      h('button', { class: 'btn ghost', disabled: k === 0, onclick: () => seek(k - 1) }, '← 이전 문제'),
      h('button', { class: 'btn ghost', disabled: k === P.tl.length - 1, onclick: () => seek(k + 1) }, '다음 문제 →'))]));
}

// ── 홈 화면 앱: 모든 문제와 그림을 기기에 저장해 인터넷 없이도 쓴다 ─────────────
let SAVING = false;
async function saveOffline() {
  if (SAVING || !navigator.onLine || !('serviceWorker' in navigator)) return;
  const say = (t) => { OFFLINE = t; const el = document.getElementById('offline'); if (el) el.textContent = t; };
  const idx = await getIndex();
  if (store.get('gichul:offline', '') === idx.updated) { say('📥 모든 문제가 저장돼 있어요. 인터넷 없이도 풀 수 있어요.'); return; }
  SAVING = true;
  try {
    await navigator.serviceWorker.ready;
    if (!navigator.serviceWorker.controller) await new Promise((r) => { navigator.serviceWorker.addEventListener('controllerchange', r, { once: true }); setTimeout(r, 3000); });
    let n = 0;
    for (const e of idx.exams) {
      const quiz = await getQuiz(e.path);
      const imgs = quiz.questions.flatMap((q) => q.images || []);
      const got = await Promise.all(imgs.map((s) => fetch(encPath(e.path) + '/' + s).then((r) => r.ok)));
      if (got.includes(false)) throw new Error('그림을 받지 못함');
      say(`📥 인터넷 없이 쓰도록 저장하는 중 ${++n} / ${idx.exams.length}`);
    }
    store.set('gichul:offline', idx.updated);
    say('📥 모든 문제가 저장됐어요. 이제 인터넷 없이도 풀 수 있어요.');
  } catch (e) {
    say('저장이 끊겼어요. 다음에 앱을 열면 이어서 저장해요.');
  }
  SAVING = false;
}
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});

// ── 키보드 ─────────────────────────────────────────────────────────────────
document.addEventListener('keydown', (e) => {
  if (!PLAY || e.ctrlKey || e.metaKey || e.altKey) return;
  const P = PLAY;
  if (P.learn) {
    if (/^[1-5]$/.test(e.key)) learnPick(+e.key);
    else if (e.key === 'Enter' && P.cur && P.cur.st === 0) learnDone(0);
    return;
  }
  if (P.listen) {
    if (e.key === ' ') { e.preventDefault(); listenToggle(); }
    else if (e.key === 'ArrowRight' && P.i < P.order.length - 1) listenGo(1);
    else if (e.key === 'ArrowLeft' && P.i > 0) listenGo(-1);
    return;
  }
  if (P.watch) {
    if (/^[1-5]$/.test(e.key) && P.i >= 0) watchPick(+e.key);
    return;
  }
  const q = P.quiz.questions[P.order[P.i]];
  const cnt = (q.choices && q.choices.length) || q.n || 4;
  if (/^[1-5]$/.test(e.key) && +e.key <= cnt && (P.picks[P.i] == null || P.exam) && !P.memo) {
    const btns = app.querySelectorAll('.choice');
    if (btns[+e.key - 1]) btns[+e.key - 1].click();
  } else if (e.key === 'Enter' || e.key === 'ArrowRight') {
    e.preventDefault(); next();
  } else if (e.key === 'ArrowLeft' && P.i > 0) {
    stopAuto(); P.i--; stopSpeak(); renderPlay();
  } else if (e.key === 's' || e.key === 'S') {
    readQuestion(q);
  }
});

route();
