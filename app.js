/* 예진아씨의 루틴앱 — 화면 동작
   기록은 이 브라우저의 localStorage에만 저장한다(로그인 없음).
   저장 관련 코드는 아래 store 한 곳에 모아 두었다. 나중에 Supabase 등으로 바꿀 때 여기만 손대면 된다. */

/* ── 저장소 ───────────────────────────────────────── */
const KEY = 'yejin-routine.v1';

const DEFAULT_STATE = {
  sound:    { sentence: false, quote: false },  // 소리는 항상 꺼진 상태로 시작한다
  rate:     1,
  voiceURI: '',
  autoKo:   false,
  font:     1,
  cursor:   0,          // 다음에 공부할 문장의 번호
  days:     {}          // "2026-08-17": { sentence:true, quote:true, sentenceIndex:3 }
};

const store = {
  state: null,
  usable: (() => {                       // 저장이 막힌 환경(미리보기 창 등)인지 확인한다
    try {
      localStorage.setItem('__test__', '1');
      localStorage.removeItem('__test__');
      return true;
    } catch (e) { return false; }
  })(),
  load() {
    try {
      const raw = localStorage.getItem(KEY);
      this.state = raw ? { ...DEFAULT_STATE, ...JSON.parse(raw) } : { ...DEFAULT_STATE };
      this.state.sound = { ...DEFAULT_STATE.sound, ...(this.state.sound || {}) };
      this.state.days  = this.state.days || {};
    } catch (e) {
      this.state = { ...DEFAULT_STATE };
    }
    return this.state;
  },
  save() {
    if (!this.usable) return;            // 저장이 안 되는 곳에서도 앱은 그대로 쓸 수 있게 둔다
    try { localStorage.setItem(KEY, JSON.stringify(this.state)); }
    catch (e) { toast('기록을 저장하지 못했어요.'); }
  },
  day(date) {
    if (!this.state.days[date]) this.state.days[date] = { sentence: false, quote: false };
    return this.state.days[date];
  },
  clear() {
    try { localStorage.removeItem(KEY); } catch (e) {}
    this.state = { ...DEFAULT_STATE, sound: { ...DEFAULT_STATE.sound }, days: {} };
  }
};

/* ── 날짜 도우미 ──────────────────────────────────── */
const pad = n => String(n).padStart(2, '0');
const ymd = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const parseYmd = s => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
const addDays = (d, n) => { const x = new Date(d); x.setDate(x.getDate() + n); return x; };
const dayNumber = d => Math.floor(new Date(d.getFullYear(), d.getMonth(), d.getDate()) / 86400000);

const WEEK = ['일', '월', '화', '수', '목', '금', '토'];
function koreanDate(d) {
  return `${d.getFullYear()}년 ${d.getMonth() + 1}월 ${d.getDate()}일 ${WEEK[d.getDay()]}요일`;
}

/* ── 소리 (버튼을 눌렀을 때만 재생된다) ───────────── */
const speech = {
  ok: typeof window !== 'undefined' && 'speechSynthesis' in window,
  voices: [],
  refresh() {
    if (!this.ok) return;
    const all = speechSynthesis.getVoices();
    this.voices = all.filter(v => /^en/i.test(v.lang));   // 영어 문장용
    this.korean = all.filter(v => /^ko/i.test(v.lang));   // 명언용
    fillVoiceSelect();
  },
  korean: [],
  pick(lang = 'en') {
    if (/^ko/i.test(lang)) return this.korean[0] || null;
    if (!this.voices.length) return null;
    const wanted = store.state.voiceURI;
    if (wanted) {
      const found = this.voices.find(v => v.voiceURI === wanted);
      if (found) return found;
    }
    const prefer = ['Google US English', 'Samantha', 'Microsoft Aria', 'Microsoft Zira', 'Microsoft Jenny'];
    for (const name of prefer) {
      const v = this.voices.find(x => x.name.includes(name));
      if (v) return v;
    }
    return this.voices.find(v => v.lang === 'en-US') || this.voices[0];
  },
  speak(text, { rate = 1, button = null, lang = 'en-US' } = {}) {
    if (!this.ok) { toast('이 브라우저는 소리 읽기를 지원하지 않아요. 크롬이나 엣지에서 열어 보세요.'); return; }
    // 크롬에서는 재생 중이 아닐 때 cancel()을 부르면 다음 소리가 먹통이 되는 일이 있다
    if (speechSynthesis.speaking || speechSynthesis.pending) speechSynthesis.cancel();
    document.querySelectorAll('.is-speaking').forEach(b => {
      b.classList.remove('is-speaking');
      if (b.dataset.label) b.textContent = b.dataset.label;
    });

    const u = new SpeechSynthesisUtterance(text);
    u.lang = lang;
    u.rate = rate;
    u.pitch = 1;
    const v = this.pick(lang);
    if (v) { u.voice = v; u.lang = v.lang; }

    if (button && !button.dataset.label) button.dataset.label = button.textContent;
    const restore = () => {
      if (!button) return;
      button.classList.remove('is-speaking');
      button.textContent = button.dataset.label;
    };

    let started = false;
    u.onstart = () => {
      started = true;
      if (button) { button.classList.add('is-speaking'); button.textContent = '🔊 읽는 중…'; }
    };
    u.onend = restore;
    u.onerror = e => {
      restore();
      toast(`소리를 재생하지 못했어요${e && e.error ? ` (${e.error})` : ''}. 볼륨을 확인해 주세요.`);
    };

    // 아무 일도 일어나지 않으면 잠자코 있지 말고 이유를 알려 준다
    setTimeout(() => {
      if (!started && !speechSynthesis.speaking) {
        restore();
        toast('소리가 시작되지 않았어요. 컴퓨터 볼륨과 탭 음소거를 확인해 주세요.');
      }
    }, 2500);

    speechSynthesis.speak(u);
    setTimeout(() => { if (speechSynthesis.paused) speechSynthesis.resume(); }, 120);
  },
  stop() { if (this.ok) speechSynthesis.cancel(); }
};

/* ── 오늘의 내용 고르기 ───────────────────────────── */
function levelOf(index) {
  const s = SENTENCES[index % SENTENCES.length];
  return LEVELS.find(l => l.no === s.lv) || LEVELS[0];
}
function levelRange(lv) {
  const first = SENTENCES.findIndex(s => s.lv === lv);
  const total = SENTENCES.filter(s => s.lv === lv).length;
  return { first, total };
}
function todaySentenceIndex(date) {
  const rec = store.state.days[date];
  if (rec && typeof rec.sentenceIndex === 'number') return rec.sentenceIndex;
  return store.state.cursor % SENTENCES.length;
}

/* 날짜마다 다른 명언을 고르되, 한 바퀴 돌기 전에는 겹치지 않게 한다 */
function gcd(a, b) { return b ? gcd(b, a % b) : a; }
function pickByDay(list, date, offset = 0) {
  const n = list.length;
  let step = 7;
  while (gcd(step, n) !== 1) step++;
  const day = dayNumber(parseYmd(date));
  return list[(((day * step + offset) % n) + n) % n];
}

/* ── 화면 요소 ────────────────────────────────────── */
const $ = id => document.getElementById(id);
let today = ymd(new Date());
let calCursor = new Date();

/* ── 토스트 ───────────────────────────────────────── */
let toastTimer = null;
function toast(msg) {
  const el = $('toast');
  el.textContent = msg;
  el.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { el.hidden = true; }, 2600);
}

/* ── 오늘 화면 그리기 ─────────────────────────────── */
function renderToday() {
  const st = store.state;
  const rec = store.day(today);
  const idx = todaySentenceIndex(today);
  const s = SENTENCES[idx];
  const lv = levelOf(idx);
  const { first, total } = levelRange(lv.no);
  const donePos = Math.min(idx - first + (rec.sentence ? 1 : 0), total);

  $('todayDate').textContent = koreanDate(new Date());

  // 문장
  $('levelBadge').textContent = `Level ${lv.no} · ${lv.name}`;
  $('levelFill').style.width = `${(donePos / total) * 100}%`;
  $('levelNote').textContent = `${lv.grade} · 이 레벨에서 ${donePos}/${total}문장`;
  $('sentenceEn').textContent = s.en;
  $('sentenceKoText').textContent = s.ko;
  $('sentenceTip').textContent = s.tip;

  const showKo = st.autoKo || $('toggleKo').dataset.open === '1';
  $('sentenceKo').hidden = !showKo;
  $('toggleKo').hidden = st.autoKo;
  $('toggleKo').textContent = showKo ? '해석 접기' : '해석 보기';
  $('toggleKo').setAttribute('aria-expanded', String(showKo));

  // 명언 — 한국어를 크게 보여 주고, 영어 원문은 원할 때만 펼친다
  const q = pickByDay(QUOTES, today);
  $('quoteKind').textContent = q.kind;
  $('quoteKo').textContent = `“${q.ko}”`;
  $('quoteSource').textContent = `— ${q.src}`;

  const hasOrigin = !!q.en;
  const showOrigin = hasOrigin && $('toggleOrigin').dataset.open === '1';
  $('toggleOrigin').hidden = !hasOrigin;
  $('quoteOrigin').hidden = !showOrigin;
  $('toggleOrigin').textContent = showOrigin ? '원문 접기' : '원문 보기';
  $('toggleOrigin').setAttribute('aria-expanded', String(showOrigin));
  if (hasOrigin) $('quoteEn').textContent = `“${q.en}”`;
  $('playOrigin').hidden = !(showOrigin && st.sound.quote);

  // 체크 상태
  $('checkSentence').checked = !!rec.sentence;
  $('checkQuote').checked = !!rec.quote;

  // 칭찬
  const praise = pickByDay(PRAISES, today);
  $('praiseEn').textContent = praise.en;
  $('praiseKo').textContent = praise.ko;
  $('praiseSentence').hidden = !rec.sentence;
  $('playPraise').hidden = !(rec.sentence && st.sound.sentence);

  const praise2 = pickByDay(PRAISES, today, 9);
  $('praiseQuoteEn').textContent = praise2.en;
  $('praiseQuoteKo').textContent = praise2.ko;
  $('praiseQuote').hidden = !rec.quote;

  // 완주 배너
  const bothDone = rec.sentence && rec.quote;
  $('doneBanner').hidden = !bothDone;
  if (bothDone) {
    const st2 = streak();
    $('doneSub').textContent = st2 > 1
      ? `${st2}일 연속으로 두 가지 루틴을 모두 마쳤어요.`
      : '오늘 두 가지 루틴을 모두 마쳤어요. 내일도 만나요.';
  }

  // 상단 한 줄
  const cur = streak();
  $('streakLine').textContent = cur > 0
    ? `🔥 ${cur}일 연속 완주 중이에요`
    : '오늘의 루틴을 시작해 보세요';

  syncSoundUI();
}

function syncSoundUI() {
  const st = store.state;
  $('soundSentence').checked = st.sound.sentence;
  $('soundQuote').checked = st.sound.quote;

  // 버튼을 꺼진 채로 두면 눌러도 아무 일이 없어 답답하다.
  // 대신 '무음' 표시를 하고, 누르면 무엇을 해야 하는지 알려 준다.
  const setBtns = (on, ids, hintId, what) => {
    ids.forEach(id => {
      const b = $(id);
      b.disabled = false;
      b.classList.toggle('is-muted', !on);
      b.setAttribute('aria-disabled', String(!on));
    });
    $(hintId).textContent = on
      ? `버튼을 누를 때만 소리가 납니다. ${what}`
      : '지금은 무음이에요. 위 스위치를 켜야 소리가 납니다.';
  };
  setBtns(st.sound.sentence, ['playSentence', 'playSentenceSlow'], 'hintSentence', '주변이 조용하면 꺼 두세요.');
  setBtns(st.sound.quote, ['playQuote', 'playQuoteSlow'], 'hintQuote',
    speech.korean.length ? '한국어로 읽어 줍니다.' : '이 컴퓨터에 한국어 목소리가 없어 어색하게 들릴 수 있어요.');

  if (!st.sound.sentence || !$('checkSentence').checked) $('playPraise').hidden = true;
}

/* 소리가 꺼져 있으면 재생 대신 안내를 띄운다 */
function guardSound(kind) {
  if (store.state.sound[kind]) return true;
  toast(kind === 'sentence'
    ? "‘발음 소리 사용하기’ 스위치를 먼저 켜 주세요."
    : "‘명언 소리 사용하기’ 스위치를 먼저 켜 주세요.");
  return false;
}

/* ── 기록 계산 ────────────────────────────────────── */
function isFull(date) {
  const r = store.state.days[date];
  return !!(r && r.sentence && r.quote);
}
function streak() {
  let n = 0;
  let d = new Date();
  if (!isFull(ymd(d))) d = addDays(d, -1);          // 오늘 아직 안 했으면 어제부터 센다
  while (isFull(ymd(d))) { n++; d = addDays(d, -1); }
  return n;
}
function bestStreak() {
  const dates = Object.keys(store.state.days).filter(isFull).sort();
  let best = 0, run = 0, prev = null;
  for (const ds of dates) {
    if (prev && ymd(addDays(parseYmd(prev), 1)) === ds) run++;
    else run = 1;
    best = Math.max(best, run);
    prev = ds;
  }
  return best;
}
function totalSentences() {
  return Object.values(store.state.days).filter(r => r.sentence).length;
}

/* ── 기록 화면 ────────────────────────────────────── */
function renderRecord() {
  $('statStreak').textContent = streak();
  $('statTotal').textContent = totalSentences();
  $('statBest').textContent = bestStreak();
  $('statLevel').textContent = levelOf(todaySentenceIndex(today)).no;

  // 달력
  const y = calCursor.getFullYear(), m = calCursor.getMonth();
  $('calTitle').textContent = `${y}년 ${m + 1}월`;
  const firstDay = new Date(y, m, 1).getDay();
  const lastDate = new Date(y, m + 1, 0).getDate();
  const grid = $('calGrid');
  grid.innerHTML = '';
  for (let i = 0; i < firstDay; i++) {
    const b = document.createElement('div');
    b.className = 'cal-cell blank';
    grid.appendChild(b);
  }
  for (let d = 1; d <= lastDate; d++) {
    const ds = `${y}-${pad(m + 1)}-${pad(d)}`;
    const r = store.state.days[ds];
    const cell = document.createElement('div');
    cell.className = 'cal-cell';
    if (r && r.sentence && r.quote) cell.classList.add('full');
    else if (r && (r.sentence || r.quote)) cell.classList.add('half');
    if (ds === today) cell.classList.add('today');
    cell.textContent = d;
    grid.appendChild(cell);
  }

  // 공부한 문장 목록
  const list = $('historyList');
  list.innerHTML = '';
  const rows = Object.entries(store.state.days)
    .filter(([, r]) => r.sentence && typeof r.sentenceIndex === 'number')
    .sort((a, b) => b[0].localeCompare(a[0]))
    .slice(0, 30);
  rows.forEach(([ds, r]) => {
    const s = SENTENCES[r.sentenceIndex % SENTENCES.length];
    const li = document.createElement('li');
    li.innerHTML = `<span class="h-date"></span><p class="h-en"></p><p class="h-ko"></p>`;
    li.querySelector('.h-date').textContent = ds.replace(/-/g, '.');
    li.querySelector('.h-en').textContent = s.en;
    li.querySelector('.h-ko').textContent = s.ko;
    list.appendChild(li);
  });
  $('historyEmpty').hidden = rows.length > 0;
}

/* ── 설정 화면 ────────────────────────────────────── */
function fillVoiceSelect() {
  const sel = $('voiceSelect');
  const cur = store.state.voiceURI;
  sel.innerHTML = '<option value="">자동 선택</option>';
  speech.voices.forEach(v => {
    const o = document.createElement('option');
    o.value = v.voiceURI;
    o.textContent = `${v.name} (${v.lang})`;
    sel.appendChild(o);
  });
  sel.value = speech.voices.some(v => v.voiceURI === cur) ? cur : '';
}
function renderSettings() {
  const st = store.state;
  $('rateSelect').value = String(st.rate);
  $('autoKo').checked = st.autoKo;
  $('fontSelect').value = String(st.font);
  $('speechSupport').textContent = speech.ok
    ? '이 브라우저에서 소리 읽기를 쓸 수 있어요. 목소리 목록은 브라우저에 설치된 것에 따라 달라집니다.'
    : '이 브라우저는 소리 읽기를 지원하지 않아요. 크롬이나 엣지에서 열어 보세요.';

  const sel = $('levelSelect');
  if (!sel.options.length) {
    LEVELS.forEach(l => {
      const o = document.createElement('option');
      o.value = String(l.no);
      o.textContent = `Level ${l.no} · ${l.name} (${l.grade})`;
      sel.appendChild(o);
    });
  }
  sel.value = String(levelOf(todaySentenceIndex(today)).no);
  fillVoiceSelect();
}

function applyFont() {
  document.documentElement.style.setProperty('--scale', String(store.state.font));
}

/* ── 화면 전환 ────────────────────────────────────── */
function showView(name) {
  ['today', 'record', 'settings'].forEach(v => {
    $(`view-${v}`).hidden = v !== name;
  });
  document.querySelectorAll('.tab').forEach(t => {
    const on = t.dataset.view === name;
    t.classList.toggle('is-active', on);
    t.setAttribute('aria-selected', String(on));
  });
  speech.stop();
  if (name === 'record') renderRecord();
  if (name === 'settings') renderSettings();
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

/* ── 하루가 바뀌었는지 확인 ───────────────────────── */
function checkDateChange() {
  const now = ymd(new Date());
  if (now !== today) {
    today = now;
    calCursor = new Date();
    renderToday();
  }
}

/* ── 이벤트 연결 ──────────────────────────────────── */
function bind() {
  document.querySelectorAll('.tab').forEach(t => {
    t.addEventListener('click', () => showView(t.dataset.view));
  });

  // 해석 보기
  $('toggleKo').addEventListener('click', () => {
    const btn = $('toggleKo');
    btn.dataset.open = btn.dataset.open === '1' ? '' : '1';
    renderToday();
  });

  // 소리 스위치
  $('soundSentence').addEventListener('change', e => {
    store.state.sound.sentence = e.target.checked;
    store.save();
    if (!e.target.checked) speech.stop();
    renderToday();
  });
  $('soundQuote').addEventListener('change', e => {
    store.state.sound.quote = e.target.checked;
    store.save();
    if (!e.target.checked) speech.stop();
    renderToday();
  });

  // 듣기 버튼
  const rate = () => Number(store.state.rate) || 1;
  $('playSentence').addEventListener('click', e => {
    if (!guardSound('sentence')) return;
    speech.speak($('sentenceEn').textContent, { rate: rate(), button: e.currentTarget });
  });
  $('playSentenceSlow').addEventListener('click', e => {
    if (!guardSound('sentence')) return;
    speech.speak($('sentenceEn').textContent, { rate: Math.max(0.5, rate() * 0.65), button: e.currentTarget });
  });
  const quoteLine = () => {
    const q = pickByDay(QUOTES, today);
    return `${q.ko} ${q.src.replace(/,/g, ' ')}`;   // 명언과 출처를 이어서 읽어 준다
  };
  $('playQuote').addEventListener('click', e => {
    if (!guardSound('quote')) return;
    speech.speak(quoteLine(), { rate: rate(), button: e.currentTarget, lang: 'ko-KR' });
  });
  $('playQuoteSlow').addEventListener('click', e => {
    if (!guardSound('quote')) return;
    speech.speak(quoteLine(), { rate: Math.max(0.5, rate() * 0.7), button: e.currentTarget, lang: 'ko-KR' });
  });
  $('playOrigin').addEventListener('click', e =>
    speech.speak(pickByDay(QUOTES, today).en, { rate: rate(), button: e.currentTarget, lang: 'en-US' }));
  $('toggleOrigin').addEventListener('click', () => {
    const btn = $('toggleOrigin');
    btn.dataset.open = btn.dataset.open === '1' ? '' : '1';
    renderToday();
  });
  $('playPraise').addEventListener('click', e =>
    speech.speak($('praiseEn').textContent, { rate: rate(), button: e.currentTarget }));

  // 체크 — 문장
  $('checkSentence').addEventListener('change', e => {
    const rec = store.day(today);
    if (e.target.checked) {
      rec.sentence = true;
      if (typeof rec.sentenceIndex !== 'number') {
        rec.sentenceIndex = store.state.cursor % SENTENCES.length;
        store.state.cursor = (store.state.cursor + 1) % SENTENCES.length;
      }
      const before = levelOf(rec.sentenceIndex).no;
      const after = levelOf(store.state.cursor).no;
      store.save();
      renderToday();
      if (store.state.cursor === 0) toast('모든 문장을 한 바퀴 끝냈어요! 다시 Level 1부터 복습해요 🎉');
      else if (after > before) toast(`축하해요! Level ${after} · ${levelOf(store.state.cursor).name} 로 올라갔어요 🌱`);
      else toast('오늘 문장 완료!');
    } else {
      // 실수로 눌렀을 때 되돌리기
      if (typeof rec.sentenceIndex === 'number') {
        store.state.cursor = rec.sentenceIndex;
        delete rec.sentenceIndex;
      }
      rec.sentence = false;
      store.save();
      renderToday();
    }
  });

  // 체크 — 명언
  $('checkQuote').addEventListener('change', e => {
    store.day(today).quote = e.target.checked;
    store.save();
    renderToday();
    if (e.target.checked) toast('오늘의 명언 완료!');
  });

  // 설정
  $('rateSelect').addEventListener('change', e => { store.state.rate = Number(e.target.value); store.save(); });
  $('voiceSelect').addEventListener('change', e => {
    store.state.voiceURI = e.target.value; store.save();
    if (store.state.sound.sentence || store.state.sound.quote) {
      speech.speak('This is the voice you selected.', { rate: Number(store.state.rate) || 1 });
    }
  });
  $('autoKo').addEventListener('change', e => { store.state.autoKo = e.target.checked; store.save(); renderToday(); });
  $('fontSelect').addEventListener('change', e => {
    store.state.font = Number(e.target.value); store.save(); applyFont();
  });
  $('levelSelect').addEventListener('change', e => {
    const lv = Number(e.target.value);
    const { first } = levelRange(lv);
    store.state.cursor = first;
    const rec = store.state.days[today];
    if (rec && !rec.sentence) delete rec.sentenceIndex;
    store.save();
    renderToday();
    toast(`Level ${lv}의 첫 문장부터 시작해요.`);
  });

  // 소리 시험 — 스위치와 상관없이 재생해 보고 결과를 글로 알려 준다
  const runTest = (text, lang) => {
    const el = $('testResult');
    if (!speech.ok) { el.textContent = '이 브라우저는 소리 읽기를 지원하지 않아요. 크롬이나 엣지에서 열어 보세요.'; return; }
    const voice = speech.pick(lang);
    el.textContent = `${voice ? voice.name : '기본'} 목소리로 재생을 시작합니다…`;
    if (speechSynthesis.speaking || speechSynthesis.pending) speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(text);
    u.lang = lang;
    u.rate = Number(store.state.rate) || 1;
    if (voice) { u.voice = voice; u.lang = voice.lang; }
    let started = false;
    u.onstart = () => { started = true; el.textContent = '소리가 나오고 있어요. 안 들리면 기기 볼륨을 올려 보세요.'; };
    u.onend = () => { if (started) el.textContent = '소리 재생을 마쳤습니다. 잘 들렸다면 정상이에요.'; };
    u.onerror = e => { el.textContent = `재생에 실패했어요${e && e.error ? ` (${e.error})` : ''}. 브라우저 소리 권한을 확인해 주세요.`; };
    setTimeout(() => {
      if (!started && !speechSynthesis.speaking) {
        el.textContent = '재생이 시작되지 않았어요. 탭 음소거(주소창의 스피커 표시)와 기기 볼륨을 확인해 주세요.';
      }
    }, 2500);
    speechSynthesis.speak(u);
    setTimeout(() => { if (speechSynthesis.paused) speechSynthesis.resume(); }, 120);
  };
  $('testSoundKo').addEventListener('click', () => runTest('안녕하세요. 소리가 잘 들리시나요?', 'ko-KR'));
  $('testSoundEn').addEventListener('click', () => runTest('Hello. Can you hear me clearly?', 'en-US'));

  $('calPrev').addEventListener('click', () => { calCursor.setMonth(calCursor.getMonth() - 1); renderRecord(); });
  $('calNext').addEventListener('click', () => { calCursor.setMonth(calCursor.getMonth() + 1); renderRecord(); });

  $('exportBtn').addEventListener('click', () => {
    const blob = new Blob([JSON.stringify(store.state, null, 2)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `루틴기록-${today}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  });

  $('resetBtn').addEventListener('click', () => {
    if (!confirm('지금까지의 모든 기록이 지워집니다. 정말 초기화할까요?')) return;
    store.clear();
    applyFont();
    renderToday();
    renderSettings();
    toast('처음 상태로 되돌렸어요.');
  });

  document.addEventListener('visibilitychange', () => {
    if (document.hidden) speech.stop();
    else checkDateChange();
  });
  window.addEventListener('focus', checkDateChange);
  setInterval(checkDateChange, 60000);
}

/* ── 시작 ─────────────────────────────────────────── */
store.load();
applyFont();
bind();
renderToday();

// 저장이 막힌 곳(미리보기 창 등)에서는 사실대로 알리고, 되지 않는 버튼은 감춘다
$('storageWarn').hidden = store.usable;
if (!store.usable || window.self !== window.top) $('exportBtn').hidden = true;

/* 카카오톡·인스타그램 같은 앱 안의 브라우저에서 열면
   소리(음성 합성)와 저장이 막히는 경우가 많다. 밖으로 나갈 길을 알려 준다. */
(() => {
  const ua = navigator.userAgent;
  const inKakao = /KAKAOTALK/i.test(ua);
  const inApp = inKakao || /FBAN|FBAV|FB_IAB|Instagram|Line\/|NAVER\(inapp|DaumApps|everytimeApp/i.test(ua);
  if (!inApp) return;

  $('inappNote').hidden = false;
  $('inappNote').querySelector('.warn-title').textContent =
    inKakao ? '카카오톡 안에서 열었어요' : '앱 안의 브라우저에서 열었어요';
  $('openExternal').addEventListener('click', () => {
    const url = location.href.split('#')[0];
    if (inKakao) {
      location.href = 'kakaotalk://web/openExternal?url=' + encodeURIComponent(url);
      return;
    }
    if (/Android/i.test(ua)) {
      location.href = 'intent://' + url.replace(/^https?:\/\//, '') +
                      '#Intent;scheme=https;package=com.android.chrome;end';
      return;
    }
    toast('오른쪽 아래 메뉴에서 ‘Safari로 열기’를 눌러 주세요.');
  });
})();
if (speech.ok) {
  speech.refresh();
  speechSynthesis.addEventListener('voiceschanged', () => speech.refresh());
}
