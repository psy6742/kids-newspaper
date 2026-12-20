/* 오늘의 신문 — v1.2 */
(() => {
  'use strict';

  const TODAY = (() => {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  })();
  const MONTH = TODAY.slice(0, 7);
  const STORE = 'oneul-sinmun-v1';
  const $ = (s, el = document) => el.querySelector(s);
  const $$ = (s, el = document) => Array.from(el.querySelectorAll(s));
  const el = (tag, cls, html) => {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    if (html !== undefined) n.innerHTML = html;
    return n;
  };
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

  /* ── 상태 ─────────────────────────────────────────── */
  const blank = () => ({
    v: 1,
    birth: '',         // 아이 생년월일 (YYYY-MM-DD). 비어 있으면 한국 나이 6살 기준
    read: {},          // id -> { date, field }
    quiz: [],          // { aid, type, correct, at }
    scraps: [],        // id[]
    flow: 'week',
    settings: { scaleAuto: true, scale: 1, texture: true, sound: true, preview: false }
  });

  let state = (() => {
    try {
      const raw = localStorage.getItem(STORE);
      if (!raw) return blank();
      const s = JSON.parse(raw);
      return Object.assign(blank(), s, { settings: Object.assign(blank().settings, s.settings || {}) });
    } catch { return blank(); }
  })();

  const save = () => {
    try { localStorage.setItem(STORE, JSON.stringify(state)); } catch {}
    scheduleCloud();
  };

  /* ── 호(issue) 보기 ───────────────────────────────
     ISSUES[0] 이 가장 최근 호(오늘 신문)이고, view 는 지금 펼쳐 보고 있는 호다.
     '이전 호 보기'에서 지난 호를 고르면 1면·기사 7편·단신이 그날 그대로 바뀐다. */
  /* 주소 파라미터 — 미리보기·주말 놀이터 확인용
     ?preview=1  다음 주 호까지 보기 (설정의 '다음 주 호 미리보기'와 같다)
     ?weekend=1  주말 놀이터를 조건과 상관없이 열어 보기   ?weekend=locked  잠금 화면 보기
     ?from=reading  독서 캘린더에서 넘어왔을 때 '← 책장으로' 버튼 */
  const QS = new URLSearchParams(location.search);
  const PREVIEW_PARAM = QS.get('preview') === '1';
  const WEEKEND_PARAM = QS.get('weekend') === '1' || QS.get('weekend') === 'open';
  const LOCK_PARAM = QS.get('weekend') === 'locked';
  const FROM_PARAM = QS.get('from') === 'reading';
  try { if (FROM_PARAM) sessionStorage.setItem('oneul.fromReading', '1'); } catch {}
  const backToShelf = () => {
    if (FROM_PARAM) return true;
    try { return sessionStorage.getItem('oneul.fromReading') === '1'; } catch { return false; }
  };

  const ALL_ISSUES = ISSUES.slice().sort((a, b) => String(b.iso).localeCompare(String(a.iso)));
  const ALL_ARTICLES = ALL_ISSUES.reduce((all, it) => all.concat(it.articles), []);
  const previewOn = () => PREVIEW_PARAM || !!state.settings.preview;
  const visibleIssues = () => {
    const list = ALL_ISSUES.filter((it) => previewOn() || String(it.iso) <= TODAY);
    return list.length ? list : ALL_ISSUES.slice(0, 1);
  };
  let view = visibleIssues()[0];
  const latestIssue = () => visibleIssues()[0];
  /* 오늘 기준 이번 주 호 — 미리보기로 다음 주 호를 펼쳐도 '이번 주'는 오늘 호다. */
  const todayIssue = () => ALL_ISSUES.find((it) => String(it.iso) <= TODAY) || visibleIssues()[0];
  const isLatest = () => view === latestIssue();
  const byId = (id) => ALL_ARTICLES.find((a) => a.id === id);
  const leadOf = (it) => it.articles.find((a) => a.lead) || it.articles[0];
  const issueOf = (a) => ALL_ISSUES.find((it) => it.articles.includes(a)) || latestIssue();
  const dateOf = (iso) => {
    const [y, m, d] = iso.split('-').map(Number);
    const names = ['일', '월', '화', '수', '목', '금', '토'];
    const dt = new Date(Date.UTC(y, m - 1, d));
    return { m, d, dow: dt.getUTCDay(), name: names[dt.getUTCDay()] };
  };
  const addDays = (iso, n) => {
    const [y, m, d] = iso.split('-').map(Number);
    const dt = new Date(Date.UTC(y, m - 1, d + n));
    return dt.toISOString().slice(0, 10);
  };
  const todayKo = (() => { const d = dateOf(TODAY); return `${d.m}월 ${d.d}일 ${d.name}요일`; })();
  const readCount = () => Object.keys(state.read).length;
  const quizDone = (aid) => ['content', 'word'].filter((t) => state.quiz.some((q) => q.aid === aid && q.type === t)).length;
  const isScrapped = (id) => state.scraps.includes(id);

  /* ── 이번 주(지금 펼친 호)의 읽음 진행과 주말 놀이터 ──────────
     · 칭찬 도장은 이번 주 호 기사 7편 중 몇 편을 읽었는지로 센다.
     · 주말 놀이터는 (토·일요일) 그리고 (이번 주 7편을 모두 읽음) 일 때만 열린다. */
  const isRead = (id) => !!state.read[id];
  const weekIssue = () => todayIssue();
  const weekArticles = () => (weekIssue() ? weekIssue().articles : []);
  const weekReadN = () => weekArticles().filter((a) => isRead(a.id)).length;
  const weekTotal = () => weekArticles().length;
  const isWeekendDay = () => { const d = new Date().getDay(); return d === 0 || d === 6; };
  const weekendOpen = () => {
    if (WEEKEND_PARAM) return true;
    return isWeekendDay() && weekTotal() > 0 && weekReadN() >= weekTotal();
  };
  const weekendNote = () => {
    if (weekendOpen()) return '지금 놀 수 있어요!';
    if (LOCK_PARAM) return '미리 보기예요 — 원래는 7편을 다 읽고 주말에 열려요';
    const left = weekTotal() - weekReadN();
    if (left > 0) return isWeekendDay() ? `도장 ${left}개 더 찍으면 열려요` : `도장 ${left}개 더 찍고 토요일에 열려요`;
    return '토요일에 열려요';
  };

  /* ── 학년도 단계 (생년월일 → Lv 1.0~6.0) ─────────────────
     한국 학년도(3월 1일 시작) 기준 나이로 해마다 0.96씩, 매달 0.08씩 올라간다.
     3월이 되어도 0.08만 이어져서 글자가 갑자기 작아지지 않는다. */
  const LV_MAX = 6;
  const isoDate = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  const parseISO = (s) => {
    const [y, m, d] = String(s).split('-').map(Number);
    return new Date(y, (m || 1) - 1, d || 1);
  };
  const DEFAULT_BIRTH = (() => { const d = new Date(); d.setFullYear(d.getFullYear() - 5); return isoDate(d); })();
  const ageOn = (birth, when) => {
    let a = when.getFullYear() - birth.getFullYear();
    if (when.getMonth() < birth.getMonth() || (when.getMonth() === birth.getMonth() && when.getDate() < birth.getDate())) a -= 1;
    return a;
  };
  const schoolYearOf = (d) => (d.getMonth() + 1 >= 3 ? d.getFullYear() : d.getFullYear() - 1);
  const monthInYear = (d) => { const m = d.getMonth() + 1; return m >= 3 ? m - 3 : m + 9; };   // 0~11

  function levelInfo() {
    const now = new Date();
    const birth = parseISO(state.birth || DEFAULT_BIRTH);
    const sy = schoolYearOf(now);
    const start = new Date(sy, 2, 1);                 // 3월 1일
    const ageStart = ageOn(birth, start);
    const m = monthInYear(now);
    const raw = 1 + (ageStart - 4) * 0.96 + m * 0.08;
    const lv = Math.max(1, Math.min(LV_MAX, Math.round(raw * 100) / 100));
    return {
      lv, m, sy,
      koAge: now.getFullYear() - birth.getFullYear() + 1,
      ageNow: ageOn(birth, now),
      term: m < 6 ? '1학기' : '2학기',
      size: 20.5 - ((lv - 1) / (LV_MAX - 1)) * 2.5,   // 20.5px → 18.0px
      lh: 2.02 - ((lv - 1) / (LV_MAX - 1)) * 0.17,    // 2.02 → 1.85
      custom: !!state.birth
    };
  }

  /* ── 사진 (Wikimedia Commons) + 실패 시 인라인 그림 ───────── */
  function photoFig(a, kind) {
    const lead = kind === 'lead';
    if (!a.photo) {
      return lead
        ? `<figure class="lead-art">${illo(a.illo, 'lead')}<figcaption>${esc(a.illoCap || '그림 · 오늘의 신문')}</figcaption></figure>`
        : `<figure class="body-fig">${illo(a.illo, 'fig')}<figcaption>그림: 오늘의 신문</figcaption></figure>`;
    }
    const cls = lead ? 'lead-art' : 'body-fig';
    const img = lead
      ? `<img class="lead-photo" src="${esc(a.photo.src)}" alt="${esc(a.photo.alt || a.title)}" width="${a.photo.w || 960}" height="${a.photo.h || 640}" decoding="async" fetchpriority="high">`
      : `<img src="${esc(a.photo.src)}" alt="${esc(a.photo.alt || a.title)}" width="${a.photo.w || 960}" height="${a.photo.h || 640}" loading="lazy" decoding="async">`;
    return `<figure class="${cls}" data-illo="${a.illo}">${img}<figcaption${lead ? ' class="photo-credit"' : ''}>${esc(a.photo.cap)}</figcaption></figure>`;
  }

  function bindPhotoFallback(root) {
    $$('img', root).forEach((img) => {
      const fail = () => {
        const fig = img.closest('figure');
        if (!fig || !fig.dataset.illo) return;
        const lead = fig.classList.contains('lead-art');
        fig.className = lead ? 'lead-art' : 'body-fig';
        fig.innerHTML = illo(fig.dataset.illo, lead ? 'lead' : 'fig') +
          `<figcaption>${lead ? '그림 · 오늘의 신문' : '그림: 오늘의 신문'}</figcaption>`;
      };
      if (img.complete && img.naturalWidth === 0) fail();
      else img.addEventListener('error', fail, { once: true });
    });
  }

  /* ── 독서 캘린더 연계 (최근 14일 한글책) ─────────────────── */
  const READING_KEY = 'readingCalendar.v1';
  const RECENT_DAYS = 14;
  let relMap = {};
  let readingInfo = { ready: false, src: '', recent: [], matched: 0, total: 0 };
  const onlyText = (s) => String(s || '').toLowerCase().replace(/[^0-9a-z가-힣]/g, '');

  function matchBook(a, books) {
    const keys = (a.keys || []).map(onlyText).filter((k) => k.length >= 2);
    if (!keys.length) return [];
    const hits = [];
    books.forEach((b) => {
      const t = onlyText(b.title);
      if (t.length < 2) return;
      const hit = keys.some((k) => t.includes(k)) || keys.some((k) => k.length > t.length && k.includes(t));
      if (hit && !hits.includes(b.title)) hits.push(b.title);
    });
    return hits.slice(0, 2);
  }

  async function loadReading(silent) {
    let books = null, src = '';
    try {
      const raw = localStorage.getItem(READING_KEY);
      if (raw) {
        const db = JSON.parse(raw);
        if (db && Array.isArray(db.books)) { books = db.books; src = 'local'; }
      }
    } catch {}
    if (!books && cloudReady()) {
      const r = await cbFetch('/backup?app=reading');
      if (r.status === 200 && r.data && r.data.payload && Array.isArray(r.data.payload.books)) {
        books = r.data.payload.books; src = 'cloud';
      }
    }
    if (!books) {
      readingInfo = { ready: true, src: '', recent: [], matched: 0, total: 0 };
      renderReadingState();
      if (!silent) toast('📚 독서 캘린더 기록을 찾지 못했어요');
      return;
    }

    const today = isoDate(new Date());
    const from = addDays(today, -(RECENT_DAYS - 1));
    const recent = books.filter((b) => b && b.lang === 'ko' && typeof b.title === 'string' && b.date >= from && b.date <= today);
    relMap = {};
    ALL_ARTICLES.forEach((a) => {
      const hit = matchBook(a, recent);
      if (hit.length) relMap[a.id] = hit;
    });
    readingInfo = { ready: true, src, recent, matched: Object.keys(relMap).length, total: recent.length };
    renderReadingState();
    renderLead(); renderGrid();
    if (!silent) toast(`📚 최근 ${RECENT_DAYS}일 한글책 ${recent.length}권, 기사와 이어지는 책 ${Object.values(relMap).flat().length}권`);
  }

  function relBadge(id, compact) {
    const hit = relMap[id];
    if (!hit || !hit.length) return '';
    const full = `📚 최근 읽은 「${hit[0]}」과 이어지는 기사`;
    return compact
      ? `<div class="rel-badge" title="${esc(full)}">📚 <b>「${esc(hit[0])}」</b>과 이어지는 기사</div>`
      : `<div class="rel-badge">${esc(full)}</div>`;
  }

  function renderReadingState() {
    const st = $('#rdState'), list = $('#rdList');
    if (!st) return;
    if (!readingInfo.ready) { st.textContent = '독서 캘린더 기록을 찾는 중이에요…'; return; }
    if (!readingInfo.total) {
      st.innerHTML = readingInfo.src
        ? `독서 캘린더에서 최근 ${RECENT_DAYS}일 동안 읽은 <b>한글책이 없어요</b>.`
        : '이 기기에서 독서 캘린더 기록을 찾지 못했어요. 백업 코드를 넣으면 클라우드에서 읽어 와요.';
      if (list) list.innerHTML = '';
      return;
    }
    const matched = Object.values(relMap).flat();
    st.innerHTML = `독서 캘린더에서 최근 ${RECENT_DAYS}일 한글책 <b>${readingInfo.total}권</b>을 읽었어요 · 오늘 기사와 이어지는 책 <b>${matched.length}권</b>`;
    if (list) list.innerHTML = matched.slice(0, 6).map((t) => `<span class="rd-chip">「${esc(t)}」</span>`).join('');
  }

  /* ── 클라우드 백업 (newspaper 앱 키) ─────────────────────── */
  const CLOUD_KEY = 'oneul-sinmun.cloudBackup.v1';
  const CLOUD_APP = 'newspaper';
  const CLOUD_URL = 'https://cloud-backup.psy6742.workers.dev';
  let cloudTimer = 0, cloudBusy = false, cloudDirty = false;

  function cloudCfg() { try { return JSON.parse(localStorage.getItem(CLOUD_KEY) || 'null') || {}; } catch { return {}; } }
  function cloudWrite(patch) {
    const next = Object.assign(cloudCfg(), patch || {});
    try { localStorage.setItem(CLOUD_KEY, JSON.stringify(next)); } catch {}
    return next;
  }
  const cloudCode = () => String(cloudCfg().code || '');
  const cloudReady = () => cloudCode().length >= 4;

  async function cbFetch(path, init) {
    const opt = Object.assign({ cache: 'no-store' }, init || {});
    opt.headers = Object.assign({ 'X-Backup-Code': cloudCode() }, (init && init.headers) || {});
    const res = await fetch(CLOUD_URL + path, opt);
    let data = null;
    try { data = await res.json(); } catch {}
    return { status: res.status, data };
  }

  function cbMsg(status, data) {
    const err = (data && data.error) || '';
    if (status === 401) return '백업 코드가 달라요 (Worker의 코드와 같은지 확인해 주세요)';
    if (err === 'bad_app') return `Worker에 ‘${CLOUD_APP}’ 칸이 아직 없어요 — worker/cloud-backup-worker-v3.js를 Cloudflare에 올리면 켜져요`;
    if (err === 'empty') return '아직 클라우드에 백업한 적이 없어요';
    if (err) return err;
    return `HTTP ${status}`;
  }

  function cbShow(msg, cls) {
    const box = $('#cbState');
    if (!box) return;
    box.textContent = msg;
    box.className = 'cb-state' + (cls ? ' ' + cls : '');
  }

  function cbSummary() {
    return `기사 ${readCount()}편 읽음 · 스크랩 ${state.scraps.length}편 · 퀴즈 ${state.quiz.length}문제`;
  }

  function exportPayload() {
    return { app: 'newspaper', version: 1, exportedAt: new Date().toISOString(), state };
  }

  function cbFmt(iso) {
    if (!iso) return '—';
    const d = new Date(iso);
    if (isNaN(d.getTime())) return '—';
    return `${d.getMonth() + 1}월 ${d.getDate()}일 ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
  }

  async function cbPush(manual) {
    if (!cloudReady() || cloudBusy) {
      if (manual) cbShow('백업 코드를 먼저 넣어 주세요', 'bad');
      return;
    }
    cloudBusy = true;
    if (manual) cbShow('백업하는 중…', '');
    try {
      const r = await cbFetch('/backup?app=' + CLOUD_APP, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ savedAt: new Date().toISOString(), summary: cbSummary(), payload: exportPayload() })
      });
      if (r.status === 200 && r.data && r.data.ok) {
        cloudDirty = false;
        cloudWrite({ at: r.data.savedAt || new Date().toISOString(), summary: cbSummary() });
        cbShow('☁️ 마지막 백업 ' + cbFmt(cloudCfg().at), 'ok');
        if (manual) toast('☁️ 클라우드에 백업했어요');
      } else {
        if (r.data && r.data.error === 'bad_app') cloudWrite({ badApp: true });
        const m = '백업하지 못했어요 · ' + cbMsg(r.status, r.data);
        cbShow(m, 'bad');
        if (manual) toast(m);
      }
    } catch {
      cbShow('백업하지 못했어요 · 연결을 확인해 주세요', 'bad');
      if (manual) toast('백업하지 못했어요 · 연결을 확인해 주세요');
    } finally { cloudBusy = false; }
  }

  function scheduleCloud() {
    if (!cloudReady() || cloudCfg().badApp) return;
    cloudDirty = true;
    clearTimeout(cloudTimer);
    cloudTimer = setTimeout(() => { cloudTimer = 0; cbPush(false); }, 5000);
  }

  async function cbCheck() {
    if (!cloudReady()) { cbShow('백업 코드를 먼저 넣어 주세요', 'bad'); return; }
    cbShow('연결 확인 중…', '');
    try {
      const h = await fetch(CLOUD_URL + '/health', { cache: 'no-store' }).then((r) => r.json()).catch(() => null);
      if (!h || !h.ok) throw new Error('health');
      const g = await cbFetch('/backup?app=' + CLOUD_APP + '&meta=1');
      if (g.status === 200) { cloudWrite({ badApp: false }); cbShow('연결됨 · 클라우드 마지막 백업 ' + cbFmt(g.data.savedAt), 'ok'); return; }
      if (g.status === 404 || (g.data && g.data.error === 'empty')) { cloudWrite({ badApp: false }); cbShow('연결됨 · 아직 클라우드에 백업이 없어요', 'ok'); return; }
      cbShow('연결은 됐어요 · ' + cbMsg(g.status, g.data), 'bad');
    } catch {
      cbShow('Worker에 연결할 수 없어요 · 인터넷을 확인해 주세요', 'bad');
    }
  }

  async function cbPull() {
    if (!cloudReady()) { cbShow('백업 코드를 먼저 넣어 주세요', 'bad'); return; }
    cbShow('불러오는 중…', '');
    try {
      const r = await cbFetch('/backup?app=' + CLOUD_APP);
      if (r.status === 404 || (r.data && r.data.error === 'empty')) { cbShow('클라우드에 백업이 아직 없어요', 'bad'); return; }
      if (r.status !== 200 || !r.data || !r.data.payload || !r.data.payload.state) {
        cbShow('불러오지 못했어요 · ' + cbMsg(r.status, r.data), 'bad'); return;
      }
      const incoming = r.data.payload.state;
      state = Object.assign(blank(), incoming, { settings: Object.assign(blank().settings, incoming.settings || {}) });
      try { localStorage.setItem(STORE, JSON.stringify(state)); } catch {}
      applySettings();
      if (!visibleIssues().includes(view)) view = latestIssue();
      renderTop(); renderLead(); renderGrid(); renderFilters(); renderWeekBar();
      cbShow('☁️ ' + cbFmt(r.data.savedAt) + ' 백업을 불러왔어요', 'ok');
      toast('☁️ 클라우드 기록을 불러왔어요');
      loadReading(true);
    } catch {
      cbShow('불러오지 못했어요 · 연결을 확인해 주세요', 'bad');
    }
  }


  /* ── 토스트 ───────────────────────────────────────── */
  let toastT;
  const toast = (msg) => {
    const t = $('#toast');
    t.innerHTML = msg;
    t.classList.add('show');
    clearTimeout(toastT);
    toastT = setTimeout(() => t.classList.remove('show'), 2100);
  };

  /* 주말 놀이터 안쪽에서 쓰는 토스트 */
  let wToastT;
  function wToast(msg) {
    const t = $('#wToast');
    if (!t) return;
    t.innerHTML = msg;
    t.classList.add('on');
    clearTimeout(wToastT);
    wToastT = setTimeout(() => t.classList.remove('on'), 1900);
  }

  /* ── 소리 ─────────────────────────────────────────── */
  let actx;
  const ding = (ok) => {
    if (!state.settings.sound) return;
    try {
      actx = actx || new (window.AudioContext || window.webkitAudioContext)();
      const o = actx.createOscillator(), g = actx.createGain();
      o.type = 'sine';
      o.frequency.value = ok ? 880 : 320;
      g.gain.value = 0.05;
      o.connect(g); g.connect(actx.destination);
      o.start();
      g.gain.exponentialRampToValueAtTime(0.0001, actx.currentTime + 0.22);
      o.stop(actx.currentTime + 0.24);
    } catch {}
  };

  /* ══ 1면 ═══════════════════════════════════════════ */
  let activeField = 'all';

  function renderTop() {
    $('#topPaper').textContent = view.paper;
    $('#topDate').textContent = view.date;
    $('#topIssue').textContent = view.issue;
    $('#wIcon').textContent = view.weather.icon;
    $('#wText').textContent = view.weather.text;
    $('#wDust').textContent = view.weather.dust;
    $('#wDust').style.color = '';
    $('#wGreet').textContent = view.greeting;
    $('#wCount').textContent = view.counts;
    if (isLatest()) applyLiveWeather();
    document.title = isLatest()
      ? `오늘의 신문 — ${view.date}`
      : `오늘의 신문 — ${view.issue} (${view.date})`;
  }

  function renderFilters() {
    const wrap = $('#filters');
    wrap.innerHTML = '';
    const mkPill = (key, label, emoji) => {
      const b = el('button', 'pill' + (activeField === key ? ' on' : ''));
      b.type = 'button';
      b.dataset.field = key;
      b.innerHTML = `${emoji ? `<span class="em">${emoji}</span>` : ''}${esc(label)}`;
      b.addEventListener('click', () => {
        activeField = key;
        renderFilters(); renderLead(); renderGrid();
      });
      return b;
    };
    wrap.appendChild(mkPill('all', '전체', ''));
    Object.values(FIELDS).forEach((f) => wrap.appendChild(mkPill(f.key, f.label, f.emoji)));
    wrap.appendChild(el('span', 'spacer'));

    const issues = el('button', 'tool');
    issues.type = 'button';
    issues.id = 'btnIssues';
    issues.innerHTML = `<span class="em">🗞</span> ${isLatest() ? '이전 호 보기' : '호 선택'}`;
    issues.addEventListener('click', openIssues);

    const scrap = el('button', 'tool');
    scrap.type = 'button';
    scrap.id = 'btnScrapTool';
    scrap.innerHTML = `<span class="em">📌</span> 스크랩 <span class="badge ${state.scraps.length ? '' : 'zero'}">${state.scraps.length}</span>`;
    scrap.addEventListener('click', openScrap);

    const stats = el('button', 'tool');
    stats.type = 'button';
    stats.id = 'btnStats';
    stats.innerHTML = `<span class="em">📊</span> 통계`;
    stats.addEventListener('click', () => openStats(false));

    const gear = el('button', 'tool icon');
    gear.type = 'button';
    gear.id = 'btnSettings';
    gear.setAttribute('aria-label', '읽기 설정');
    gear.innerHTML = '⚙️';
    gear.addEventListener('click', (e) => { e.stopPropagation(); openSettings(); });

    wrap.append(issues, scrap, stats, gear);
  }

  /* ══ 이전 호 보기 ═══════════════════════════════════ */
  function openIssues() {
    renderIssues();
    $('#issuesView').hidden = false;
  }
  function closeIssues() { $('#issuesView').hidden = true; }

  function renderIssues() {
    const list = $('#issuesList');
    list.innerHTML = '';
    const issues = visibleIssues();
    issues.forEach((it, i) => {
      const b = el('button', 'issue-row' + (it === view ? ' on' : ''));
      b.type = 'button';
      b.innerHTML = `
        <span class="ir-em">🗞</span>
        <span class="ir-tx">
          <span class="ir-date">${esc(it.date)}</span>
          <span class="ir-sub">${esc(it.issue)} · 기사 ${it.articles.length}편 · 단신 ${it.briefs.length}건</span>
        </span>
        <span class="ir-badge${it === weekIssue() ? ' today' : ''}">${it === view ? '보고 있는 호' : (it === weekIssue() ? '이번 주 호' : '지난 호')}</span>
        <span class="ir-go">${it === view ? '✓' : '펼쳐 보기 →'}</span>`;
      b.addEventListener('click', () => { switchIssue(i); closeIssues(); });
      list.appendChild(b);
    });
  }

  function switchIssue(idx) {
    const next = visibleIssues()[idx];
    if (!next) return;
    if (next === view) return;
    view = next;
    activeField = 'all';
    renderTop(); renderFilters(); renderLead(); renderGrid(); renderBriefs(); renderPhotoCredit(); renderWeekBar();
    window.scrollTo(0, 0);
    toast(idx === 0 ? '🗞 이번 주 호로 돌아왔어요' : `🗞 ${esc(view.issue)} · ${esc(view.date)}를 펼쳤어요`);
  }

  function bindIssues() {
    $('#issuesBack').addEventListener('click', closeIssues);
    $('#btnCloseIssues').addEventListener('click', closeIssues);
  }

  const ICON_PRINT = `<svg viewBox="0 0 20 20" width="13" height="13" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round"><path d="M6 3.2h8v3.6H6z"/><path d="M3.6 7h12.8v6.4h-2.9V9.6H6.5v3.8H3.6z"/><path d="M6.5 13.4h7V17h-7z"/></svg>`;
  const ICON_BOOK = (on) => `<svg viewBox="0 0 20 20" width="13" height="13" fill="${on ? 'currentColor' : 'none'}" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round"><path d="M6 3h8v14l-4-2.8L6 17z"/></svg>`;

  /* 아직 안 읽은 기사 중 첫 번째 기사 (이번 주 호에서만) — 다 읽었으면 1면 기사 */
  function displayedLead() {
    if (!isLatest()) return leadOf(view);
    const first = view.articles.find((a) => !isRead(a.id));
    return first || leadOf(view);
  }

  function missionHTML() {
    if (isLatest() && view !== weekIssue()) {
      return `
      <div class="mission preview">
        <span class="tag">🗓️ 다음 주 호 미리보기</span>
        <span class="txt">${esc(view.issue)} · ${esc(view.date)}</span>
        <span class="right">미리 살펴보고 고칠 곳을 알려주세요 — 월요일부터 아이가 봐요
          <button class="mission-btn" id="backToday" type="button">이번 주 호로 →</button></span>
      </div>`;
    }
    if (!isLatest()) {
      return `
      <div class="mission archive">
        <span class="tag">🗞 지난 호</span>
        <span class="txt">${esc(view.issue)} · ${esc(view.date)}</span>
        <span class="right">그 호의 1면과 기사 7편을 그대로 펼쳐 봐요
          <button class="mission-btn" id="backToday" type="button">이번 주 호로 돌아가기 →</button></span>
      </div>`;
    }
    const total = weekTotal();
    const n = weekReadN();
    if (n >= total) {
      const open = weekendOpen();
      return `
      <div class="mission done">
        <span class="tag">✓ 이번 주 다 읽었어요</span>
        <span class="txt">${total}편 모두 읽음</span>
        <span class="right">${open ? '🎉 주말 놀이터가 열렸어요 — 위의 버튼을 눌러 보세요' : '토요일에 주말 놀이터가 열려요'}</span>
      </div>`;
    }
    return `
      <div class="mission">
        <span class="tag">🎯 아직 안 읽은 기사</span>
        <span class="txt">이번 주 ${total}편 중 ${n}편 읽었어요</span>
        <span class="right">읽고 퀴즈 2문제까지 풀면 칭찬 도장이 하나 더! · ${total - n}편 남았어요</span>
      </div>`;
  }

  const STAMP_HTML = '<span class="stamp" aria-hidden="true"><span class="s1">참 잘</span><span class="s2">했어요</span><i>✓</i></span>';

  function renderLead() {
    const a = displayedLead();
    const lead = $('#lead');
    lead.hidden = false;
    lead.style.display = 'flex';
    const f = FIELDS[a.field];
    const rel = relMap[a.id] ? relMap[a.id][0] : '';
    lead.innerHTML = `
      ${missionHTML()}
      <div class="lead-body">
        <div class="lead-text">
          <div class="kicker" style="color:${f.color}">
            <span class="dot"></span>${f.label}
            <span class="tag">${a.tags[0]}</span>
            <span class="src">${esc(a.source)}</span>
          </div>
          <h2 class="lead-title" id="leadTitle">${esc(a.title)}</h2>
          <p class="dek">${esc(a.dek)}</p>
          <div class="chips">
            <span class="chip"><span class="lab">낱말</span>${a.words.join(' · ')}</span>
            <span class="chip"><span class="lab">퀴즈</span>기사 내용 + 낱말</span>
            ${rel ? `<span class="chip rel" title="📚 최근 읽은 「${esc(rel)}」과 이어지는 기사"><span class="lab">📚</span>최근 읽은 「${esc(rel)}」과 이어지는 기사</span>` : ''}
          </div>
          <div class="lead-foot">
            <span class="meta">${esc(a.source)}<span class="sep">·</span>${a.date}<span class="sep">·</span>${a.chars}</span>
            <button class="btn-line ${isScrapped(a.id) ? 'on' : ''}" id="leadScrap" type="button"><span class="em">📌</span> ${isScrapped(a.id) ? '스크랩됨' : '스크랩'}</button>
            <button class="btn btn-primary" id="leadQuizBtn" type="button">기사 읽고 퀴즈 풀기 <span>→</span></button>
          </div>
        </div>
        ${photoFig(a, 'lead')}
        ${isRead(a.id) ? STAMP_HTML : ''}
      </div>`;

    bindPhotoFallback(lead);
    $('#leadTitle').addEventListener('click', () => openArticle(a.id));
    $('#leadQuizBtn').addEventListener('click', () => openArticle(a.id));
    $('#leadScrap').addEventListener('click', () => { toggleScrap(a.id); renderLead(); });
    const back = $('#backToday');
    if (back) back.addEventListener('click', () => switchIssue(0));
  }

  function cardHTML(a, it, no) {
    const f = FIELDS[a.field];
    const qd = quizDone(a.id);
    const read = isRead(a.id);
    const fromOther = it && it !== view;
    return `
      <article class="card${read ? ' read' : ''}" role="button" tabindex="0" data-id="${a.id}">
        <div class="kicker" style="color:${f.color}">
          ${fromOther ? '' : `<span class="cno">${no}${read ? '<i>★</i>' : ''}</span>`}
          <span class="dot"></span>${f.label}
          <span class="src">${esc(a.source)}</span>
        </div>
        <h3 class="card-title">${esc(a.title)}</h3>
        <p class="card-sum">${esc(a.dek)}</p>
        <div class="card-foot">
          ${fromOther ? `<span class="mini iss">${esc(String(it.issue).replace(/^제\s*/, ''))}</span>` : ''}
          ${relMap[a.id]
            ? `<span class="mini rel" title="📚 최근 읽은 「${esc(relMap[a.id][0])}」과 이어지는 기사">📚 「${esc(relMap[a.id][0])}」</span>`
            : `<span class="mini">낱말 ${a.words[0]}</span>`}
          ${qd === 2 ? '<span class="mini" style="border-color:#BFD3BE;background:#EDF3EA;color:#3C6B4E">✓ 퀴즈 완료</span>' : ''}
          <button class="card-scrap ${isScrapped(a.id) ? 'on' : ''}" type="button" aria-label="스크랩">📌</button>
        </div>
        ${read ? STAMP_HTML : ''}
      </article>`;
  }

  function renderGrid() {
    const grid = $('#grid');
    const note = $('#fieldNote');
    const shown = displayedLead();
    const acc = activeField !== 'all';
    grid.classList.toggle('acc', acc);

    let list;   // [{ a, it, no }]
    if (!acc) {
      list = view.articles
        .map((a, i) => ({ a, it: view, no: i + 1 }))
        .filter((x) => x.a.id !== shown.id);
    } else {
      list = [];
      visibleIssues().forEach((it) => {
        it.articles.forEach((a, i) => {
          if (a.field === activeField && a.id !== shown.id) list.push({ a, it, no: i + 1 });
        });
      });
    }

    if (note) {
      if (acc) {
        const f = FIELDS[activeField];
        const other = list.filter((x) => x.it !== view).length;
        note.hidden = false;
        note.innerHTML = `<span class="em">${f.emoji}</span> <b>${f.label}</b> 기사 ${list.length}편` +
          (other ? ` <span class="dim">— 이번 주 ${list.length - other}편 + 지난 호 ${other}편</span>` : ' <span class="dim">— 이번 주 기사만 있어요</span>');
      } else {
        note.hidden = true;
      }
    }

    grid.innerHTML = list.length
      ? list.map((x) => cardHTML(x.a, x.it, x.no)).join('')
      : `<div class="empty-note">${acc ? '이 분야 기사는 아직 없어요.' : '이 분야의 기사는 다음 주 신문에 실려요.'}</div>`;

    $$('.card', grid).forEach((c) => {
      const id = c.dataset.id;
      const open = () => openArticle(id);
      c.addEventListener('click', open);
      c.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); open(); } });
      c.querySelector('.card-scrap').addEventListener('click', (e) => {
        e.stopPropagation();
        toggleScrap(id);
        renderGrid();
      });
    });
  }

  function renderBriefs() {
    const b = $('#briefs');
    b.innerHTML = `<span class="lab">📎 짧은 소식</span>` +
      view.briefs.map((x) => `<span class="brief"><span>${x.emoji}</span>${esc(x.text)}</span>`).join('');
  }

  /* ── 이번 주 칭찬 도장판 + 주말 놀이터 버튼 ─────────────── */
  function renderWeekBar() {
    const n = weekReadN();
    const total = weekTotal();
    $('#wkN').textContent = n;
    $('#wkT').textContent = `/ ${total}개`;
    $('#wkSlots').innerHTML = weekArticles().map((a, i) => {
      const on = isRead(a.id);
      return `<span class="wk-slot${on ? ' on' : ''}" title="${i + 1}번 기사${on ? ' · 읽었어요' : ''}">${on ? '✓' : i + 1}</span>`;
    }).join('');
    const open = weekendOpen();
    const btn = $('#btnWeekend');
    btn.classList.toggle('open', open);
    btn.innerHTML = `<span class="em">🎉</span> 주말 놀이터 <span class="lk">${open ? '열림' : '🔒'}</span>`;
    $('#wkNote').textContent = weekendNote();
  }

  /* ── 스크랩 ───────────────────────────────────────── */
  function toggleScrap(id) {
    if (isScrapped(id)) {
      state.scraps = state.scraps.filter((x) => x !== id);
      toast('📌 스크랩에서 뺐어요');
    } else {
      state.scraps.push(id);
      toast('📌 스크랩에 담았어요');
    }
    save();
    const artBtn = $('#btnScrapArt');
    if (artBtn && !$('#articleView').hidden && artBtn.dataset.id === id) {
      artBtn.classList.toggle('on', isScrapped(id));
      artBtn.innerHTML = `${ICON_BOOK(isScrapped(id))} ${isScrapped(id) ? '스크랩됨' : '스크랩'}`;
    }
    renderFilters();
  }

  /* ══ 스크랩 모아 보기 ═══════════════════════════════ */
  function openScrap() {
    renderScrapView();
    $('#scrapView').hidden = false;
  }
  function closeScrap() { $('#scrapView').hidden = true; }

  function renderScrapView() {
    const list = $('#scrapViewList');
    if (!list) return;
    $('#scrapViewCount').textContent = `${state.scraps.length}편`;
    if (!state.scraps.length) {
      list.innerHTML = `<div class="scrap-empty-big"><span class="em">📌</span>아직 스크랩한 기사가 없어요.<br>기사 카드나 기사 화면의 <b>📌 스크랩</b>을 누르면 여기에 모여요.</div>`;
      return;
    }
    list.innerHTML = state.scraps.map((id) => {
      const a = byId(id);
      if (!a) return '';
      const f = FIELDS[a.field];
      const it = issueOf(a);
      return `<article class="scrap-card" role="button" tabindex="0" data-id="${a.id}">
        <div class="kicker" style="color:${f.color}">
          <span class="dot"></span>${f.label}
          <span class="src">${esc(a.source)} · ${a.date}</span>
        </div>
        <h3 class="scrap-title">${esc(a.title)}</h3>
        <p class="scrap-dek">${esc(a.dek)}</p>
        <div class="scrap-foot">
          <span class="mini">${esc(it.issue)}</span>
          <button class="scrap-remove" type="button" data-rm="${a.id}" aria-label="스크랩에서 빼기">🗑 빼기</button>
        </div>
      </article>`;
    }).join('');
    $$('.scrap-card', list).forEach((c) => {
      const open = () => { const id = c.dataset.id; closeScrap(); openArticle(id); };
      c.addEventListener('click', open);
      c.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); open(); } });
    });
    $$('.scrap-remove', list).forEach((b) => b.addEventListener('click', (e) => {
      e.stopPropagation();
      toggleScrap(b.dataset.rm);
      renderScrapView();
      renderGrid();
      if (currentId === b.dataset.rm) fillArticle(byId(currentId));
    }));
  }

  /* ══ 기사 읽기 ═════════════════════════════════════ */
  let currentId = null;

  function openArticle(id) {
    const a = byId(id);
    if (!a) return;
    currentId = id;
    if (!state.read[id]) {
      state.read[id] = { date: TODAY, field: a.field };
      save();
      renderLead(); renderGrid(); renderFilters(); renderWeekBar();
    }
    $('#articleView').hidden = false;
    document.body.style.overflow = 'hidden';
    fillArticle(a);
    $('#readMain').scrollTop = 0;
    $('#readSide').scrollTop = 0;
    $('#readProgress').style.width = '0%';
  }

  function fillArticle(a) {
    const f = FIELDS[a.field];
    $('#crEm').textContent = a.lead ? '🎯' : '📰';
    $('#crMission').textContent = issueOf(a) === latestIssue()
      ? (a.lead ? '이번 주 미션 기사' : '이번 주 기사')
      : issueOf(a).issue;
    $('#crField').innerHTML = `<span style="color:${f.color}">●</span> ${f.label}`;

    $('#rKicker').innerHTML = `
      <span class="dot" style="background:${f.color}"></span>
      <span style="color:${f.color}">${f.label}</span>
      <span class="tag">${a.tags[0]}</span>`;
    $('#rTitle').textContent = a.title;
    $('#rDek').textContent = a.dek;
    const done = quizDone(a.id) === 2;
    const doneLabel = '✓ 퀴즈 완료';
    $('#rMeta').innerHTML = `${esc(a.source)}<span class="sep">·</span>${a.date}<span class="sep">·</span>${a.chars}
      ${a.url ? `<a class="meta-src" href="${esc(a.url)}" target="_blank" rel="noopener">원문 보기 ↗</a>` : ''}
      <span class="done-flag ${done ? 'on' : ''}" id="readDoneFlag">${doneLabel}</span>`;

    $('#rBody').innerHTML = a.body.map((p, i) =>
      (i === 1 ? photoFig(a, 'body') : '') +
      `<p>${esc(p)}</p>`).join('');
    bindPhotoFallback($('#rBody'));
    $('#rBody').classList.toggle('age6', a.age === 6);

    $('#rWhy').textContent = a.why;

    const wrap = $('#rWords');
    wrap.innerHTML = '';
    a.words.forEach((w) => {
      const b = el('button', 'word-chip', esc(w));
      b.type = 'button';
      b.dataset.word = w;
      b.addEventListener('click', () => {
        const on = b.classList.contains('on');
        $$('.word-chip', wrap).forEach((x) => x.classList.remove('on'));
        const def = $('#rWordDef');
        if (on) {
          def.className = 'word-def hint';
          def.innerHTML = '낱말을 누르면 쉬운 뜻이 여기에 나와요.';
        } else {
          b.classList.add('on');
          def.className = 'word-def';
          def.innerHTML = `<span class="term">${esc(w)}</span>${esc(WORD_DEFS[w] || '뜻풀이를 준비하고 있어요.')}`;
        }
      });
      wrap.appendChild(b);
    });
    $('#rWordDef').className = 'word-def hint';
    $('#rWordDef').innerHTML = '낱말을 누르면 쉬운 뜻이 여기에 나와요.';

    const scrapBtn = $('#btnScrapArt');
    scrapBtn.dataset.id = a.id;
    scrapBtn.className = 'btn-line' + (isScrapped(a.id) ? ' on' : '');
    scrapBtn.innerHTML = `${ICON_BOOK(isScrapped(a.id))} ${isScrapped(a.id) ? '스크랩됨' : '스크랩'}`;

    const src = $('#btnSource');
    src.classList.toggle('off', !a.url);
    src.hidden = !a.url;
    if (a.url) {
      src.href = a.url;
      src.title = `${a.source} 원문 · ${a.url}`;
    } else {
      src.removeAttribute('href');
    }

    renderQuiz(a);
  }

  function renderQuiz(a) {
    const box = $('#rQuiz');
    box.innerHTML = '';
    const types = [
      { key: 'content', label: '기사 내용 퀴즈', em: '①' },
      { key: 'word', label: '그날의 낱말 퀴즈', em: '②' }
    ];
    let answered = 0;

    types.forEach((t) => {
      const q = a.quiz[t.key];
      const rec = state.quiz.find((x) => x.aid === a.id && x.type === t.key);
      if (rec) answered++;

      const block = el('div', 'qblock');
      block.innerHTML = `
        <div class="qtype"><span class="em">${t.em}</span> ${t.label}</div>
        <div class="qtext">${esc(q.q)}</div>
        <div class="qlist"></div>
        <div class="qfeed" hidden></div>`;
      const list = block.querySelector('.qlist');

      q.options.forEach((opt, i) => {
        const b = el('button', 'qopt');
        b.type = 'button';
        b.innerHTML = `<span class="mark">${'ABC'[i]}</span><span>${esc(opt)}</span>`;
        b.addEventListener('click', () => answer(a, t.key, i));
        list.appendChild(b);
      });

      if (rec) {
        lockQuiz(block, q, rec.correct, true);
      }
      box.appendChild(block);
    });

    const left = 2 - answered;
    $('#quizNum').textContent = left > 0 ? `2문제 중 ${answered} 완료` : '2문제 완료';
    renderMissionDone(a);
  }

  function lockQuiz(block, q, correct, restore) {
    const opts = $$('.qopt', block);
    opts.forEach((b, i) => {
      b.disabled = true;
      if (i === q.answer) b.classList.add('right');
      else if (i !== q.answer && restore) b.classList.add('dim');
    });
    const feed = block.querySelector('.qfeed');
    feed.hidden = false;
    feed.className = 'qfeed ' + (correct ? 'ok' : 'no');
    feed.innerHTML = correct
      ? `<b>정답이에요!</b> ${esc(q.explain)}`
      : `<b>아쉬워요.</b> 정답은 ‘${esc(q.options[q.answer])}’. ${esc(q.explain)}`;
  }

  function answer(a, type, idx) {
    if (state.quiz.some((x) => x.aid === a.id && x.type === type)) return;
    const q = a.quiz[type];
    const correct = idx === q.answer;
    state.quiz.push({ aid: a.id, type, correct, at: TODAY });
    if (!state.read[a.id]) {
      state.read[a.id] = { date: TODAY, field: a.field };
    }
    save();
    ding(correct);

    // 다시 그려서 잠금 + 피드백
    renderQuiz(a);
    const block = $$('#rQuiz .qblock')[type === 'content' ? 0 : 1];
    const feed = block && block.querySelector('.qfeed');
    if (feed) {
      feed.hidden = false;
      feed.className = 'qfeed ' + (correct ? 'ok' : 'no');
      feed.innerHTML = correct
        ? `<b>정답이에요!</b> ${esc(q.explain)}`
        : `<b>아쉬워요.</b> 정답은 ‘${esc(q.options[q.answer])}’. ${esc(q.explain)}`;
      $$('.qopt', block).forEach((b, i) => {
        if (i === idx && !correct) b.classList.add('wrong');
        if (i === q.answer) b.classList.add('right');
      });
    }
    renderMissionDone(a);
    renderLead(); renderGrid(); renderFilters(); renderWeekBar();
  }

  function renderMissionDone(a) {
    const box = $('#missionDone');
    const done = quizDone(a.id) === 2;
    box.hidden = !done;
    if (done) {
      const latest = issueOf(a) === latestIssue();
      box.innerHTML = latest
        ? `<span class="em">🎉</span><span><b>퀴즈 2문제를 모두 풀었어요!</b> 기사를 읽고 칭찬 도장을 하나 더 받았어요. <br>이번 주 <b>${weekReadN()} / ${weekTotal()}개</b> — 읽은 기사와 정답이 <b>내 신문 기록</b>에 바로 쌓였어요.</span>`
        : `<span class="em">🎉</span><span><b>퀴즈 2문제를 모두 풀었어요!</b> ${esc(issueOf(a).issue)} 기사를 끝까지 읽었어요. <br>읽은 기사와 정답은 <b>내 신문 기록</b>에 쌓여요.</span>`;
      const flag = $('#readDoneFlag');
      if (flag) flag.classList.add('on');
      $('#quizNum').textContent = '2문제 완료';
    }
  }

  function closeArticle() {
    $('#articleView').hidden = true;
    currentId = null;
    renderLead(); renderGrid(); renderFilters(); renderWeekBar();
  }

  /* 읽기 진행률 */
  function bindProgress() {
    const main = $('#readMain');
    main.addEventListener('scroll', () => {
      const max = main.scrollHeight - main.clientHeight;
      const p = max > 0 ? Math.min(100, (main.scrollTop / max) * 100) : 100;
      $('#readProgress').style.width = p + '%';
    }, { passive: true });
  }

  /* ══ 통계 ══════════════════════════════════════════ */
  function openStats(fromScrap) {
    renderStats();
    $('#statsView').hidden = false;
    if (fromScrap) {
      const p = $('#scrapList').closest('.panel');
      p.style.transition = 'box-shadow .5s';
      p.style.boxShadow = '0 0 0 2px #D9B79F, 0 6px 18px rgba(168,59,36,.12)';
      setTimeout(() => { p.style.boxShadow = ''; }, 1200);
    }
  }
  function closeStats() { $('#statsView').hidden = true; }

  /* 통계 지우고 새로 시작 — 읽은 기사·퀴즈·스크랩만 지우고 생년월일·백업 코드는 둔다 */
  function resetStats() {
    const ok = window.confirm('읽은 기사·퀴즈·스크랩 기록을 지우고 새로 시작할까요? (생년월일과 백업 코드는 유지돼요)');
    if (!ok) return;
    state.read = {};
    state.quiz = [];
    state.scraps = [];
    state.flow = 'week';
    scrapAll = false;
    save();
    if (cloudReady()) cbPush(true);
    renderStats();
    renderLead();
    renderGrid();
    renderFilters();
    renderWeekBar();
    if (currentId) {
      const a = byId(currentId);
      if (a) { fillArticle(a); $('#readSide').scrollTop = 0; }
    }
    toast('🗑️ 통계를 지우고 새로 시작했어요');
  }

  const readDates = () => Object.values(state.read).map((r) => r.date);

  function fieldCounts() {
    const c = {};
    Object.keys(FIELDS).forEach((k) => (c[k] = 0));
    Object.keys(state.read).forEach((id) => {
      const a = byId(id);
      if (a) c[a.field] += 1;
    });
    return c;
  }

  function renderDonut() {
    const counts = fieldCounts();
    const total = Object.values(counts).reduce((s, n) => s + n, 0);
    const svg = $('#donut');
    const R = 66, C = 2 * Math.PI * R;
    let out = `<circle cx="88" cy="88" r="${R}" fill="none" stroke="#F0E8D8" stroke-width="22"/>`;
    let off = 0;
    Object.values(FIELDS).forEach((f) => {
      const n = counts[f.key];
      if (!n) return;
      const len = (n / total) * C;
      out += `<circle cx="88" cy="88" r="${R}" fill="none" stroke="${f.color}" stroke-width="22"
        stroke-dasharray="${Math.max(len - 2.5, 1.6)} ${C}" stroke-dashoffset="${-off}"
        transform="rotate(-90 88 88)" stroke-linecap="butt"/>`;
      off += len;
    });
    if (!total) {
      out += `<circle cx="88" cy="88" r="${R}" fill="none" stroke="#E7DDC9" stroke-width="22" stroke-dasharray="1 7" opacity=".7"/>`;
    }
    svg.innerHTML = out;

    $('#donutN').innerHTML = `${total}<small>편</small>`;
    const fieldsRead = Object.values(counts).filter((n) => n > 0).length;
    $('#donutTotal').textContent = total ? `${fieldsRead}개 분야` : '0개 분야';

    $('#legend').innerHTML = Object.values(FIELDS).map((f) => `
      <div class="leg ${counts[f.key] ? '' : 'zero'}">
        <span class="sw" style="background:${f.color}"></span>
        <span class="nm">${f.label}</span>
        <span class="ct">${counts[f.key]}편</span>
      </div>`).join('');

    const note = $('#balanceNote');
    if (!total) {
      note.innerHTML = `<b>편식 체크</b>아직 읽은 기사가 없어요. 기사 하나를 읽고 퀴즈 2문제를 풀면 여기에 쌓여요.`;
    } else if (fieldsRead < 3) {
      const missing = Object.values(FIELDS).filter((f) => !counts[f.key]).map((f) => f.label);
      note.innerHTML = `<b>편식 체크</b>${fieldsRead}개 분야만 읽었어요. ${missing.slice(0, 2).join(' · ')} 기사도 골고루 읽으면 세상을 더 넓게 볼 수 있어요.`;
    } else {
      note.innerHTML = `<b>편식 체크</b>${fieldsRead}개 분야를 골고루 읽었어요. 오늘도 좋은 균형이에요!`;
    }

    const next = Object.values(FIELDS).find((f) => !counts[f.key]);
    $('#nextField').innerHTML = next
      ? `다음엔 <b>${next.emoji} ${next.label}</b> 기사를 펼쳐 볼까요?`
      : '다섯 분야를 모두 읽었어요. 다음 주 신문에서 또 만나요!';
  }

  function flowData() {
    if (state.flow === 'month') {
      // 이번 달 주별 (1~7일, 8~14일 … 로 나눈다)
      const [yy, mm] = MONTH.split('-').map(Number);
      const days = new Date(Date.UTC(yy, mm, 0)).getUTCDate();
      const weeks = Math.ceil(days / 7);
      const buckets = Array.from({ length: weeks }, () => 0);
      const accs = Array.from({ length: weeks }, () => []);
      const wk = (d) => Math.min(weeks - 1, Math.floor((d - 1) / 7));
      Object.entries(state.read).forEach(([, r]) => {
        if (String(r.date).slice(0, 7) !== MONTH) return;
        const { d } = dateOf(r.date);
        buckets[wk(d)] += 1;
      });
      state.quiz.forEach((q) => {
        if (String(q.at).slice(0, 7) !== MONTH) return;
        const { d } = dateOf(q.at);
        accs[wk(d)].push(q.correct);
      });
      const labels = [], subs = [];
      for (let i = 0; i < weeks; i++) {
        const from = i * 7 + 1;
        const to = Math.min(days, (i + 1) * 7);
        labels.push(`${i + 1}주`);
        subs.push(`${mm}/${from}~${to}`);
      }
      return {
        labels,
        subs,
        counts: buckets,
        acc: accs.map((a) => (a.length ? (a.filter(Boolean).length / a.length) * 100 : null)),
        todayIdx: wk(Number(TODAY.slice(8, 10)))
      };
    }
    // 최근 7일
    const labels = [], subs = [], counts = [], acc = [];
    for (let i = 6; i >= 0; i--) {
      const iso = addDays(TODAY, -i);
      const dd = dateOf(iso);
      labels.push(dd.name);
      subs.push(`${dd.m}/${dd.d}`);
      counts.push(readDates().filter((x) => x === iso).length);
      const qs = state.quiz.filter((q) => q.at === iso);
      acc.push(qs.length ? (qs.filter((q) => q.correct).length / qs.length) * 100 : null);
    }
    return { labels, subs, counts, acc, todayIdx: 6 };
  }

  function renderFlow() {
    const d = flowData();
    const W = 430, H = 150, L = 26, R = 30, T = 10, B = 42;
    const pw = W - L - R, ph = H - T - B;
    const maxV = Math.max(2, ...d.counts);
    const x = (i) => L + (pw * i) / Math.max(1, d.labels.length - 1);
    const yR = (v) => T + ph - (v / maxV) * ph;
    const yA = (p) => T + ph - (p / 100) * ph;

    let s = '';
    // 그리드
    [0, maxV / 2, maxV].forEach((v, i) => {
      const y = yR(v);
      s += `<line x1="${L}" y1="${y}" x2="${W - R}" y2="${y}" stroke="#EDE5D5" stroke-width="1"/>`;
      s += `<text x="${L - 7}" y="${y + 3.5}" text-anchor="end" font-size="8.5" fill="#9C9482">${Number.isInteger(v) ? v : v.toFixed(1)}</text>`;
      s += `<text x="${W - R + 7}" y="${y + 3.5}" font-size="8.5" fill="#B0A794">${Math.round((v / maxV) * 100)}</text>`;
    });

    // 선 (읽은 기사)
    const pts = d.counts.map((v, i) => [x(i), yR(v)]);
    if (pts.length > 1) {
      const line = pts.map((p, i) => `${i ? 'L' : 'M'}${p[0].toFixed(1)} ${p[1].toFixed(1)}`).join(' ');
      const area = `${line} L${pts[pts.length - 1][0].toFixed(1)} ${T + ph} L${pts[0][0].toFixed(1)} ${T + ph} Z`;
      s += `<defs><linearGradient id="flowFill" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stop-color="#A83B24" stop-opacity=".16"/><stop offset="1" stop-color="#A83B24" stop-opacity="0"/>
      </linearGradient></defs>`;
      s += `<path d="${area}" fill="url(#flowFill)"/>`;
      s += `<path d="${line}" fill="none" stroke="#A83B24" stroke-width="2.2" stroke-linejoin="round" stroke-linecap="round"/>`;
    }
    pts.forEach((p, i) => {
      const isToday = i === d.todayIdx;
      s += `<circle cx="${p[0]}" cy="${p[1]}" r="${isToday ? 4.2 : 3}" fill="${isToday ? '#A83B24' : '#FFFDF8'}" stroke="#A83B24" stroke-width="1.8"/>`;
      if (isToday) {
        s += `<text x="${p[0]}" y="${p[1] - 9}" text-anchor="middle" font-size="8.5" font-weight="700" fill="#A83B24">오늘 ${d.counts[i]}편</text>`;
      }
    });

    // 퀴즈 정답률 (점선)
    const qpts = d.acc.map((v, i) => (v == null ? null : { x: x(i), y: yA(v) })).filter(Boolean);
    if (qpts.length) {
      s += `<path d="${qpts.map((p, i) => `${i ? 'L' : 'M'}${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join(' ')}"
        fill="none" stroke="#8B7355" stroke-width="1.6" stroke-dasharray="4 4" opacity=".85"/>`;
      qpts.forEach((p) => {
        s += `<circle cx="${p.x}" cy="${p.y}" r="2.4" fill="#8B7355"/>`;
      });
    }

    // x축
    d.labels.forEach((lab, i) => {
      s += `<text x="${x(i)}" y="${T + ph + 15}" text-anchor="middle" font-size="9.5" fill="#6E6654" font-weight="${i === d.todayIdx ? 700 : 400}">${lab}</text>`;
      s += `<text x="${x(i)}" y="${T + ph + 26}" text-anchor="middle" font-size="8" fill="#B3AA96">${d.subs[i]}</text>`;
      if (i === d.todayIdx) s += `<circle cx="${x(i)}" cy="${T + ph + 33}" r="1.8" fill="#A83B24"/>`;
    });

    $('#flowChart').innerHTML = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="읽기 흐름 그래프">${s}</svg>`;

    const total = d.counts.reduce((a, b) => a + b, 0);
    const attempts = state.quiz.length;
    const acc = attempts ? Math.round((state.quiz.filter((q) => q.correct).length / attempts) * 100) : 0;
    const monthKo = `${Number(MONTH.slice(5, 7))}월`;
    $('#flowNote').innerHTML = total
      ? `${state.flow === 'week' ? '최근 7일' : monthKo} <b>${total}편</b> 읽었어요${attempts ? ` · 퀴즈 정답률 ${acc}%` : ''}.`
      : '이 기간에는 아직 읽은 기사가 없어요.';
    $('#flowLabel').textContent = state.flow === 'week' ? '최근 7일' : monthKo;
  }

  function renderAccuracy() {    const attempts = state.quiz;
    const total = attempts.length;
    const correct = attempts.filter((q) => q.correct).length;
    const pct = total ? Math.round((correct / total) * 100) : 0;
    $('#accBig').innerHTML = `${pct}<small>%</small>`;
    const readN = readCount();
    $('#accSide').innerHTML = total
      ? `정답 <b>${correct}</b> / ${total}문제<br>기사 ${readN}편 × 2문제`
      : '기사를 읽고 퀴즈 2문제를 모두 풀어야 기록에 들어가요.';

    const types = [
      { key: 'content', label: '기사 내용 퀴즈', cls: '' },
      { key: 'word', label: '그날의 낱말 퀴즈', cls: 'alt' }
    ];
    $('#accBars').innerHTML = types.map((t) => {
      const rows = attempts.filter((q) => q.type === t.key);
      const c = rows.filter((q) => q.correct).length;
      const p = rows.length ? Math.round((c / rows.length) * 100) : 0;
      return `
        <div class="acc-sub"><span class="nm">${t.key === 'content' ? '①' : '②'} ${t.label}</span><span>${rows.length ? `${c}/${rows.length} · ${p}%` : '0문제'}</span></div>
        <div class="bar ${t.cls}"><i style="width:${p}%"></i></div>`;
    }).join('');
  }

  function renderCalendar() {
    const dates = readDates();
    const [y, m] = MONTH.split('-').map(Number);
    const first = new Date(Date.UTC(y, m - 1, 1)).getUTCDay();
    const days = new Date(Date.UTC(y, m, 0)).getUTCDate();
    const readSet = {};
    dates.forEach((d) => {
      const dd = dateOf(d);
      if (dd.m === m) readSet[dd.d] = (readSet[dd.d] || 0) + 1;
    });

    let cells = ['일', '월', '화', '수', '목', '금', '토']
      .map((s) => `<span>${s}</span>`).join('');
    let grid = '';
    for (let i = 0; i < first; i++) grid += '<div class="cal-cell empty"></div>';
    for (let d = 1; d <= days; d++) {
      const key = `${MONTH}-${String(d).padStart(2, '0')}`;
      const n = readSet[d] || 0;
      const cls = ['cal-cell', n ? 'read' : '', key === TODAY ? 'today' : ''].filter(Boolean).join(' ');
      grid += `<div class="${cls}" title="${d}일${n ? ` · ${n}편` : ''}">${d}${n ? '<span class="pip"></span>' : ''}</div>`;
    }
    $('#calendar').innerHTML = `<div class="cal-week">${cells}</div><div class="cal-grid">${grid}</div>`;

    const readDays = Object.keys(readSet).length;
    const maxN = Math.max(0, ...Object.values(readSet));
    const bestDay = Object.keys(readSet).find((d) => readSet[d] === maxN);
    $('#calFoot').innerHTML = `12월 읽은 날 <b>${readDays}일</b>${readDays ? ` · 가장 많이 읽은 날 ${bestDay}일(${maxN}편)` : ''}
      <span class="streak">🔥 연속 ${streak()}일</span>`;
    $('#streakN').textContent = streak();
  }

  function streak() {
    const set = new Set(readDates());
    let n = 0, cur = TODAY;
    while (set.has(cur)) { n++; cur = addDays(cur, -1); }
    return n;
  }

  let scrapAll = false;

  function renderScraps() {
    const list = $('#scrapList');
    $('#scrapCount').textContent = `${state.scraps.length}편`;
    if (!state.scraps.length) {
      list.innerHTML = `<div class="scrap-empty">아직 스크랩한 기사가 없어요.<br>기사 오른쪽 위 📌를 누르면 여기에 모여요.</div>`;
      $('#scrapMore').hidden = true;
      return;
    }
    const shown = scrapAll ? state.scraps : state.scraps.slice(0, 3);
    list.innerHTML = shown.map((id) => {
      const a = byId(id);
      if (!a) return '';
      const f = FIELDS[a.field];
      return `<div class="scrap-item" role="button" tabindex="0" data-id="${a.id}">
        <span class="sw" style="background:${f.color}"></span>
        <div class="tx">
          <div class="ti">${esc(a.title)}</div>
          <div class="mt">${f.label} · ${a.date} 스크랩 · 눌러서 다시 읽기</div>
        </div>
      </div>`;
    }).join('');
    $$('.scrap-item', list).forEach((row) => {
      const open = () => { const id = row.dataset.id; closeStats(); openArticle(id); };
      row.addEventListener('click', open);
      row.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); open(); } });
    });
    const more = $('#scrapMore');
    more.hidden = state.scraps.length <= 3;
    more.textContent = scrapAll ? '접기 ↑' : `스크랩 전체 보기 (${state.scraps.length}편) →`;
  }

  function renderWordReview() {
    const box = $('#wordReview');
    const words = [];
    Object.keys(state.read).forEach((id) => {
      const a = byId(id);
      if (!a) return;
      a.words.forEach((w) => { if (!words.includes(w)) words.push(w); });
    });
    if (!words.length) { box.className = ''; box.innerHTML = ''; return; }
    box.className = 'review-box';
    box.innerHTML = `<div class="review-lab">📖 오늘 만난 낱말 <span style="font-weight:400">— 눌러서 뜻 보기</span></div>
      <div class="review-chips">${words.slice(0, 7).map((w) => `<button class="review-chip" type="button" data-w="${esc(w)}">${esc(w)}</button>`).join('')}</div>`;
    $$('.review-chip', box).forEach((b) => b.addEventListener('click', () => {
      toast(`<b style="font-weight:700">${esc(b.dataset.w)}</b> ${esc(WORD_DEFS[b.dataset.w] || '')}`);
    }));
  }

  function renderStats() {
    $('#statsBasis').textContent = `${todayKo} 기준`;
    const eyebrow = $('.stats-head .eyebrow');
    if (eyebrow) eyebrow.textContent = `READING RECORD · ${Number(MONTH.slice(0, 4))}년 ${Number(MONTH.slice(5, 7))}월`;
    renderDonut();
    renderFlow();
    renderAccuracy();
    renderWordReview();
    renderCalendar();
    renderScraps();
    $$('#flowSeg button').forEach((b) => b.classList.toggle('on', b.dataset.flow === state.flow));

    const thisMonth = readDates().filter((d) => d.slice(0, 7) === MONTH);
    $('#mReadDays').textContent = new Set(thisMonth).size;
    $('#mStreak').textContent = streak();
    $('#mScrap').textContent = state.scraps.length;

    const weekN = (() => { let n = 0; for (let i = 0; i < 7; i++) n += readDates().filter((x) => x === addDays(TODAY, -i)).length; return n; })();
    const goal = 5;
    const pct = Math.min(100, (weekN / goal) * 100);
    $('#goalRow').innerHTML = `<span>최근 7일 목표</span><span class="bar"><i style="width:${pct}%"></i></span><b>${weekN} / ${goal}편</b>`;
  }

  /* ══ 설정 ══════════════════════════════════════════ */
  function renderLevel() {
    const line = $('#levelLine');
    if (!line) return;
    const info = levelInfo();
    const who = `${info.custom ? '' : '기본 · '}만 ${info.ageNow}세(한국 ${info.koAge}세)`;
    line.textContent = `${who} · ${info.term} · Lv ${info.lv.toFixed(1)} — 매달 서서히 올라가요`;
    const bar = $('#levelBar');
    if (bar) bar.style.width = `${((info.lv - 1) / (LV_MAX - 1)) * 100}%`;
    const manual = state.settings.scaleAuto ? '' : ` · 손으로 고른 배율 ${Math.round(Number(state.settings.scale) * 100)}%`;
    const foot = $('#levelFoot');
    if (foot) foot.textContent = `${info.sy}학년도 · 본문 ${info.size.toFixed(1)}px · 줄간격 ${info.lh.toFixed(2)}${manual}`;
  }

  function applySettings() {
    const s = state.settings;
    const info = levelInfo();
    const manual = s.scaleAuto ? 1 : Number(s.scale || 1);
    const size6 = info.size * manual;
    document.documentElement.style.setProperty('--read-size', (size6 / 1.13).toFixed(2) + 'px');
    document.documentElement.style.setProperty('--read-lh', info.lh.toFixed(3));
    $('#paper').classList.toggle('hide-texture', !s.texture);
    $('#setTexture').classList.toggle('on', s.texture);
    $('#setSound').classList.toggle('on', s.sound);
    const pv = $('#setPreview');
    if (pv) pv.classList.toggle('on', !!s.preview || PREVIEW_PARAM);
    $$('#setScale button').forEach((b) => b.classList.toggle('on',
      s.scaleAuto ? b.dataset.scale === 'auto' : b.dataset.scale === String(s.scale)));
    renderLevel();
  }

  function openSettings() {
    const pop = $('#settingsPop');
    pop.hidden = false;
    const cfg = cloudCfg();
    const inp = $('#setCbCode');
    if (inp) inp.value = cfg.code || '';
    cbShow(cloudReady()
      ? (cfg.at ? '☁️ 마지막 백업 ' + cbFmt(cfg.at) : '백업 코드가 들어 있어요 · 연결을 확인해 보세요')
      : '백업 코드를 넣으면 기록이 저절로 올라가요.', cloudReady() ? 'ok' : '');
    renderLevel();
    renderReadingState();
    if (!readingInfo.ready) loadReading(true);
  }

  function closeSettings() { $('#settingsPop').hidden = true; }

  function bindSettings() {
    const birth = $('#setBirth');
    birth.value = state.birth || '';
    birth.addEventListener('change', () => {
      state.birth = birth.value || '';
      save(); applySettings();
      toast(state.birth ? '🎂 생일로 단계를 맞췄어요' : '🎂 기본(한국 나이 6살)으로 돌아갔어요');
    });
    $('#btnBirthClear').addEventListener('click', () => {
      state.birth = ''; birth.value = ''; save(); applySettings();
    });
    $$('#setScale button').forEach((b) => b.addEventListener('click', () => {
      const v = b.dataset.scale;
      state.settings.scaleAuto = v === 'auto';
      if (v !== 'auto') state.settings.scale = Number(v);
      save(); applySettings();
    }));
    $('#setTexture').addEventListener('click', () => {
      state.settings.texture = !state.settings.texture;
      save(); applySettings();
    });
    $('#setSound').addEventListener('click', () => {
      state.settings.sound = !state.settings.sound;
      save(); applySettings();
    });
    const pv = $('#setPreview');
    if (pv) pv.addEventListener('click', () => {
      state.settings.preview = !state.settings.preview;
      save();
      view = visibleIssues()[0];
      activeField = 'all';
      applySettings();
      renderTop(); renderFilters(); renderLead(); renderGrid(); renderBriefs(); renderPhotoCredit(); renderWeekBar();
      toast(state.settings.preview
        ? '🗓️ 다음 주 호까지 보여 줄게요 (미리보기)'
        : '🗓️ 이번 주 호만 보여 줄게요');
    });

    const code = $('#setCbCode');
    code.addEventListener('input', () => {
      cloudWrite({ code: code.value.trim() });
      if (cloudReady()) { cbShow('백업 코드가 들어 있어요 · 연결을 확인해 보세요', 'ok'); loadReading(true); }
      else cbShow('백업 코드를 넣으면 기록이 저절로 올라가요.', '');
    });

    $('#cbCheck').addEventListener('click', cbCheck);
    $('#cbNow').addEventListener('click', () => cbPush(true));
    $('#cbLoad').addEventListener('click', cbPull);
    $('#btnCloseSet').addEventListener('click', closeSettings);
    $('#setBack').addEventListener('click', closeSettings);
  }

  /* ══ 일러스트 ══════════════════════════════════════ */
  function illo(kind, uid) {
    const u = uid || 'x';
    const map = { scorpion: illoScorpion, rocket: illoRocket, market: illoMarket, books: illoBooks, bridge: illoBridge, football: illoFootball, chess: illoChess, dino: illoDino, sloth: illoSloth, fastpass: illoFastpass, teamwork: illoTeamwork, parade: illoParade, aurora: illoAurora, soapbox: illoSoapbox, santa: illoSanta, skate: illoSkate };
    return (map[kind] || illoBooks)(u);
  }

  /* ── 새 그림 4장 (사진이 안 뜰 때 대신 나오는 인라인 그림) ───────── */
  function illoAurora(u) {
    const stars = Array.from({ length: 26 }, (_, i) => {
      const x = 14 + ((i * 97) % 372), y = 8 + ((i * 53) % 150), r = (i % 3 === 0 ? 1.5 : 1);
      return `<circle cx="${x}" cy="${y}" r="${r}" fill="#FDF6E3" opacity="${i % 4 === 0 ? .95 : .55}"/>`;
    }).join('');
    return `<svg viewBox="0 0 400 300" preserveAspectRatio="xMidYMid slice" role="img" aria-label="우주에서 본 초록색 오로라 그림">
<defs>
  <linearGradient id="au${u}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#101A2E"/><stop offset=".55" stop-color="#1B2C4C"/><stop offset="1" stop-color="#2C4A63"/></linearGradient>
  <linearGradient id="ag${u}" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#8FE0AA" stop-opacity="0"/><stop offset=".3" stop-color="#9BE7B4" stop-opacity=".85"/><stop offset=".7" stop-color="#7FD3A2" stop-opacity=".75"/><stop offset="1" stop-color="#8FE0AA" stop-opacity="0"/></linearGradient>
  <linearGradient id="ap${u}" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#B79BE0" stop-opacity="0"/><stop offset=".45" stop-color="#C0A6EA" stop-opacity=".55"/><stop offset="1" stop-color="#B79BE0" stop-opacity="0"/></linearGradient>
  <radialGradient id="ae${u}" cx=".5" cy="1" r=".9"><stop offset="0" stop-color="#7FB3C9"/><stop offset="1" stop-color="#2B4A62"/></radialGradient>
</defs>
<rect width="400" height="300" fill="url(#au${u})"/>
${stars}
<g fill="none" stroke-linecap="round">
  <path d="M-20 128 C60 96 120 150 200 118 C280 86 340 132 420 104" stroke="url(#ap${u})" stroke-width="26"/>
  <path d="M-20 150 C60 118 130 168 210 138 C290 108 350 150 420 124" stroke="url(#ag${u})" stroke-width="30"/>
  <path d="M-20 178 C70 150 140 190 220 166 C300 142 356 176 420 154" stroke="url(#ag${u})" stroke-width="14" opacity=".8"/>
</g>
<path d="M0 262 C90 214 150 236 220 224 C300 210 352 236 400 222 L400 300 L0 300 Z" fill="url(#ae${u})"/>
<path d="M0 262 C90 214 150 236 220 224 C300 210 352 236 400 222" fill="none" stroke="#BFE0EE" stroke-width="2" opacity=".55"/>
<g fill="#EAF4F8" opacity=".5"><ellipse cx="118" cy="248" rx="46" ry="7"/><ellipse cx="286" cy="238" rx="38" ry="6"/></g>
</svg>`;
  }

  function illoSoapbox(u) {
    const flag = (x, y, c) => `<g transform="translate(${x} ${y})"><path d="M0 0 V-16" stroke="#8B7A5A" stroke-width="1.6"/><path d="M0 -16 L11 -12 L0 -8 Z" fill="${c}"/></g>`;
    return `<svg viewBox="0 0 400 300" preserveAspectRatio="xMidYMid slice" role="img" aria-label="언덕길을 내려가는 상자 자동차 그림">
<defs>
  <linearGradient id="sk${u}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#FBEFD8"/><stop offset="1" stop-color="#F3E0BF"/></linearGradient>
  <linearGradient id="rd${u}" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#C9BCA6"/><stop offset="1" stop-color="#A99A82"/></linearGradient>
</defs>
<rect width="400" height="300" fill="url(#sk${u})"/>
<circle cx="330" cy="54" r="26" fill="#F6D79C" opacity=".85"/>
<path d="M0 96 L400 46" stroke="#D9C6A3" stroke-width="2" stroke-dasharray="7 8" opacity=".8"/>
<path d="M-10 300 L400 150 L400 300 Z" fill="#CBBFA6"/>
<path d="M-10 300 L400 150 L400 300 Z" fill="url(#rd${u})" opacity=".75"/>
<g stroke="#F6EEDC" stroke-width="4" stroke-dasharray="10 12" opacity=".85"><path d="M0 268 L386 160"/></g>
<g>${flag(96, 150, '#C2563A')}${flag(150, 132, '#2F5D8A')}${flag(206, 114, '#3C6B4E')}${flag(262, 96, '#B07A23')}</g>
<g transform="translate(196 198) rotate(11)">
  <ellipse cx="0" cy="42" rx="54" ry="6" fill="#7C6A4E" opacity=".22"/>
  <rect x="-46" y="-30" width="92" height="46" rx="7" fill="#F3D9A6" stroke="#8C6F4A" stroke-width="2.4"/>
  <rect x="-46" y="-30" width="92" height="12" rx="6" fill="#E8C48C" stroke="#8C6F4A" stroke-width="1.6"/>
  <rect x="-8" y="-46" width="16" height="18" rx="4" fill="#D8735A" stroke="#8C6F4A" stroke-width="1.8"/>
  <circle cx="0" cy="-38" r="7" fill="#F7E7C6" stroke="#8C6F4A" stroke-width="1.8"/>
  <circle cx="-30" cy="18" r="12" fill="#4A4030" stroke="#2E2820" stroke-width="2"/><circle cx="-30" cy="18" r="4.6" fill="#D9C9A9"/>
  <circle cx="30" cy="18" r="12" fill="#4A4030" stroke="#2E2820" stroke-width="2"/><circle cx="30" cy="18" r="4.6" fill="#D9C9A9"/>
  <path d="M-54 -6 h-22 M-54 4 h-18" stroke="#FFF8E6" stroke-width="3" stroke-linecap="round" opacity=".9"/>
</g>
<g fill="#FFF8E6" opacity=".7"><path d="M60 214 h26 M46 226 h30 M74 238 h22" stroke="#FFF8E6" stroke-width="3" stroke-linecap="round"/></g>
</svg>`;
  }

  function illoSanta(u) {
    const flakes = Array.from({ length: 18 }, (_, i) => `<circle cx="${16 + ((i * 83) % 368)}" cy="${14 + ((i * 47) % 210)}" r="${1.4 + (i % 3) * .6}" fill="#FFFFFF" opacity="${.45 + (i % 3) * .18}"/>`).join('');
    return `<svg viewBox="0 0 400 300" preserveAspectRatio="xMidYMid slice" role="img" aria-label="에펠탑 밧줄을 타고 내려오는 초록 산타 그림">
<defs>
  <linearGradient id="nt${u}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#22355A"/><stop offset=".7" stop-color="#3B5378"/><stop offset="1" stop-color="#5C7091"/></linearGradient>
</defs>
<rect width="400" height="300" fill="url(#nt${u})"/>
<circle cx="316" cy="46" r="20" fill="#F7EBC8" opacity=".9"/>
${flakes}
<g stroke="#2A3B57" stroke-width="3" fill="none" opacity=".95">
  <path d="M150 268 L196 40 L242 268"/>
  <path d="M160 230 H232"/>
  <path d="M168 196 H224"/>
  <path d="M176 162 H216"/>
  <path d="M184 128 H208"/>
  <path d="M188 106 H204"/>
  <path d="M160 230 L232 196 M232 230 L160 196" stroke-width="2"/>
</g>
<g fill="#F2C97E" opacity=".9"><rect x="190" y="226" width="12" height="4" rx="2"/><rect x="186" y="192" width="10" height="4" rx="2"/><rect x="196" y="158" width="8" height="4" rx="2"/></g>
<path d="M196 42 L268 108" stroke="#EFE3C8" stroke-width="1.8"/>
<g transform="translate(268 112)">
  <circle cx="0" cy="-16" r="7" fill="#F3DCC2"/>
  <path d="M-9 -22 H9 L6 -10 H-6 Z" fill="#3C6B4E"/>
  <path d="M-9 -22 a9 6 0 0 1 18 0" fill="#2F5A41"/>
  <circle cx="9" cy="-27" r="2.6" fill="#F6F1E2"/>
  <rect x="-8" y="-9" width="16" height="18" rx="6" fill="#3C6B4E" stroke="#2B4B39" stroke-width="1.4"/>
  <circle cx="-4" cy="-12" r="3.2" fill="#F6F1E2"/>
  <path d="M-8 -2 L-14 6 M8 -2 L14 6" stroke="#2B4B39" stroke-width="3" stroke-linecap="round"/>
</g>
<path d="M0 268 C80 258 150 272 220 264 C300 254 356 270 400 262 L400 300 L0 300 Z" fill="#EFF3F8" opacity=".92"/>
</svg>`;
  }

  function illoSkate(u) {
    const skater = (x, y, shirt, lean) => `<g transform="translate(${x} ${y}) rotate(${lean})">
  <path d="M-4 6 L-16 30 M4 6 L16 30" stroke="#384B63" stroke-width="6" stroke-linecap="round"/>
  <path d="M-16 30 L-26 36 M16 30 L26 36" stroke="#9AA6B4" stroke-width="3" stroke-linecap="round"/>
  <rect x="-11" y="-20" width="22" height="28" rx="9" fill="${shirt}" stroke="#2F3F52" stroke-width="1.4"/>
  <circle cx="0" cy="-28" r="8" fill="#F1D3B4" stroke="#2F3F52" stroke-width="1.4"/>
  <path d="M-7 -34 a8 7 0 0 1 14 0 z" fill="${shirt}" stroke="#2F3F52" stroke-width="1.2"/>
  <path d="M-8 -6 L-22 -2 M8 -6 L24 2" stroke="${shirt}" stroke-width="6" stroke-linecap="round"/>
</g>`;
    return `<svg viewBox="0 0 400 300" preserveAspectRatio="xMidYMid slice" role="img" aria-label="빙판을 달리는 쇼트트랙 선수 그림">
<defs>
  <linearGradient id="ic${u}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#F2F7FA"/><stop offset="1" stop-color="#DCE8F0"/></linearGradient>
</defs>
<rect width="400" height="300" fill="url(#ic${u})"/>
<ellipse cx="200" cy="200" rx="176" ry="76" fill="#CFE0EC"/>
<ellipse cx="200" cy="200" rx="160" ry="64" fill="#E7F1F7"/>
<ellipse cx="200" cy="200" rx="120" ry="42" fill="none" stroke="#D08A72" stroke-width="3" opacity=".75"/>
<g stroke="#B9CEDC" stroke-width="2" opacity=".7"><path d="M40 240 L120 268"/><path d="M300 268 L370 238"/></g>
${skater(158, 196, '#2F5D8A', -16)}
${skater(236, 188, '#C2563A', -14)}
<g fill="#FFF8E6" opacity=".9"><path d="M118 214 h22 M104 228 h26 M330 200 h-20 M346 214 h-24" stroke="#FFF8E6" stroke-width="3" stroke-linecap="round"/></g>
<path d="M0 276 C90 268 160 284 240 276 C310 268 360 280 400 274 L400 300 L0 300 Z" fill="#EAF2F7"/>
</svg>`;
  }

  function illoScorpion(u) {
    const tail = [
      [252, 179, -14, 15, 12.4], [266, 172, -30, 15, 12], [278, 161, -48, 14.4, 11.4],
      [287, 147, -63, 13.8, 10.8], [293, 131, -74, 13, 10], [297, 115, -84, 12, 9]
    ].map(([x, y, a, w, h]) => `<g transform="translate(${x} ${y}) rotate(${a})"><rect x="${-w / 2}" y="${-h / 2}" width="${w}" height="${h}" rx="${h / 2}" stroke="#2A1C14" stroke-width="1"/></g>`).join('');

    const grass = [
      ['#A98B4E', 2.6, 'M30 246 C36 228 28 218 22 208'],
      ['#8B7140', 1.8, 'M44 246 C48 230 42 222 38 216'],
      ['#A98B4E', 2.4, 'M60 246 C64 226 72 216 68 206'],
      ['#8B7140', 1.7, 'M84 246 C80 230 86 220 92 212'],
      ['#B0965A', 2.2, 'M110 246 C106 230 112 220 108 210'],
      ['#A98B4E', 2.6, 'M286 246 C292 226 284 216 290 206'],
      ['#8B7140', 1.8, 'M304 246 C300 230 308 220 304 212'],
      ['#A98B4E', 2.4, 'M330 246 C334 228 326 218 332 208'],
      ['#8B7140', 1.7, 'M356 246 C352 232 360 222 356 214'],
      ['#B0965A', 2.2, 'M378 246 C382 230 374 218 380 208'],
      ['#9C8049', 2.2, 'M150 246 C146 232 152 224 148 216'],
      ['#A98B4E', 1.8, 'M196 246 C200 230 194 222 198 214'],
      ['#8B7140', 2, 'M238 246 C234 232 240 224 236 216'],
      ['#B0965A', 1.6, 'M264 246 C268 232 262 224 266 216']
    ].map(([c, w, d]) => `<path d="${d}" stroke="${c}" stroke-width="${w}"/>`).join('');

    return `<svg viewBox="0 0 400 246" preserveAspectRatio="xMidYMid slice" role="img" aria-label="모래 위 전갈 그림">
<defs>
  <linearGradient id="sand${u}" x1="0" y1="0" x2="0" y2="1">
    <stop offset="0" stop-color="#F8ECD6"/><stop offset=".5" stop-color="#F0DFC0"/><stop offset="1" stop-color="#DCC49D"/>
  </linearGradient>
  <radialGradient id="sun${u}" cx=".5" cy=".5" r=".5">
    <stop offset="0" stop-color="#FFF8DE"/><stop offset=".5" stop-color="#F8E3B4"/><stop offset="1" stop-color="#F8E3B4" stop-opacity="0"/>
  </radialGradient>
  <linearGradient id="sc${u}" x1=".3" y1="0" x2=".7" y2="1">
    <stop offset="0" stop-color="#6A4B36"/><stop offset=".5" stop-color="#4A3326"/><stop offset="1" stop-color="#2E1F17"/>
  </linearGradient>
  <linearGradient id="cl${u}" x1="0" y1="0" x2="0" y2="1">
    <stop offset="0" stop-color="#634735"/><stop offset="1" stop-color="#33231B"/>
  </linearGradient>
</defs>
<rect width="400" height="246" fill="url(#sand${u})"/>
<circle cx="322" cy="50" r="64" fill="url(#sun${u})"/>
<circle cx="322" cy="50" r="23" fill="#F8E1AE" opacity=".72"/>
<path d="M0 172 C70 154 132 174 202 168 C272 162 332 176 400 162 L400 246 L0 246Z" fill="#E7D3B0" opacity=".85"/>
<path d="M0 200 C92 184 170 202 250 197 C320 192 362 199 400 193 L400 246 L0 246Z" fill="#D9C096" opacity=".92"/>
<g transform="translate(196 236) scale(1.1) translate(-205 -236)">
<ellipse cx="206" cy="236" rx="86" ry="7" fill="#B99B6F" opacity=".3"/>

<!-- 다리 -->
<g stroke="#3A281E" stroke-width="4.6" fill="none" stroke-linecap="round" stroke-linejoin="round">
  <path d="M176 191 C170 203 164 209 158 217 C155 221 152 223 150 227"/>
  <path d="M184 195 C180 209 174 217 170 225 C168 229 166 231 164 235"/>
  <path d="M192 198 C190 212 188 222 186 232"/>
  <path d="M224 191 C230 203 236 209 242 217 C245 221 248 223 250 227"/>
  <path d="M216 195 C220 209 226 217 230 225 C232 229 234 231 236 235"/>
  <path d="M208 198 C210 212 212 222 214 232"/>
  <path d="M170 193 C162 199 156 201 150 205 C147 207 145 209 143 212"/>
</g>
<g stroke="#8E6647" stroke-width="1" stroke-linecap="round" opacity=".85">
  <path d="M158 218 l-5 -2"/><path d="M164 228 l-5 -2"/><path d="M170 226 l-4 3"/>
  <path d="M242 218 l5 -2"/><path d="M236 228 l5 -2"/><path d="M230 226 l4 3"/>
  <path d="M182 220 l-4 2"/><path d="M188 230 l-4 2"/><path d="M218 220 l4 2"/><path d="M212 230 l4 2"/>
</g>

<!-- 꼬리 -->
<g fill="#3A281E">${tail}</g>
<g fill="none" stroke="#6B4B38" stroke-width=".9" opacity=".55">
  <path d="M258 172 l6 4"/><path d="M272 163 l6 4"/><path d="M283 151 l5 5"/><path d="M292 137 l5 5"/>
</g>
<circle cx="299" cy="103" r="8.4" fill="#3A281E" stroke="#2A1C14" stroke-width="1"/>
<path d="M303 98 L321 84 L311 105 Z" fill="#2A1D16" stroke="#2A1C14" stroke-width=".8" stroke-linejoin="round"/>

<!-- 몸통 -->
<path d="M166 173 C188 165 224 165 246 174 C254 178 254 192 246 196 C224 205 188 205 166 197 C158 193 158 177 166 173 Z" fill="url(#sc${u})" stroke="#2A1C14" stroke-width="1.2" stroke-linejoin="round"/>
<g fill="none" stroke="#6B4B38" stroke-width="1" opacity=".5">
  <path d="M184 169 C182 180 182 190 184 200"/>
  <path d="M202 167 C200 179 200 191 202 202"/>
  <path d="M220 168 C218 179 218 190 220 200"/>
  <path d="M236 171 C234 180 234 190 236 196"/>
</g>
<path d="M176 175 C196 170 218 170 238 175" stroke="#8A6550" stroke-width="1.8" fill="none" opacity=".45" stroke-linecap="round"/>
<ellipse cx="157" cy="183" rx="15" ry="12.5" fill="url(#sc${u})" stroke="#2A1C14" stroke-width="1.2"/>
<path d="M150 176 C156 172 164 173 168 177" stroke="#8A6550" stroke-width="1.4" fill="none" opacity=".4" stroke-linecap="round"/>

<!-- 집게 -->
<path d="M148 179 C142 175 136 174 130 175" stroke="#3A281E" stroke-width="5.5" fill="none" stroke-linecap="round"/>
<ellipse cx="124" cy="175" rx="9.5" ry="7" fill="url(#cl${u})" stroke="#2A1C14" stroke-width="1"/>
<path d="M121 171 C114 165 102 162 96 166 C93 169 98 173 105 174 L120 176 Z" fill="url(#cl${u})" stroke="#2A1C14" stroke-width="1" stroke-linejoin="round"/>
<path d="M121 180 C114 186 102 190 96 186 C93 183 99 179 106 177 L120 176 Z" fill="url(#cl${u})" stroke="#2A1C14" stroke-width="1" stroke-linejoin="round"/>
<path d="M112 168 C108 166 104 166 101 167" stroke="#8A6550" stroke-width="1" fill="none" opacity=".5"/>

<!-- 공기의 떨림 -->
<g stroke="#A83B24" fill="none" stroke-linecap="round" opacity=".3">
  <path d="M86 154 A 24 24 0 0 0 86 202" stroke-width="2"/>
  <path d="M72 144 A 38 38 0 0 0 72 212" stroke-width="2" opacity=".78"/>
  <path d="M58 134 A 52 52 0 0 0 58 222" stroke-width="2" opacity=".5"/>
</g>

</g>
<!-- 앞쪽 풀 -->
<g stroke-linecap="round" fill="none" opacity=".95">${grass}</g>
</svg>`;
  }


  function illoRocket(u) {
    return `<svg viewBox="0 0 400 300" preserveAspectRatio="xMidYMid slice" role="img" aria-label="우주를 도는 나무 인공위성 그림">
<defs>
  <linearGradient id="sp${u}" x1="0" y1="0" x2="0" y2="1">
    <stop offset="0" stop-color="#22304C"/><stop offset=".65" stop-color="#141E33"/><stop offset="1" stop-color="#0D1424"/>
  </linearGradient>
  <linearGradient id="wd1${u}" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#D2A46C"/><stop offset="1" stop-color="#AE7C46"/></linearGradient>
  <linearGradient id="wd2${u}" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#B98A52"/><stop offset="1" stop-color="#8C6134"/></linearGradient>
  <linearGradient id="wd3${u}" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#A2753F"/><stop offset="1" stop-color="#704a26"/></linearGradient>
</defs>
<rect width="400" height="300" fill="url(#sp${u})"/>
<g fill="#F3EAD6">
  <circle cx="42" cy="44" r="1.3" opacity=".85"/><circle cx="88" cy="92" r="1" opacity=".6"/>
  <circle cx="128" cy="36" r="1.5" opacity=".8"/><circle cx="206" cy="58" r="1" opacity=".7"/>
  <circle cx="288" cy="44" r="1.2" opacity=".75"/><circle cx="352" cy="86" r="1.4" opacity=".7"/>
  <circle cx="374" cy="30" r="1" opacity=".6"/><circle cx="60" cy="132" r="1" opacity=".5"/>
  <circle cx="330" cy="150" r="1" opacity=".5"/><circle cx="166" cy="112" r=".9" opacity=".45"/>
</g>
<circle cx="330" cy="330" r="150" fill="#25414C"/>
<circle cx="330" cy="330" r="150" fill="none" stroke="#5B8896" stroke-width="1.5" opacity=".5"/>
<path d="M236 268 C270 240 330 228 392 242" stroke="#7FA7AA" stroke-width="3" fill="none" opacity=".45"/>
<path d="M262 292 C300 268 352 260 400 268" stroke="#5F8D93" stroke-width="2" fill="none" opacity=".35"/>
<ellipse cx="200" cy="160" rx="148" ry="52" fill="none" stroke="#7E9DBE" stroke-width="1.2" stroke-dasharray="4 6" opacity=".4"/>
<g transform="translate(200 156)">
  <rect x="-120" y="-23" width="58" height="46" rx="3" fill="#1D3552" stroke="#5D88B0" stroke-width="1.2"/>
  <rect x="62" y="-23" width="58" height="46" rx="3" fill="#1D3552" stroke="#5D88B0" stroke-width="1.2"/>
  <g stroke="#4E7CA6" stroke-width=".8" opacity=".85">
    <path d="M-110 -23 V23 M-100 -23 V23 M-90 -23 V23 M-80 -23 V23"/>
    <path d="M-120 -8 H-62 M-120 8 H-62"/>
    <path d="M72 -23 V23 M82 -23 V23 M92 -23 V23 M102 -23 V23"/>
    <path d="M62 -8 H120 M62 8 H120"/>
  </g>
  <rect x="-62" y="-4" width="124" height="8" fill="#98A4AC"/>
  <polygon points="0,-38 38,-19 0,0 -38,-19" fill="url(#wd1${u})"/>
  <polygon points="-38,-19 0,0 0,38 -38,19" fill="url(#wd2${u})"/>
  <polygon points="38,-19 0,0 0,38 38,19" fill="url(#wd3${u})"/>
  <g stroke="#7A5330" stroke-width=".7" opacity=".55" fill="none">
    <path d="M-30 -17 L-2 -2 M-22 -20 L6 -5 M-14 -23 L14 -9"/>
    <path d="M-34 -12 L-34 16 M-26 -8 L-26 20 M-18 -4 L-18 24"/>
    <path d="M8 4 L8 34 M16 1 L16 31 M24 -3 L24 27"/>
  </g>
  <circle cx="0" cy="14" r="4" fill="#D8C49E" stroke="#7A5330" stroke-width="1"/>
  <path d="M0 -38 V-58" stroke="#C7B391" stroke-width="1.6"/>
  <circle cx="0" cy="-60" r="3" fill="#D8734E"/>
</g>
</svg>`;
  }

  function illoMarket(u) {
    return `<svg viewBox="0 0 400 300" preserveAspectRatio="xMidYMid slice" role="img" aria-label="장바구니와 가격표 그림">
<defs>
  <linearGradient id="mk${u}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#F6EAD3"/><stop offset="1" stop-color="#E9D6B4"/></linearGradient>
  <linearGradient id="bk${u}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#D3A263"/><stop offset="1" stop-color="#B07C43"/></linearGradient>
</defs>
<rect width="400" height="300" fill="url(#mk${u})"/>
<circle cx="330" cy="70" r="52" fill="#F3DFB8" opacity=".65"/>
<path d="M0 232 C80 218 150 236 230 230 C300 225 350 234 400 228 L400 300 L0 300Z" fill="#E0C9A2" opacity=".85"/>
<g opacity=".5" stroke="#C9AF87" stroke-width="1.3" fill="none">
  <path d="M30 258 H110"/><path d="M290 266 H372"/>
</g>
<!-- 가격표 -->
<g transform="rotate(-7 300 92)">
  <rect x="252" y="62" width="92" height="54" rx="5" fill="#FFFCF3" stroke="#D8C9AE"/>
  <circle cx="266" cy="76" r="3" fill="#EADDC6"/>
  <path d="M268 100 C282 88 296 96 306 82 C314 71 322 72 330 66" stroke="#A83B24" stroke-width="2.4" fill="none" stroke-linecap="round"/>
  <path d="M322 76 L330 66 L318 64" fill="none" stroke="#A83B24" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/>
  <text x="266" y="108" font-family="sans-serif" font-size="11" font-weight="700" fill="#A83B24">-9.7%</text>
</g>
<!-- 바구니 -->
<g>
  <path d="M126 142 C126 108 254 108 254 142" fill="none" stroke="#8C6234" stroke-width="6" stroke-linecap="round"/>
  <path d="M112 146 L268 146 L250 246 C248 254 240 258 232 258 L148 258 C140 258 132 254 130 246 Z" fill="url(#bk${u})"/>
  <g stroke="#96662F" stroke-width="1.6" opacity=".5" fill="none">
    <path d="M120 168 H260"/><path d="M124 190 H256"/><path d="M127 212 H252"/><path d="M131 234 H249"/>
    <path d="M152 148 L146 256 M184 148 L181 257 M216 148 L219 257 M240 148 L244 252"/>
  </g>
  <rect x="106" y="138" width="168" height="14" rx="7" fill="#C08C4E"/>
  <rect x="106" y="138" width="168" height="14" rx="7" fill="none" stroke="#8C6234" stroke-width="1.4"/>
  <!-- 담긴 것 -->
  <circle cx="158" cy="134" r="19" fill="#B4502F"/>
  <path d="M158 116 C154 108 148 107 146 109" stroke="#5C6B3E" stroke-width="3" fill="none" stroke-linecap="round"/>
  <circle cx="158" cy="134" r="19" fill="none" stroke="#8E3A22" stroke-width="1.4" opacity=".5"/>
  <ellipse cx="200" cy="132" rx="24" ry="16" fill="#E0B368"/>
  <path d="M182 128 C190 122 210 122 218 128" stroke="#C6963F" stroke-width="2" fill="none"/>
  <rect x="224" y="106" width="26" height="40" rx="3" fill="#F4EEE0" stroke="#CFC2A8"/>
  <path d="M224 118 H250" stroke="#8FA1B4" stroke-width="7" opacity=".6"/>
  <path d="M232 106 V96 H242 V106" fill="#F4EEE0" stroke="#CFC2A8"/>
</g>
<!-- 내려가는 화살 -->
<g transform="translate(60 172)" opacity=".9">
  <path d="M0 -34 V30" stroke="#A83B24" stroke-width="6" stroke-linecap="round"/>
  <path d="M-16 12 L0 30 L16 12" fill="none" stroke="#A83B24" stroke-width="6" stroke-linecap="round" stroke-linejoin="round"/>
</g>
</svg>`;
  }

  function illoBooks(u) {
    return `<svg viewBox="0 0 400 300" preserveAspectRatio="xMidYMid slice" role="img" aria-label="펼친 책과 왕관 그림">
<defs>
  <linearGradient id="bgbk${u}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#F5E9DE"/><stop offset="1" stop-color="#EADACF"/></linearGradient>
  <linearGradient id="pg${u}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#FFFDF7"/><stop offset="1" stop-color="#F2E9D8"/></linearGradient>
</defs>
<rect width="400" height="300" fill="url(#bgbk${u})"/>
<circle cx="200" cy="140" r="112" fill="#F8EFE4" opacity=".7"/>
<g stroke="#C9A9A2" stroke-width="1.2" opacity=".5" fill="none">
  <path d="M20 262 C70 252 110 266 150 258"/><path d="M262 268 C304 258 344 270 382 262"/>
</g>
<!-- 왕관 -->
<g>
  <path d="M168 74 L182 96 L200 66 L218 96 L232 74 L228 104 L172 104 Z" fill="#CE9F35" stroke="#A97C22" stroke-width="1.2"/>
  <circle cx="200" cy="60" r="4" fill="#CE9F35" stroke="#A97C22" stroke-width="1"/>
  <circle cx="168" cy="70" r="3" fill="#CE9F35"/><circle cx="232" cy="70" r="3" fill="#CE9F35"/>
  <circle cx="200" cy="88" r="2.4" fill="#F6E3B0"/>
</g>
<!-- 펼친 책 -->
<g>
  <path d="M198 150 C170 136 132 134 108 142 L104 236 C130 228 170 232 198 246 Z" fill="url(#pg${u})" stroke="#C9B69A" stroke-width="1.3"/>
  <path d="M202 150 C230 136 268 134 292 142 L296 236 C270 228 230 232 202 246 Z" fill="url(#pg${u})" stroke="#C9B69A" stroke-width="1.3"/>
  <path d="M198 150 C204 158 208 172 208 186 L208 252 C204 248 202 246 200 246 C202 220 200 176 198 150 Z" fill="#E6D8C0"/>
  <g stroke="#D8C9AE" stroke-width="1.5" stroke-linecap="round">
    <path d="M124 162 C146 156 172 158 188 166"/><path d="M123 176 C146 170 172 172 188 180"/>
    <path d="M123 190 C146 184 172 186 188 194"/><path d="M123 204 C146 198 172 200 188 208"/>
    <path d="M123 218 C140 214 158 215 172 220"/>
    <path d="M212 166 C228 158 254 156 276 162"/><path d="M212 180 C228 172 254 170 276 176"/>
    <path d="M212 194 C228 186 254 184 276 190"/><path d="M212 208 C228 200 254 198 276 204"/>
    <path d="M228 220 C244 215 262 214 276 218"/>
  </g>
  <path d="M98 244 C130 236 168 240 198 254 C228 240 266 236 298 244 L300 256 C266 248 228 252 198 266 C168 252 130 248 96 256 Z" fill="#9B6A4E"/>
  <path d="M198 254 V266" stroke="#7E5339" stroke-width="1.2"/>
</g>
<!-- 작은 책들 -->
<g>
  <g transform="rotate(-14 92 208)">
    <rect x="52" y="196" width="62" height="14" rx="2" fill="#6B4A72"/>
    <rect x="52" y="196" width="8" height="14" fill="#543759"/>
  </g>
  <g transform="rotate(12 322 206)">
    <rect x="288" y="194" width="66" height="15" rx="2" fill="#2F5D8A"/>
    <rect x="288" y="194" width="8" height="15" fill="#244868"/>
  </g>
  <g transform="rotate(-6 318 122)">
    <rect x="288" y="112" width="56" height="12" rx="2" fill="#B4502F"/>
    <rect x="288" y="112" width="7" height="12" fill="#8E3A22"/>
  </g>
</g>
<g fill="#CE9F35" opacity=".8">
  <circle cx="120" cy="112" r="2.6"/><circle cx="286" cy="86" r="2"/><circle cx="320" cy="168" r="2.4"/>
  <path d="M112 96 l1.6 4.4 4.4 1.6 -4.4 1.6 -1.6 4.4 -1.6 -4.4 -4.4 -1.6 4.4 -1.6z" opacity=".6"/>
</g>
</svg>`;
  }

  function illoBridge(u) {
    return `<svg viewBox="0 0 400 300" preserveAspectRatio="xMidYMid slice" role="img" aria-label="숲 위 나무 다리 그림">
<defs>
  <linearGradient id="sky${u}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#EAF0E6"/><stop offset="1" stop-color="#DCE8DE"/></linearGradient>
  <linearGradient id="val${u}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#A7BFA0"/><stop offset="1" stop-color="#5E7C63"/></linearGradient>
</defs>
<rect width="400" height="300" fill="url(#sky${u})"/>
<circle cx="330" cy="56" r="40" fill="#F4EBCF" opacity=".8"/>
<path d="M0 176 C50 140 96 150 138 176 C180 202 220 150 268 150 C316 150 350 176 400 168 L400 300 L0 300Z" fill="#C6D5C2"/>
<path d="M0 206 C60 186 110 206 160 206 C220 206 260 182 320 190 C356 195 380 206 400 204 L400 300 L0 300Z" fill="url(#val${u})"/>
<!-- 계곡 -->
<path d="M150 300 C170 262 200 244 232 244 C264 244 288 264 300 300 Z" fill="#4C6652" opacity=".55"/>
<!-- 다리 -->
<g>
  <path d="M18 196 C110 158 292 158 382 196" fill="none" stroke="#8C6234" stroke-width="4"/>
  <path d="M18 188 C110 148 292 148 382 188" fill="none" stroke="#A87A48" stroke-width="7"/>
  <path d="M18 205 C110 166 292 166 382 205" fill="none" stroke="#79502C" stroke-width="2.4"/>
  <g stroke="#8C6234" stroke-width="1.8">
    ${Array.from({ length: 17 }, (_, i) => { const t = 0.06 + i * 0.055; const x = 18 + 364 * t; const y = 188 - Math.sin(Math.PI * t) * 40; return `<path d="M${x.toFixed(1)} ${y.toFixed(1)} V${(y + 15).toFixed(1)}"/>`; }).join('')}
  </g>
  <!-- 아치 -->
  <path d="M70 198 C120 128 280 128 330 198" fill="none" stroke="#8C6234" stroke-width="3.4"/>
  <path d="M84 198 C130 146 270 146 316 198" fill="none" stroke="#A37B4A" stroke-width="1.4" opacity=".7"/>
  <!-- 기둥 -->
  <g fill="#7A5330">
    <rect x="92" y="168" width="7" height="72" rx="2" transform="rotate(4 95 204)"/>
    <rect x="300" y="168" width="7" height="72" rx="2" transform="rotate(-4 303 204)"/>
  </g>
  <!-- 사람 -->
  <g fill="#3C3A32">
    <circle cx="146" cy="164" r="3.4"/><path d="M143 168 h6 l1 12 h-8 z"/>
    <circle cx="160" cy="160" r="3"/><path d="M157 164 h6 l1 11 h-8 z" fill="#A83B24"/>
    <circle cx="238" cy="158" r="3.2"/><path d="M235 162 h6 l1 12 h-8 z"/>
  </g>
  <!-- 밤 조명 -->
  <g fill="#F2D693">
    <circle cx="120" cy="176" r="2"/><circle cx="200" cy="158" r="2"/><circle cx="280" cy="176" r="2"/>
  </g>
</g>
<!-- 나무 -->
<g fill="#48664F">
  <path d="M28 300 C24 268 12 258 20 240 C28 224 42 236 40 256 C46 244 58 250 52 268 L48 300 Z"/>
  <path d="M356 300 C352 270 342 258 350 240 C358 224 372 238 368 258 C376 248 388 258 380 274 L376 300 Z"/>
</g>
</svg>`;
  }

  function illoFootball(u) {
    return `<svg viewBox="0 0 400 300" preserveAspectRatio="xMidYMid slice" role="img" aria-label="축구 경기장과 공 그림">
<defs>
  <linearGradient id="gr${u}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#3F7253"/><stop offset="1" stop-color="#274D38"/></linearGradient>
  <radialGradient id="gl${u}" cx=".3" cy=".2" r=".9"><stop offset="0" stop-color="#FFF7DE" stop-opacity=".35"/><stop offset="1" stop-color="#FFF7DE" stop-opacity="0"/></radialGradient>
</defs>
<rect width="400" height="300" fill="url(#gr${u})"/>
<rect width="400" height="300" fill="url(#gl${u})"/>
<g stroke="#E9F1E4" stroke-width="2" fill="none" opacity=".55">
  <path d="M-10 236 H410"/><ellipse cx="200" cy="236" rx="62" ry="17"/>
  <path d="M0 180 H96 V292"/><path d="M400 180 H304 V292"/>
</g>
<!-- 관중 -->
<g fill="#1E3A2A" opacity=".5">
  <path d="M0 62 C60 44 140 56 200 50 C270 43 340 56 400 48 L400 76 L0 76 Z"/>
</g>
<g fill="#D9C8A4" opacity=".5">
  ${Array.from({ length: 22 }, (_, i) => `<circle cx="${12 + i * 18}" cy="${58 + (i % 3) * 5}" r="2.4"/>`).join('')}
</g>
<!-- 골대 -->
<g stroke="#F2F6EC" stroke-width="2" fill="none" opacity=".7">
  <path d="M292 152 H384 V252"/><path d="M300 160 H376 V244"/>
  <g stroke-width=".9" opacity=".7">
    ${Array.from({ length: 6 }, (_, i) => `<path d="M${300 + i * 15} 160 V244"/>`).join('')}
    ${Array.from({ length: 5 }, (_, i) => `<path d="M300 ${172 + i * 16} H376"/>`).join('')}
  </g>
</g>
<!-- 점수판 -->
<g transform="translate(52 44)">
  <rect x="0" y="0" width="112" height="44" rx="6" fill="#16281F" stroke="#8AA395" stroke-width="1.4"/>
  <text x="56" y="31" text-anchor="middle" font-family="sans-serif" font-size="25" font-weight="800" fill="#F6EFDC" letter-spacing="6">2 – 0</text>
</g>
<!-- 공 -->
<g transform="translate(150 208) rotate(-12)">
  <circle r="34" fill="#F7F3E7" stroke="#CFC7B2" stroke-width="1.4"/>
  <path d="M0 -15 L14 -4 L9 13 L-9 13 L-14 -4 Z" fill="#26241F"/>
  <path d="M0 -34 L0 -15 M32 10 L9 13 M-32 10 L-9 13 M20 -27 L14 -4 M-20 -27 L-14 -4" stroke="#26241F" stroke-width="2"/>
  <path d="M-34 0 C-24 -8 -18 -4 -14 0 M34 0 C24 8 18 4 14 0" stroke="#CFC7B2" stroke-width="1.2" fill="none"/>
</g>
<!-- 잔디 -->
<g stroke="#315C42" stroke-width="2.6" stroke-linecap="round" opacity=".8">
  <path d="M60 300 C64 282 58 274 52 268"/><path d="M96 300 C92 284 98 276 104 270"/>
  <path d="M340 300 C344 284 338 276 332 270"/><path d="M376 300 C372 284 378 276 384 270"/>
</g>
<!-- 꽃가루 -->
<g opacity=".85">
  <rect x="118" y="86" width="6" height="3" rx="1" fill="#E3B75E" transform="rotate(24 121 88)"/>
  <rect x="238" y="70" width="5" height="3" rx="1" fill="#C0573A" transform="rotate(-30 240 71)"/>
  <rect x="276" y="112" width="5" height="3" rx="1" fill="#E3B75E" transform="rotate(50 278 113)"/>
</g>
</svg>`;
  }

  function illoChess(u) {
    return `<svg viewBox="0 0 400 300" preserveAspectRatio="xMidYMid slice" role="img" aria-label="산 위 체스판 그림">
<defs>
  <linearGradient id="dn${u}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#EFE7D6"/><stop offset=".55" stop-color="#E2D6C0"/><stop offset="1" stop-color="#CFC2A8"/></linearGradient>
  <linearGradient id="mt${u}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#B9C4C6"/><stop offset="1" stop-color="#7E8F93"/></linearGradient>
</defs>
<rect width="400" height="300" fill="url(#dn${u})"/>
<circle cx="318" cy="80" r="34" fill="#F2DCA8" opacity=".75"/>
<path d="M0 190 L58 106 L112 168 L162 96 L226 190 Z" fill="url(#mt${u})" opacity=".85"/>
<path d="M58 106 L82 138 L58 132 L40 150 Z" fill="#F4EFE3" opacity=".9"/>
<path d="M162 96 L186 128 L162 122 L142 140 Z" fill="#F4EFE3" opacity=".85"/>
<path d="M210 190 L272 118 L318 162 L358 128 L400 190 Z" fill="url(#mt${u})" opacity=".7"/>
<path d="M272 118 L292 144 L272 139 L256 154 Z" fill="#F4EFE3" opacity=".8"/>
<path d="M0 216 C80 202 160 220 240 214 C310 209 360 218 400 212 L400 300 L0 300Z" fill="#C3BDA8" opacity=".7"/>
<!-- 체스판 -->
<g transform="translate(200 246)">
  <path d="M-112 0 L-72 -46 L112 -46 L72 0 Z" fill="#F7F1E3" stroke="#B9A98C" stroke-width="1.2"/>
  <g>
    ${Array.from({ length: 8 }, (_, r) => Array.from({ length: 8 }, (_, c) => {
      const x0 = -112 + c * 23 + r * 5;
      const y0 = -r * 5.75;
      return (r + c) % 2 ? `<path d="M${x0} ${y0} l23 0 l-5 -5.75 l-23 0 Z" fill="#5C4A3A" opacity=".82"/>` : '';
    }).join('')).join('')}
  </g>
  <g stroke="#9C8B70" stroke-width="1">
    <path d="M-112 0 L112 0"/><path d="M-72 -46 L72 -46"/>
  </g>
</g>
<!-- 킹 -->
<g transform="translate(196 214)">
  <path d="M-11 0 h22 l-3 -9 h-16 z" fill="#F8F3E7" stroke="#9B8E76" stroke-width="1"/>
  <path d="M-8 -9 C-10 -18 -9 -26 -5 -30 C-2 -33 2 -33 5 -30 C9 -26 10 -18 8 -9 Z" fill="#F8F3E7" stroke="#9B8E76" stroke-width="1"/>
  <path d="M-7 -30 h14" stroke="#9B8E76" stroke-width="1.6"/>
  <circle cx="0" cy="-34" r="3.4" fill="#F8F3E7" stroke="#9B8E76" stroke-width="1"/>
  <path d="M-3 -26 h6 M-4 -21 h8" stroke="#C9BCA2" stroke-width="1"/>
</g>
<!-- 깃발 -->
<g transform="translate(58 106)">
  <path d="M0 0 V30" stroke="#6B5A44" stroke-width="2"/>
  <path d="M2 2 L26 8 L2 14 Z" fill="#A83B24"/>
</g>
<!-- 바람 -->
<g stroke="#B7AC95" stroke-width="1.4" fill="none" opacity=".7">
  <path d="M96 78 C120 72 138 78 158 74"/><path d="M84 92 C104 88 118 92 132 89"/>
</g>
</svg>`;
  }

  /* 공룡 — 티라노사우루스 */
  function illoDino(u) {
    const teeth = [104, 113, 122, 131, 140, 149]
      .map((x) => `<path d="M${x} 135 l4.6 0 l-2.3 5.4 Z" fill="#FBF6E8"/>`).join('');

    const spikes = [[224, 157], [243, 160], [261, 164]]
      .map(([x, y]) => `<path d="M${x} ${y} l5.5 -11 l5.5 11 Z" fill="#55632F"/>`).join('');

    return `<svg viewBox="0 0 400 300" preserveAspectRatio="xMidYMid slice" role="img" aria-label="들판에 서 있는 티라노사우루스 그림">
<defs>
  <linearGradient id="dsky${u}" x1="0" y1="0" x2="0" y2="1">
    <stop offset="0" stop-color="#F9EED8"/><stop offset=".55" stop-color="#F1E3C4"/><stop offset="1" stop-color="#E4D5B0"/>
  </linearGradient>
  <linearGradient id="dskin${u}" gradientUnits="userSpaceOnUse" x1="150" y1="80" x2="290" y2="230">
    <stop offset="0" stop-color="#87955C"/><stop offset=".5" stop-color="#6D7B44"/><stop offset="1" stop-color="#4F5C30"/>
  </linearGradient>
  <linearGradient id="dbelly${u}" gradientUnits="userSpaceOnUse" x1="0" y1="196" x2="0" y2="236">
    <stop offset="0" stop-color="#E0D7AC"/><stop offset="1" stop-color="#C6B983"/>
  </linearGradient>
  <radialGradient id="dsun${u}" cx=".5" cy=".5" r=".5">
    <stop offset="0" stop-color="#FFF9E6"/><stop offset=".55" stop-color="#F8E5B6"/><stop offset="1" stop-color="#F8E5B6" stop-opacity="0"/>
  </radialGradient>
</defs>
<rect width="400" height="300" fill="url(#dsky${u})"/>
<circle cx="314" cy="72" r="74" fill="url(#dsun${u})"/>
<circle cx="314" cy="72" r="24" fill="#F6E0AB" opacity=".7"/>
<path d="M0 198 C70 180 140 198 208 192 C278 186 340 200 400 187 L400 300 L0 300Z" fill="#D2D8AE" opacity=".55"/>
<path d="M0 220 C80 208 150 224 226 218 C300 212 352 222 400 216 L400 300 L0 300Z" fill="#BFC694" opacity=".8"/>
<path d="M0 234 C90 227 170 239 250 235 C320 231 360 237 400 233 L400 300 L0 300Z" fill="#ACB482"/>

<g transform="translate(0 -14)">
<ellipse cx="212" cy="252" rx="92" ry="8" fill="#8B9064" opacity=".3"/>

<!-- 꼬리 -->
<path d="M252 150 C290 144 314 132 330 122 C336 119 340 129 332 137 C312 155 292 174 270 192 Z" fill="url(#dskin${u})"/>
<g stroke="#55632F" stroke-width="1" opacity=".45" fill="none">
  <path d="M282 166 l3 7"/><path d="M302 156 l3 7"/><path d="M320 144 l3 6"/>
</g>
<path d="M252 150 C290 144 314 132 330 122 C336 119 340 129 332 137 C312 155 292 174 270 192" fill="none" stroke="#39401F" stroke-width="1.2" stroke-linejoin="round"/>

<!-- 먼 쪽 다리 -->
<path d="M232 196 C242 210 246 224 244 238 L262 238 C264 222 258 208 250 194 Z" fill="#4A5628"/>
<path d="M238 236 C232 242 233 249 238 251 L270 251 C276 247 275 239 269 235 Z" fill="#4A5628"/>
<path d="M232 196 C242 210 246 224 244 238 L262 238 C264 222 258 208 250 194" fill="none" stroke="#39401F" stroke-width="1.1"/>
<path d="M238 236 C232 242 233 249 238 251 L270 251 C276 247 275 239 269 235" fill="none" stroke="#39401F" stroke-width="1.1"/>
<g stroke="#39401F" stroke-width="1" opacity=".5"><path d="M252 251 v-8"/><path d="M261 251 v-9"/></g>

<!-- 몸통 (목까지 한 붓) -->
<path d="M270 168 C250 160 226 156 206 158 C198 150 192 138 190 126 C189 116 184 112 178 116 C170 122 160 138 156 156 C150 172 152 186 160 196 C174 226 226 232 252 212 C266 200 272 186 270 168 Z" fill="url(#dskin${u})" stroke="#39401F" stroke-width="1.4" stroke-linejoin="round"/>
<path d="M162 196 C180 220 232 224 252 200 C256 216 240 228 214 230 C188 232 168 216 162 196 Z" fill="url(#dbelly${u})" opacity=".92"/>
${spikes}

<!-- 가까운 쪽 다리 -->
<path d="M196 196 C206 210 210 224 208 240 L228 240 C230 224 224 208 216 194 Z" fill="url(#dskin${u})" stroke="#39401F" stroke-width="1.3" stroke-linejoin="round"/>
<path d="M202 238 C196 244 197 251 202 253 L236 253 C242 249 241 240 235 237 Z" fill="url(#dskin${u})" stroke="#39401F" stroke-width="1.3" stroke-linejoin="round"/>
<g stroke="#39401F" stroke-width="1" opacity=".5"><path d="M214 253 v-9"/><path d="M224 253 v-10"/><path d="M233 253 v-8"/></g>

<!-- 작은 앞다리 -->
<path d="M172 180 C160 184 153 192 154 200" fill="none" stroke="#55632F" stroke-width="8" stroke-linecap="round"/>
<path d="M152 198 l-4 6 M157 200 l-1 7" stroke="#39401F" stroke-width="1.6" stroke-linecap="round"/>

<!-- 머리 -->
<g transform="translate(6 -16)">
  <path d="M102 134 L152 132 C162 132 168 139 164 146 C160 154 146 158 126 156 C112 154 100 146 102 134 Z" fill="#5B6836" stroke="#39401F" stroke-width="1.3" stroke-linejoin="round"/>
  ${teeth}
  <path d="M158 82 C176 88 184 104 178 120 C174 132 162 140 148 141 L108 144 C94 145 86 138 86 128 C86 118 94 112 106 111 L132 109 C136 94 146 84 158 82 Z" fill="url(#dskin${u})" stroke="#39401F" stroke-width="1.4" stroke-linejoin="round"/>
  <ellipse cx="94" cy="120" rx="3" ry="2.2" fill="#39401F" opacity=".7"/>
  <circle cx="150" cy="106" r="6.2" fill="#FBF7EA" stroke="#39401F" stroke-width="1.1"/>
  <circle cx="151.4" cy="106" r="3" fill="#2C2A1B"/>
  <circle cx="152.6" cy="104.6" r="1" fill="#FFFDF6"/>
  <path d="M137 96 C145 92 155 94 161 100" fill="none" stroke="#39401F" stroke-width="2.4" stroke-linecap="round"/>
  <path d="M108 144 C126 150 146 148 158 141" fill="none" stroke="#39401F" stroke-width="1" opacity=".45"/>
</g>

<!-- 영화 촬영판 -->
<g transform="translate(64 196) rotate(-8)">
  <rect x="0" y="14" width="66" height="45" rx="4" fill="#3B342B" stroke="#2A241D" stroke-width="1.2"/>
  <rect x="0" y="2" width="66" height="14" rx="3" fill="#3B342B" stroke="#2A241D" stroke-width="1.2"/>
  <g fill="#F6EFDC">
    <path d="M4 3 l10 0 l-4 12 l-10 0 Z"/><path d="M24 3 l10 0 l-4 12 l-10 0 Z"/>
    <path d="M44 3 l10 0 l-4 12 l-10 0 Z"/><path d="M60 3 l6 0 l-4 12 l-6 0 Z"/>
  </g>
  <circle cx="33" cy="16" r="2.4" fill="#8E8676"/>
  <g stroke="#8E8676" stroke-width="2" stroke-linecap="round" opacity=".75">
    <path d="M10 32 H56"/><path d="M10 42 H56"/><path d="M10 52 H36"/>
  </g>
</g>
</g>

<!-- 앞쪽 풀 -->
<g stroke="#8B9460" stroke-width="2.6" stroke-linecap="round" fill="none" opacity=".9">
  <path d="M30 296 C34 278 26 268 20 260"/><path d="M46 296 C42 280 50 270 56 264"/>
  <path d="M348 294 C352 278 346 268 340 260"/><path d="M366 294 C362 280 370 272 376 266"/>
</g>
</svg>`;
  }

  /* 나무늘보 */
  function illoSloth(u) {
    const stars = [
      [40, 118, 1.6], [78, 176, 1.2], [110, 62, 1.3], [148, 214, 1.1], [190, 40, 1.5],
      [252, 196, 1.2], [286, 112, 1.4], [326, 62, 1.1], [370, 148, 1.5], [60, 240, 1.1], [368, 96, 1.2]
    ].map(([x, y, r]) => `<circle cx="${x}" cy="${y}" r="${r}" fill="#F3E8C8" opacity=".75"/>`).join('');

    return `<svg viewBox="0 0 400 300" preserveAspectRatio="xMidYMid slice" role="img" aria-label="나뭇가지에 매달린 나무늘보와 별이 빛나는 밤 그림">
<defs>
  <linearGradient id="nsky${u}" x1="0" y1="0" x2="0" y2="1">
    <stop offset="0" stop-color="#2A4E56"/><stop offset=".55" stop-color="#1E3941"/><stop offset="1" stop-color="#152A31"/>
  </linearGradient>
  <linearGradient id="fur${u}" x1=".3" y1="0" x2=".7" y2="1">
    <stop offset="0" stop-color="#B09669"/><stop offset=".55" stop-color="#8F7551"/><stop offset="1" stop-color="#6E583A"/>
  </linearGradient>
  <linearGradient id="face${u}" x1="0" y1="0" x2="0" y2="1">
    <stop offset="0" stop-color="#EADABB"/><stop offset="1" stop-color="#D4BE9A"/>
  </linearGradient>
  <linearGradient id="br${u}" x1="0" y1="0" x2="0" y2="1">
    <stop offset="0" stop-color="#6E5738"/><stop offset="1" stop-color="#4A3926"/>
  </linearGradient>
</defs>
<rect width="400" height="300" fill="url(#nsky${u})"/>
${stars}
<circle cx="140" cy="34" r="1.8" fill="#F3E8C8" opacity=".9"/>
<!-- 달 -->
<circle cx="62" cy="48" r="19" fill="#F4E9C6" opacity=".92"/>
<circle cx="71" cy="42" r="17" fill="#22424B"/>
<!-- 화성 -->
<circle cx="346" cy="232" r="25" fill="#B4552F" opacity=".6"/>
<circle cx="346" cy="232" r="25" fill="none" stroke="#D98A5E" stroke-width="1" opacity=".35"/>
<circle cx="338" cy="225" r="6" fill="#8E3F22" opacity=".45"/>
<circle cx="352" cy="241" r="4" fill="#8E3F22" opacity=".4"/>

<!-- 가지 -->
<path d="M-12 64 C70 50 140 64 210 56 C280 48 340 60 412 52 L412 88 C340 96 280 84 210 92 C140 100 70 86 -12 100 Z" fill="url(#br${u})"/>
<g stroke="#5C4830" stroke-width="1.2" opacity=".55" fill="none">
  <path d="M20 78 C90 68 160 80 230 72"/><path d="M240 70 C300 64 350 72 400 66"/>
</g>
<g fill="#3F5C4A" opacity=".9">
  <ellipse cx="60" cy="104" rx="11" ry="5.5" transform="rotate(28 60 104)"/>
  <ellipse cx="330" cy="100" rx="12" ry="6" transform="rotate(-24 330 100)"/>
  <ellipse cx="366" cy="112" rx="9" ry="4.6" transform="rotate(16 366 112)"/>
</g>

<!-- 앞다리 -->
<g stroke="url(#fur${u})" stroke-width="17" stroke-linecap="round" fill="none">
  <path d="M170 132 C160 114 157 98 159 84"/>
  <path d="M234 130 C246 112 249 98 247 84"/>
</g>
<g stroke="#4E3C28" stroke-width="2.4" stroke-linecap="round" fill="none">
  <path d="M151 74 C156 68 160 68 162 72"/><path d="M158 74 C163 68 167 68 169 72"/><path d="M165 76 C170 70 174 70 176 74"/>
  <path d="M240 74 C245 68 249 68 251 72"/><path d="M247 76 C252 70 256 70 258 74"/><path d="M254 78 C259 72 263 72 265 76"/>
</g>

<!-- 몸통 -->
<ellipse cx="200" cy="180" rx="58" ry="55" fill="url(#fur${u})" stroke="#4E3C28" stroke-width="1.4"/>
<g stroke="#6E583A" stroke-width="1.1" opacity=".45" fill="none">
  <path d="M158 194 C164 202 164 214 160 222"/><path d="M176 214 C182 220 182 230 178 236"/>
  <path d="M240 194 C234 202 234 214 238 222"/><path d="M222 216 C216 222 216 230 220 236"/>
</g>

<!-- 뒷다리 -->
<g stroke="url(#fur${u})" stroke-width="15" stroke-linecap="round" fill="none">
  <path d="M178 228 C170 244 172 254 180 260"/>
  <path d="M222 228 C230 244 228 254 220 260"/>
</g>
<g stroke="#4E3C28" stroke-width="2.2" stroke-linecap="round" fill="none">
  <path d="M176 256 C172 262 176 266 181 264"/><path d="M183 258 C179 264 183 268 188 266"/>
  <path d="M224 256 C228 262 224 266 219 264"/><path d="M217 258 C221 264 217 268 212 266"/>
</g>

<!-- 머리 -->
<circle cx="200" cy="152" r="43" fill="url(#fur${u})" stroke="#4E3C28" stroke-width="1.4"/>
<ellipse cx="200" cy="157" rx="31" ry="28" fill="url(#face${u})"/>
<g fill="#6B543A" opacity=".9">
  <ellipse cx="185" cy="150" rx="12.5" ry="10.5" transform="rotate(14 185 150)"/>
  <ellipse cx="215" cy="150" rx="12.5" ry="10.5" transform="rotate(-14 215 150)"/>
</g>
<g stroke="#2E2417" stroke-width="2.4" stroke-linecap="round" fill="none">
  <path d="M178 151 q7 6 14 0"/><path d="M208 151 q7 6 14 0"/>
</g>
<ellipse cx="200" cy="162" rx="5.6" ry="4.4" fill="#4A3826"/>
<path d="M192 173 q8 7 16 0" stroke="#6B4B36" stroke-width="2" fill="none" stroke-linecap="round"/>
<g fill="#C9886A" opacity=".3">
  <ellipse cx="170" cy="168" rx="7.5" ry="5"/><ellipse cx="230" cy="168" rx="7.5" ry="5"/>
</g>

<!-- 잠자는 표시 -->
<path d="M268 120 h13 l-13 12 h13" stroke="#EFE3C4" stroke-width="2" fill="none" opacity=".55" stroke-linejoin="round"/>
<path d="M288 102 h9 l-9 8 h9" stroke="#EFE3C4" stroke-width="1.7" fill="none" opacity=".4" stroke-linejoin="round"/>
</svg>`;
  }
  /* 줄 서기 · 패스트패스 */
  function illoFastpass(u) {
    const person = (x, shirt, hair) => `<g transform="translate(${x} 228)">
  <ellipse cx="0" cy="5" rx="18" ry="4" fill="#8B7A5A" opacity=".16"/>
  <path d="M-6 2 V-26 M6 2 V-26" stroke="#5B4A35" stroke-width="7.2" stroke-linecap="round"/>
  <path d="M-6 3 h-10 M6 3 h10" stroke="#4A3B2B" stroke-width="6.6" stroke-linecap="round"/>
  <rect x="-15" y="-70" width="30" height="46" rx="12" fill="${shirt}" stroke="#6B5740" stroke-width="1.3"/>
  <path d="M-14 -63 C-19 -55 -21 -46 -20.5 -40" stroke="${shirt}" stroke-width="7.6" stroke-linecap="round" fill="none"/>
  <path d="M14 -63 C19 -55 21 -46 20.5 -40" stroke="${shirt}" stroke-width="7.6" stroke-linecap="round" fill="none"/>
  <circle cx="-20.5" cy="-38" r="4.6" fill="#F3CFA8" stroke="#6B5740" stroke-width="1"/>
  <circle cx="20.5" cy="-38" r="4.6" fill="#F3CFA8" stroke="#6B5740" stroke-width="1"/>
  <circle cx="0" cy="-86" r="14" fill="#F3CFA8" stroke="#6B5740" stroke-width="1.3"/>
  <path d="M-13.6 -88 C-13.2 -101 12 -103 13.6 -88 C9.5 -95.5 -8.5 -95.5 -13.6 -88 Z" fill="${hair}"/>
  <circle cx="-4.4" cy="-87" r="1.8" fill="#3A2E22"/>
  <circle cx="4.4" cy="-87" r="1.8" fill="#3A2E22"/>
  <path d="M-3.6 -80.4 q3.6 3.2 7.2 0" stroke="#9A7551" stroke-width="1.7" fill="none" stroke-linecap="round"/>
</g>`;

    const stripes = [0, 30, 60, 90, 120, 150]
      .map((d) => `<path d="M${236 + d} 66 h15 v15 h-15 Z" fill="#FDF4E1"/>`).join('');
    const scallops = [0, 16, 32, 48, 64, 80, 96, 112, 128, 144, 160]
      .map((d) => `<circle cx="${236 + d}" cy="88" r="8" fill="#C0563A"/>`).join('');

    return `<svg viewBox="0 0 400 300" preserveAspectRatio="xMidYMid slice" role="img" aria-label="줄을 서서 기다리는 사람들 옆으로 표를 든 사람이 먼저 가게로 들어가는 그림">
<defs>
  <linearGradient id="fsky${u}" x1="0" y1="0" x2="0" y2="1">
    <stop offset="0" stop-color="#FDF6E8"/><stop offset=".55" stop-color="#F8EBD3"/><stop offset="1" stop-color="#EFDDBC"/>
  </linearGradient>
  <linearGradient id="fwall${u}" x1="0" y1="0" x2="0" y2="1">
    <stop offset="0" stop-color="#F5DEB6"/><stop offset="1" stop-color="#EBD1A5"/>
  </linearGradient>
  <linearGradient id="fdoor${u}" x1="0" y1="0" x2="0" y2="1">
    <stop offset="0" stop-color="#8A6A45"/><stop offset="1" stop-color="#493724"/>
  </linearGradient>
  <radialGradient id="fglow${u}" cx=".5" cy=".5" r=".5">
    <stop offset="0" stop-color="#FFDF9E" stop-opacity=".9"/><stop offset="1" stop-color="#FFDF9E" stop-opacity="0"/>
  </radialGradient>
  <clipPath id="fsc${u}"><rect x="228" y="88" width="184" height="16"/></clipPath>
</defs>
<rect width="400" height="300" fill="url(#fsky${u})"/>

<!-- 건너편 집들 -->
<g fill="#EAD8B9" opacity=".9">
  <rect x="0" y="150" width="46" height="78"/><rect x="48" y="176" width="44" height="52"/>
</g>
<g fill="#FAEFD6" opacity=".85">
  <rect x="9" y="164" width="12" height="14" rx="2"/><rect x="27" y="164" width="12" height="14" rx="2"/>
  <rect x="60" y="188" width="11" height="12" rx="2"/>
</g>

<!-- 바닥 -->
<path d="M0 228 H400 V300 H0 Z" fill="#E4D3B2"/>
<path d="M0 228 H400" stroke="#C6B08C" stroke-width="1.8"/>
<path d="M12 246 H204" stroke="#CDB996" stroke-width="2.6" stroke-dasharray="9 10" stroke-linecap="round"/>

<!-- 가게 -->
<g>
  <rect x="236" y="92" width="168" height="136" fill="url(#fwall${u})" stroke="#8B7351" stroke-width="1.8"/>
  <rect x="236" y="214" width="168" height="14" fill="#E4CCA4"/>
  <path d="M228 66 H412 V88 H228 Z" fill="#C0563A"/>
  ${stripes}
  <g clip-path="url(#fsc${u})">${scallops}</g>
  <!-- 표 안내판 -->
  <g transform="translate(242 112) rotate(-3)">
    <rect x="0" y="0" width="48" height="28" rx="4" fill="#F7E3B6" stroke="#8C6A45" stroke-width="1.4"/>
    <path d="M7 9 H29 M7 16 H38 M7 23 H22" stroke="#8C6A45" stroke-width="2.2" stroke-linecap="round" opacity=".55"/>
    <path d="M42 16 l-6 -6 v12 Z" fill="#B07A23"/>
  </g>
  <!-- 문 -->
  <path d="M296 228 V158 a28 28 0 0 1 56 0 V228 Z" fill="url(#fdoor${u})" stroke="#3E2F1F" stroke-width="1.6"/>
  <ellipse cx="324" cy="196" rx="24" ry="32" fill="url(#fglow${u})"/>
  <path d="M296 228 V158 a28 28 0 0 1 56 0 V228" fill="none" stroke="#F8E2AB" stroke-width="2.6" opacity=".6"/>
  <circle cx="344" cy="198" r="3.2" fill="#F1D28C" stroke="#3E2F1F" stroke-width=".9"/>
  <rect x="288" y="228" width="72" height="10" rx="3" fill="#E0CBA6" stroke="#B59B74" stroke-width="1.1"/>
  <!-- 창 -->
  <rect x="364" y="142" width="28" height="30" rx="3" fill="#FDF5DF" stroke="#8B7351" stroke-width="1.4"/>
  <path d="M378 142 V172 M364 157 H392" stroke="#8B7351" stroke-width="1.2"/>
  <!-- 화분 -->
  <g transform="translate(382 228)">
    <path d="M-11 -14 h22 l-3 14 h-16 Z" fill="#C4703A" stroke="#8B4A22" stroke-width="1.2"/>
    <path d="M0 -14 C-2 -24 -8 -28 -12 -30 M0 -14 C2 -25 8 -29 13 -31 M0 -15 C0 -24 1 -28 0 -32" stroke="#6E8A4E" stroke-width="2.6" fill="none" stroke-linecap="round"/>
  </g>
</g>

<!-- 시계 -->
<g transform="translate(152 88)">
  <circle r="21" fill="#FFFDF6" stroke="#8C6A45" stroke-width="1.8"/>
  <circle r="21" fill="none" stroke="#E3C98F" stroke-width="2.4" opacity=".7"/>
  <path d="M0 -13 V0 H10" stroke="#C0563A" stroke-width="2.8" fill="none" stroke-linecap="round"/>
  <circle r="2" fill="#8C6A45"/>
</g>
<g fill="#B07A23" opacity=".95">
  <path d="M186 66 l3 6.4 6.4 3 -6.4 3 -3 6.4 -3 -6.4 -6.4 -3 6.4 -3 Z"/>
</g>
<g fill="#C0563A" opacity=".7">
  <path d="M108 132 l2.4 5 5 2.4 -5 2.4 -2.4 5 -2.4 -5 -5 -2.4 5 -2.4 Z"/>
</g>

<!-- 줄 서서 기다리는 사람들 -->
${person(34, '#7E8C63', '#4A3A2C')}
${person(86, '#B07A23', '#3E2F22')}
${person(138, '#6B7F96', '#5A4433')}
${person(190, '#A8674A', '#3B2D21')}

<!-- 표를 들고 먼저 가는 사람 -->
<g transform="translate(264 228)">
  <ellipse cx="0" cy="5" rx="19" ry="4.4" fill="#8B7A5A" opacity=".16"/>
  <path d="M-6 2 V-26 M8 2 L12 -24" stroke="#5B4A35" stroke-width="7.2" stroke-linecap="round"/>
  <path d="M-6 3 h-10 M13 3 h9" stroke="#4A3B2B" stroke-width="6.6" stroke-linecap="round"/>
  <rect x="-15" y="-70" width="30" height="46" rx="12" fill="#C0563A" stroke="#6B5740" stroke-width="1.3"/>
  <path d="M-14 -63 C-19 -55 -21 -46 -20.5 -40" stroke="#C0563A" stroke-width="7.6" stroke-linecap="round" fill="none"/>
  <path d="M14 -63 C21 -76 26 -92 28 -98" stroke="#C0563A" stroke-width="7.6" stroke-linecap="round" fill="none"/>
  <circle cx="-20.5" cy="-38" r="4.6" fill="#F3CFA8" stroke="#6B5740" stroke-width="1"/>
  <circle cx="28.5" cy="-100" r="5" fill="#F3CFA8" stroke="#6B5740" stroke-width="1"/>
  <circle cx="0" cy="-86" r="14" fill="#F3CFA8" stroke="#6B5740" stroke-width="1.3"/>
  <path d="M-13.6 -88 C-13.2 -101 12 -103 13.6 -88 C9.5 -95.5 -8.5 -95.5 -13.6 -88 Z" fill="#4A3A2C"/>
  <circle cx="-4.4" cy="-87" r="1.8" fill="#3A2E22"/>
  <circle cx="4.4" cy="-87" r="1.8" fill="#3A2E22"/>
  <path d="M-4.6 -79.6 q4.6 4 9.2 -0.6" stroke="#9A7551" stroke-width="1.8" fill="none" stroke-linecap="round"/>
  <!-- 표 -->
  <g transform="translate(14 -126) rotate(-12)">
    <rect x="0" y="0" width="48" height="30" rx="4" fill="#FFFCF2" stroke="#8C6A45" stroke-width="1.6"/>
    <path d="M7 9 H28 M7 16 H40 M7 23 H24" stroke="#C0563A" stroke-width="2.2" stroke-linecap="round" opacity=".85"/>
    <path d="M42 16 l-6 -6 v12 Z" fill="#B07A23"/>
  </g>
  <!-- 빨리 가는 표시 -->
  <g stroke="#C0563A" stroke-width="2.8" stroke-linecap="round" fill="none" opacity=".4">
    <path d="M-28 -34 C-46 -40 -58 -36 -66 -28"/>
    <path d="M-26 -20 C-42 -23 -52 -18 -58 -10"/>
  </g>
</g>
</svg>`;
  }

  /* 함께 든 금메달 */
  function illoTeamwork(u) {
    const player = (x, shirt, hair) => `<g transform="translate(${x} 254)">
  <ellipse cx="0" cy="5" rx="20" ry="4.6" fill="#9A7E58" opacity=".16"/>
  <path d="M-7 2 V-24 M7 2 V-24" stroke="#4E4030" stroke-width="7.6" stroke-linecap="round"/>
  <path d="M-7 3 h-10 M7 3 h10" stroke="#4E4030" stroke-width="7" stroke-linecap="round"/>
  <rect x="-16" y="-70" width="32" height="46" rx="13" fill="${shirt}" stroke="#5A4A36" stroke-width="1.4"/>
  <path d="M-15 -62 C-26 -72 -32 -84 -34 -90" stroke="${shirt}" stroke-width="8" stroke-linecap="round" fill="none"/>
  <path d="M15 -62 C26 -72 32 -84 34 -90" stroke="${shirt}" stroke-width="8" stroke-linecap="round" fill="none"/>
  <circle cx="-35" cy="-91" r="5.4" fill="#F3CFA8" stroke="#5A4A36" stroke-width="1.1"/>
  <circle cx="35" cy="-91" r="5.4" fill="#F3CFA8" stroke="#5A4A36" stroke-width="1.1"/>
  <circle cx="0" cy="-89" r="14.4" fill="#F3CFA8" stroke="#5A4A36" stroke-width="1.4"/>
  <path d="M-14 -91 C-13.6 -104 12.4 -106 14 -91 C9.8 -98.6 -8.8 -98.6 -14 -91 Z" fill="${hair}"/>
  <circle cx="-4.6" cy="-90" r="1.9" fill="#3A2E22"/>
  <circle cx="4.6" cy="-90" r="1.9" fill="#3A2E22"/>
  <path d="M-3.8 -83 q3.8 3.4 7.6 0" stroke="#9A7551" stroke-width="1.8" fill="none" stroke-linecap="round"/>
</g>`;

    const confetti = [
      [36, 54, '#C0563A', 18], [70, 116, '#B07A23', -24], [124, 40, '#3C6B4E', 40],
      [276, 46, '#C0563A', -12], [320, 100, '#3C6B4E', 26], [360, 60, '#B07A23', -32],
      [22, 128, '#6B7F96', 14], [378, 140, '#C0563A', 36], [200, 28, '#B07A23', 8],
      [156, 62, '#6B7F96', -18], [250, 74, '#B07A23', 22]
    ].map(([x, y, c, r]) => `<rect x="${x}" y="${y}" width="6" height="9" rx="1.6" fill="${c}" opacity=".72" transform="rotate(${r} ${x} ${y})"/>`).join('');

    const rays = Array.from({ length: 14 }, (_, i) => {
      const a = (i * (360 / 14)) * Math.PI / 180;
      const x1 = 200 + Math.cos(a) * 32, y1 = 100 + Math.sin(a) * 32;
      const x2 = 200 + Math.cos(a) * 50, y2 = 100 + Math.sin(a) * 50;
      return `<path d="M${x1.toFixed(1)} ${y1.toFixed(1)} L${x2.toFixed(1)} ${y2.toFixed(1)}" stroke="#C9922E" stroke-width="2.2" stroke-linecap="round" opacity=".45"/>`;
    }).join('');

    return `<svg viewBox="0 0 400 300" preserveAspectRatio="xMidYMid slice" role="img" aria-label="선수들이 손을 맞잡고 금메달을 함께 들어 올리는 그림">
<defs>
  <linearGradient id="tsky${u}" x1="0" y1="0" x2="0" y2="1">
    <stop offset="0" stop-color="#FEF5E3"/><stop offset=".5" stop-color="#FAE6C4"/><stop offset="1" stop-color="#F1D4AB"/>
  </linearGradient>
  <radialGradient id="tglow${u}" cx=".5" cy=".5" r=".5">
    <stop offset="0" stop-color="#FFF6DC" stop-opacity=".95"/><stop offset="1" stop-color="#FFF6DC" stop-opacity="0"/>
  </radialGradient>
  <linearGradient id="tgold${u}" x1=".2" y1="0" x2=".8" y2="1">
    <stop offset="0" stop-color="#F8E29A"/><stop offset=".45" stop-color="#DFAC3D"/><stop offset="1" stop-color="#B9801F"/>
  </linearGradient>
</defs>
<rect width="400" height="300" fill="url(#tsky${u})"/>
<circle cx="200" cy="150" r="150" fill="url(#tglow${u})"/>
${confetti}
<path d="M0 244 C70 234 140 250 214 244 C288 238 348 248 400 242 V300 H0 Z" fill="#EBD6B2"/>
<path d="M0 262 C84 256 168 268 250 262 C322 257 366 264 400 259 V300 H0 Z" fill="#DFC7A2"/>

<!-- 메달 빛 -->
${rays}
<!-- 메달 -->
<g transform="translate(200 100)">
  <circle r="26" fill="url(#tgold${u})" stroke="#93670F" stroke-width="1.8"/>
  <circle r="19.6" fill="none" stroke="#FFF0C0" stroke-width="1.8" opacity=".8"/>
  <path d="M0 -12.6 L3.9 -3.8 L13.4 -3.4 L5.9 2.7 L8.4 11.9 L0 6.4 L-8.4 11.9 L-5.9 2.7 L-13.4 -3.4 L-3.9 -3.8 Z" fill="#FFF3CE" stroke="#A87A20" stroke-width="1.1"/>
  <circle cx="-9.2" cy="-10.6" r="3.2" fill="#FFF7DC" opacity=".85"/>
</g>

<!-- 선수들 -->
${player(92, '#3C6B4E', '#3A2D22')}
${player(146, '#B07A23', '#4A382A')}
${player(254, '#2F5D8A', '#3B2D21')}
${player(308, '#A8674A', '#4C3A2B')}

<!-- 가운데서 메달을 들어 올린 선수 -->
<g transform="translate(200 254)">
  <ellipse cx="0" cy="5" rx="20" ry="4.6" fill="#9A7E58" opacity=".16"/>
  <path d="M-7.5 2 V-24 M7.5 2 V-24" stroke="#4E4030" stroke-width="7.8" stroke-linecap="round"/>
  <path d="M-7.5 3 h-10 M7.5 3 h10" stroke="#4E4030" stroke-width="7" stroke-linecap="round"/>
  <rect x="-17" y="-70" width="34" height="46" rx="13" fill="#C0563A" stroke="#5A4A36" stroke-width="1.4"/>
  <path d="M-16 -64 C-16 -82 -14 -96 -12 -108" stroke="#C0563A" stroke-width="8" stroke-linecap="round" fill="none"/>
  <path d="M16 -64 C16 -82 14 -96 12 -108" stroke="#C0563A" stroke-width="8" stroke-linecap="round" fill="none"/>
  <circle cx="-12" cy="-110" r="6.2" fill="#F3CFA8" stroke="#5A4A36" stroke-width="1.1"/>
  <circle cx="12" cy="-110" r="6.2" fill="#F3CFA8" stroke="#5A4A36" stroke-width="1.1"/>
  <circle cx="0" cy="-89" r="14.4" fill="#F3CFA8" stroke="#5A4A36" stroke-width="1.4"/>
  <path d="M-14 -91 C-13.6 -104 12.4 -106 14 -91 C9.8 -98.6 -8.8 -98.6 -14 -91 Z" fill="#3A2D22"/>
  <circle cx="-4.6" cy="-90" r="1.9" fill="#3A2E22"/>
  <circle cx="4.6" cy="-90" r="1.9" fill="#3A2E22"/>
  <path d="M-5 -82 q5 4.4 10 -0.6" stroke="#9A7551" stroke-width="1.8" fill="none" stroke-linecap="round"/>
</g>
<!-- 메달 리본 -->
<path d="M194 120 C192 128 190 132 188 136" stroke="#B23B2A" stroke-width="5" fill="none" stroke-linecap="round"/>
<path d="M206 120 C208 128 210 132 212 136" stroke="#8E2E21" stroke-width="5" fill="none" stroke-linecap="round"/>
</svg>`;
  }

  /* 뉴욕 풍선 퍼레이드 */
  function illoParade(u) {
    const building = (x, y, w, h, cols, rows) => {
      let out = `<g><rect x="${x}" y="${y}" width="${w}" height="${h}" fill="#CDAF90" stroke="#B08F6E" stroke-width="1"/>
  <rect x="${x - 3}" y="${y - 6}" width="${w + 6}" height="7" fill="#BFA07F"/>`;
      for (let c = 0; c < cols; c++) for (let r = 0; r < rows; r++) {
        out += `<rect x="${x + 8 + c * 14}" y="${y + 10 + r * 16}" width="8" height="10" rx="1.6" fill="#F8E5C0" opacity=".85"/>`;
      }
      return out + '</g>';
    };

    const palm = (x, y) => `<g transform="translate(${x} ${y})">
  <path d="M0 0 V-16" stroke="#8B7351" stroke-width="2.2" stroke-linecap="round"/>
  <circle r="4.6" fill="#6E8A4E"/></g>`;

    const fan = (x, y, r, shirt, hair, arm) => `<g transform="translate(${x} ${y})">
  <path d="M${-r * 1.55} 0 C${-r * 1.55} ${-r * 0.95} ${r * 1.55} ${-r * 0.95} ${r * 1.55} 0 Z" fill="${shirt}" stroke="#7A5E42" stroke-width="1"/>
  <circle cy="${-r * 1.95}" r="${r}" fill="#F1CEA7" stroke="#8B6B4A" stroke-width="1"/>
  <path d="M${-r * 0.98} ${-r * 2.25} C${-r * 0.66} ${-r * 2.95} ${r * 0.66} ${-r * 2.95} ${r * 0.98} ${-r * 2.25} C${r * 0.45} ${-r * 2.55} ${-r * 0.45} ${-r * 2.55} ${-r * 0.98} ${-r * 2.25} Z" fill="${hair}"/>
  <circle cx="${-r * 0.34}" cy="${-r * 2}" r="1.15" fill="#3A2E22"/>
  <circle cx="${r * 0.34}" cy="${-r * 2}" r="1.15" fill="#3A2E22"/>
  ${arm ? `<path d="M${-r * 1.4} ${-r * 0.5} C${-r * 2} ${-r * 1.3} ${-r * 2.1} ${-r * 1.8} ${-r * 2} ${-r * 2.2}" stroke="${shirt}" stroke-width="${r * 0.55}" stroke-linecap="round" fill="none"/><circle cx="${-r * 2}" cy="${-r * 2.3}" r="${r * 0.42}" fill="#F1CEA7" stroke="#8B6B4A" stroke-width=".8"/><path d="M${-r * 2} ${-r * 2.3} l${-r * 0.3} ${-r * 0.85} l${-r * 0.75} ${r * 0.25} Z" fill="#C0563A"/>` : ''}
</g>`;

    const crowd = (() => {
      const cols = ['#7E8C63', '#8A6A4A', '#96674A', '#6B7F96', '#8E7245'];
      let out = '';
      for (let i = 0; i < 11; i++) out += fan(6 + i * 38, 256, 6.4, cols[i % 5], '#4A3A2C', false);
      for (let i = 0; i < 8; i++) out += fan(16 + i * 52, 284, 9.4, cols[(i + 2) % 5], i % 2 ? '#3B2D21' : '#4A3A2C', i % 3 === 1);
      return out;
    })();

    const confetti = [
      [60, 40, '#C0563A'], [104, 72, '#B07A23'], [248, 30, '#3C6B4E'], [290, 66, '#C0563A'],
      [196, 22, '#6B4A72'], [352, 36, '#B07A23'], [28, 84, '#3C6B4E'], [330, 98, '#6B4A72'],
      [140, 214, '#B07A23'], [228, 52, '#C0563A'], [122, 32, '#6B7F96'], [372, 150, '#B07A23']
    ].map(([x, y, c]) => `<rect x="${x}" y="${y}" width="5.5" height="8.5" rx="1.5" fill="${c}" opacity=".8" transform="rotate(${(x * 7) % 60 - 30} ${x} ${y})"/>`).join('');

    const bunting = [0, 1, 2, 3, 4, 5, 6, 7, 8].map((i) => {
      const x = 8 + i * 48, y = 16 + (i % 2 ? 5 : 0);
      return `<path d="M${x} ${y} h14 l-7 12 Z" fill="${['#C0563A', '#B07A23', '#3C6B4E', '#6B4A72'][i % 4]}" opacity=".85"/>`;
    }).join('');

    return `<svg viewBox="0 0 400 300" preserveAspectRatio="xMidYMid slice" role="img" aria-label="뉴욕 빌딩 숲 사이 하늘로 오른 커다란 풍선들">
<defs>
  <linearGradient id="psky${u}" x1="0" y1="0" x2="0" y2="1">
    <stop offset="0" stop-color="#FCF2E0"/><stop offset=".5" stop-color="#F5E0C2"/><stop offset="1" stop-color="#E9CEA9"/>
  </linearGradient>
  <linearGradient id="pred${u}" x1=".3" y1="0" x2=".7" y2="1">
    <stop offset="0" stop-color="#D8765D"/><stop offset=".55" stop-color="#BE5040"/><stop offset="1" stop-color="#8E3529"/>
  </linearGradient>
  <linearGradient id="pblue${u}" x1=".3" y1="0" x2=".7" y2="1">
    <stop offset="0" stop-color="#6285AE"/><stop offset="1" stop-color="#33517A"/>
  </linearGradient>
  <linearGradient id="porange${u}" x1=".3" y1="0" x2=".7" y2="1">
    <stop offset="0" stop-color="#F1AE67"/><stop offset="1" stop-color="#CE7A34"/>
  </linearGradient>
  <linearGradient id="pstar${u}" x1="0" y1="0" x2="0" y2="1">
    <stop offset="0" stop-color="#FCE7A4"/><stop offset="1" stop-color="#E2B03C"/>
  </linearGradient>
</defs>
<rect width="400" height="300" fill="url(#psky${u})"/>

${bunting}
${confetti}

<!-- 건물 -->
${building(-6, 104, 56, 152, 3, 8)}
${building(52, 136, 42, 120, 2, 6)}
${building(96, 116, 36, 140, 2, 7)}
${building(288, 124, 42, 132, 2, 7)}
${building(332, 98, 36, 158, 2, 8)}
${building(370, 132, 38, 124, 2, 6)}

<!-- 거리 -->
<path d="M0 246 H400 V300 H0 Z" fill="#D8C09E"/>
<path d="M0 246 H400" stroke="#BCA17E" stroke-width="1.8"/>
<path d="M0 258 H400" stroke="#CDB694" stroke-width="1.4" stroke-dasharray="11 11" opacity=".5"/>

<!-- 줄 -->
<path d="M304 126 C300 160 306 190 302 244" stroke="#A08B6C" stroke-width="1.4" fill="none"/>
<path d="M60 154 C56 184 60 208 56 244" stroke="#A08B6C" stroke-width="1.4" fill="none"/>
<path d="M158 162 C152 190 150 220 148 246" stroke="#A08B6C" stroke-width="1.4" fill="none"/>
<path d="M194 162 C200 190 202 220 204 246" stroke="#A08B6C" stroke-width="1.4" fill="none"/>
<path d="M176 164 C176 192 176 220 176 246" stroke="#A08B6C" stroke-width="1.4" fill="none" opacity=".65"/>

<!-- 별 풍선 -->
<g transform="translate(304 88) rotate(-9)">
  <path d="M0 -40 L11 -14.5 L38.5 -14.5 L16.8 2.3 L25 28.5 L0 12.8 L-25 28.5 L-16.8 2.3 L-38.5 -14.5 L-11 -14.5 Z" fill="url(#pstar${u})" stroke="#B89A4E" stroke-width="1.3" stroke-linejoin="round"/>
  <path d="M-10 -22 L-3 -13 L-13 -8" stroke="#FFF6D8" stroke-width="2.6" fill="none" stroke-linecap="round" opacity=".8"/>
</g>

<!-- 호랑이 풍선 -->
<g transform="translate(56 120)">
  <path d="M-24 -26 L-29 -44 L-12 -36 Z" fill="#EFB273" stroke="#A85E22" stroke-width="1.2" stroke-linejoin="round"/>
  <path d="M24 -26 L29 -44 L12 -36 Z" fill="#EFB273" stroke="#A85E22" stroke-width="1.2" stroke-linejoin="round"/>
  <circle r="34" fill="url(#porange${u})" stroke="#A85E22" stroke-width="1.3"/>
  <path d="M-29 -8 c7 6 14 7 21 3 M-27 12 c8 5 15 5 22 1 M16 -12 c6 5 10 8 13 13 M-6 -28 l4 9 M7 24 l-4 8" stroke="#7C431A" stroke-width="3.4" fill="none" stroke-linecap="round"/>
  <circle cx="-11" cy="-5" r="4" fill="#3A2A1C"/><circle cx="11" cy="-5" r="4" fill="#3A2A1C"/>
  <circle cx="-12.4" cy="-6.4" r="1.3" fill="#FFF8E8"/><circle cx="9.6" cy="-6.4" r="1.3" fill="#FFF8E8"/>
  <path d="M-6 9 q6 6 12 0" stroke="#7C431A" stroke-width="2.6" fill="none" stroke-linecap="round"/>
  <ellipse cx="-26" cy="7" rx="10" ry="7" fill="#E49A57" stroke="#A85E22" stroke-width="1.1"/>
</g>

<!-- 영웅 풍선 -->
<g transform="translate(176 112)">
  <path d="M-18 12 L-38 -4 M18 12 L38 -4" stroke="#9B4331" stroke-width="11" stroke-linecap="round"/>
  <path d="M-11 50 L-22 78 M11 50 L22 78" stroke="url(#pblue${u})" stroke-width="12" stroke-linecap="round"/>
  <path d="M-22 78 l-8 8 M22 78 l8 8" stroke="#2C4570" stroke-width="8" stroke-linecap="round"/>
  <ellipse cx="0" cy="22" rx="33" ry="26" fill="url(#pred${u})" stroke="#7F2F24" stroke-width="1.3"/>
  <circle cy="-20" r="25" fill="url(#pred${u})" stroke="#7F2F24" stroke-width="1.3"/>
  <g fill="#FDFBF2" stroke="#7F2F24" stroke-width="1.1">
    <ellipse cx="-9.4" cy="-23.5" rx="8" ry="10.6" transform="rotate(-16 -9.4 -23.5)"/>
    <ellipse cx="9.4" cy="-23.5" rx="8" ry="10.6" transform="rotate(16 9.4 -23.5)"/>
  </g>
  <path d="M0 -28 v-10" stroke="#7F2F24" stroke-width="2.2" stroke-linecap="round"/>
  <path d="M-20 2 q6 6 12 1" stroke="#F3C6B6" stroke-width="2.2" fill="none" stroke-linecap="round" opacity=".5"/>
</g>

<!-- 응원 깃발 -->
<g transform="translate(232 236)">
  <path d="M0 0 V-22" stroke="#8B7351" stroke-width="1.8" stroke-linecap="round"/>
  <path d="M0 -22 l14 4 l-14 5 Z" fill="#C0563A"/>
</g>
<g transform="translate(346 234)">
  <path d="M0 0 V-20" stroke="#8B7351" stroke-width="1.8" stroke-linecap="round"/>
  <path d="M0 -20 l-13 4 l13 5 Z" fill="#3C6B4E"/>
</g>

<!-- 구경하는 사람들 -->
${palm(20, 250)}
${palm(386, 248)}
${crowd}
</svg>`;
  }

  /* ══ 주말 놀이터 ═════════════════════════════════════
     이번 주 기사 7편을 모두 읽고 토·일요일이 되면 열린다.
     ?weekend=1 로 조건과 상관없이 미리 확인할 수 있다. */
  const WKP = {
    built: false,
    pane: 'xw',
    xw: { cells: {}, words: [], sel: null, active: null, solved: new Set(), rows: 1, cols: 1, minR: 0, minC: 0, hintOn: false },
    best: { picked: null, sticker: null },
    ox: { items: [], i: 0, answered: false, last: null, score: 0, results: [] }
  };

  /* ── 342호는 손으로 짠 기본 퍼즐을 그대로 쓴다 ── */
  const CURATED_PUZZLE = {
    '2026-12-08': {
      given: { '4-2': '오', '2-4': '리' },
      words: [
        { dir: 'D', w: '먹이', r: 0, c: 3, clue: '동물이 배가 고플 때 먹는 것이에요. 산타의 순록에게 주는 것도 있어요.', src: '순록 먹이' },
        { dir: 'A', w: '스케이트', r: 1, c: 1, clue: '얼음판에서 발에 신는 신발이에요. 발바닥에 날카로운 날이 달려 있어요.', src: '쌍둥이 피겨' },
        { dir: 'D', w: '트리케라톱스', r: 1, c: 4, clue: '머리에 뿔이 세 개 달린 공룡이에요. 풀을 먹고, 영화에도 나와요.', src: '공룡 인기' },
        { dir: 'A', w: '오로라', r: 4, c: 2, clue: '밤하늘에 초록빛과 보랏빛이 커튼처럼 펼쳐지는 거예요. 우주에서 찍었어요.', src: '오로라 사진' },
        { dir: 'D', w: '오트밀', r: 4, c: 2, clue: '귀리를 납작하게 눌러 만든 시리얼이에요. 순록 먹이로는 이게 좋아요.', src: '순록 먹이' }
      ]
    }
  };

  /* ── 낱말 후보: 기사 속 낱말(words) 먼저, 모자라면 keys ── */
  function puzzleCandidates() {
    const arts = weekIssue() ? weekIssue().articles : [];
    const out = [];
    const seen = new Set();
    const push = (w, clue, src, kind, aid) => {
      const norm = String(w || '').replace(/\s+/g, '');
      if (norm.length < 2 || norm.length > 7 || seen.has(norm)) return;
      seen.add(norm);
      /* v1.4: 📰 나온 기사 보기 — 이 낱말이 나온 기사 id 를 함께 기억한다 */
      out.push({ w: norm, raw: String(w), clue, src, kind, aid: aid || '' });
    };
    arts.forEach((a) => (a.words || []).forEach((w) => push(w, WORD_DEFS[w] || `${w}의 뜻은 기사에서 찾아볼 수 있어요.`, a.title, 'word', a.id)));
    arts.forEach((a) => (a.keys || []).forEach((w) => {
      const norm = String(w || '').replace(/\s+/g, '');
      push(w, `${norm[0] || ''}로 시작하는 ${norm.length}글자 낱말이에요. 「${a.title}」 기사에 나와요.`, a.title, 'key', a.id);
    }));
    return out;
  }

  /* 교차하는 글자를 골라 가로세로 퍼즐을 자동으로 짠다.
     첫 낱말을 하나씩 바꿔 가며 가장 많은 낱말이 엮이는 배치를 고른다.
     같은 방향으로 겹치거나 이어 붙는 배치는 만들지 않는다. */
  function generatePuzzle(cands) {
    const MAXW = 6, MAXCOL = 8, MAXROW = 9;

    function buildFrom(seed, pool) {
      const grid = new Map();       // "r,c" -> 글자
      const dirs = new Map();       // "r,c" -> Set('A'|'D')
      const placed = [];
      const at = (r, c) => grid.get(r + ',' + c);
      const hasDir = (r, c, dir) => { const s = dirs.get(r + ',' + c); return !!(s && s.has(dir)); };
      const fits = (word, r, c, dir) => {
        const dr = dir === 'D' ? 1 : 0, dc = dir === 'A' ? 1 : 0;
        if (at(r - dr, c - dc)) return -1;
        if (at(r + dr * word.length, c + dc * word.length)) return -1;
        let cross = 0;
        for (let i = 0; i < word.length; i++) {
          const rr = r + dr * i, cc = c + dc * i;
          const ch = at(rr, cc);
          if (ch) {
            if (ch !== word[i] || hasDir(rr, cc, dir)) return -1;
            cross++;
          } else {
            const p1 = dir === 'A' ? at(rr - 1, cc) : at(rr, cc - 1);
            const p2 = dir === 'A' ? at(rr + 1, cc) : at(rr, cc + 1);
            if (p1 || p2) return -1;
          }
        }
        return cross;
      };
      const bbox = (extra) => {
        const rows = [], cols = [];
        placed.forEach((x) => {
          rows.push(x.r, x.r + (x.dir === 'D' ? x.w.length - 1 : 0));
          cols.push(x.c, x.c + (x.dir === 'A' ? x.w.length - 1 : 0));
        });
        if (extra) {
          rows.push(extra.r, extra.r + (extra.dir === 'D' ? extra.word.length - 1 : 0));
          cols.push(extra.c, extra.c + (extra.dir === 'A' ? extra.word.length - 1 : 0));
        }
        return { h: Math.max(...rows) - Math.min(...rows) + 1, w: Math.max(...cols) - Math.min(...cols) + 1 };
      };
      const put = (cand, r, c, dir) => {
        const dr = dir === 'D' ? 1 : 0, dc = dir === 'A' ? 1 : 0;
        for (let i = 0; i < cand.w.length; i++) {
          const k = (r + dr * i) + ',' + (c + dc * i);
          grid.set(k, cand.w[i]);
          if (!dirs.has(k)) dirs.set(k, new Set());
          dirs.get(k).add(dir);
        }
        placed.push({ ...cand, r, c, dir });
      };
      put(seed, 0, 0, 'A');
      const used = new Set([seed.w]);
      let guard = 0;
      while (placed.length < MAXW && guard++ < 120) {
        let pick = null;
        for (const cand of pool) {
          if (used.has(cand.w)) continue;
          if (placed.some((p) => p.w.includes(cand.w) || cand.w.includes(p.w))) continue;
          for (const p of placed) {
            for (let i = 0; i < p.w.length; i++) {
              const chr = p.w[i];
              const pr = p.r + (p.dir === 'D' ? i : 0), pc = p.c + (p.dir === 'A' ? i : 0);
              for (let j = 0; j < cand.w.length; j++) {
                if (cand.w[j] !== chr) continue;
                const dir = p.dir === 'A' ? 'D' : 'A';
                const r = dir === 'D' ? pr - j : pr;
                const c = dir === 'A' ? pc - j : pc;
                const cross = fits(cand.w, r, c, dir);
                if (cross <= 0) continue;
                const bb = bbox({ r, c, dir, word: cand.w });
                if (bb.h > MAXROW || bb.w > MAXCOL) continue;
                const score = cross * 10 - (bb.h + bb.w);
                if (!pick || score > pick.score) pick = { cand, r, c, dir, score };
              }
            }
          }
        }
        if (!pick) break;
        put(pick.cand, pick.r, pick.c, pick.dir);
        used.add(pick.cand.w);
      }
      const bb = bbox(null);
      return { placed, area: bb.h * bb.w };
    }

    const best = (pool) => {
      let top = null;
      pool.forEach((seed) => {
        const res = buildFrom(seed, pool);
        if (!top || res.placed.length > top.placed.length ||
            (res.placed.length === top.placed.length && res.area < top.area)) top = res;
      });
      return top;
    };

    const wordOnly = cands.filter((c) => c.kind === 'word');
    const withKeys = wordOnly.concat(cands.filter((c) => c.kind === 'key'));
    if (!withKeys.length) return { words: [], given: {} };
    let top = best(wordOnly.length >= 4 ? wordOnly : withKeys);
    if (top && top.placed.length < 4 && withKeys.length > wordOnly.length) {
      const alt = best(withKeys);
      if (alt && alt.placed.length > top.placed.length) top = alt;
    }
    return { words: top ? top.placed : [], given: {} };
  }

  function buildPuzzle() {
    const cur = CURATED_PUZZLE[(weekIssue() || {}).iso];
    if (cur) return { words: cur.words.map((w) => ({ ...w })), given: { ...cur.given } };
    return generatePuzzle(puzzleCandidates());
  }

  /* ── 퍼즐 모델 ── */
  function xwInit() {
    const st = WKP.xw;
    st.cells = {}; st.words = []; st.solved = new Set(); st.sel = null; st.active = null;
    const puz = buildPuzzle();
    puz.words.forEach((word) => {
      const keys = [];
      for (let i = 0; i < word.w.length; i++) {
        const r = word.r + (word.dir === 'D' ? i : 0);
        const c = word.c + (word.dir === 'A' ? i : 0);
        const k = r + '-' + c;
        if (!st.cells[k]) st.cells[k] = { r, c, ch: word.w[i], num: 0, got: '', ok: false, given: false };
        st.cells[k].ch = word.w[i];
        keys.push(k);
      }
      st.words.push({ dir: word.dir, w: word.w, r: word.r, c: word.c, clue: word.clue, src: word.src, keys, done: false, n: 0, aid: word.aid || '' });
    });
    Object.entries(puz.given || {}).forEach(([k, v]) => {
      if (st.cells[k]) { st.cells[k].got = v; st.cells[k].given = true; st.cells[k].ok = true; }
    });
    const cells = Object.values(st.cells);
    if (!cells.length) return false;
    st.minR = Math.min(...cells.map((c) => c.r));
    st.minC = Math.min(...cells.map((c) => c.c));
    st.rows = Math.max(...cells.map((c) => c.r)) - st.minR + 1;
    st.cols = Math.max(...cells.map((c) => c.c)) - st.minC + 1;
    /* 번호: 시작 칸을 왼쪽 위부터 */
    const starts = [];
    st.words.forEach((w) => { if (!starts.includes(w.keys[0])) starts.push(w.keys[0]); });
    starts.sort((a, b) => (st.cells[a].r - st.cells[b].r) || (st.cells[a].c - st.cells[b].c));
    starts.forEach((k, i) => { st.cells[k].num = i + 1; });
    st.words.forEach((w) => { w.n = st.cells[w.keys[0]].num; });

    xwRenderGrid();
    xwRenderClues();
    xwRenderSolved();
    st.sel = st.words[0] || null;
    st.active = st.sel ? (st.sel.keys.find((k) => !st.cells[k].got) || st.sel.keys[0]) : null;
    st.hintOn = false;
    $('#xwProgress').textContent = `0 / ${st.words.length} 낱말`;
    $('#xwAgain').hidden = true;
    xwPaint();
    return true;
  }

  function xwRenderGrid() {
    const st = WKP.xw;
    const grid = $('#xwGrid');
    const wrap = grid.closest('.xw-grid-wrap');
    const availW = Math.max(220, (wrap ? wrap.clientWidth : 348) - 8);
    const availH = Math.max(220, (wrap ? wrap.clientHeight : 540) - 8);
    const cell = Math.max(34, Math.min(74,
      Math.floor((availW - 7 * (st.cols - 1)) / st.cols),
      Math.floor((availH - 7 * (st.rows - 1)) / st.rows)));
    grid.style.gridTemplateColumns = `repeat(${st.cols}, ${cell}px)`;
    grid.style.gridAutoRows = `${cell}px`;
    grid.style.setProperty('--tile-fs', Math.round(cell * 0.4) + 'px');
    grid.innerHTML = Object.keys(st.cells).map((k) => {
      const c = st.cells[k];
      return `<button class="tile" type="button" data-k="${k}" style="grid-row:${c.r - st.minR + 1};grid-column:${c.c - st.minC + 1}"
        aria-label="${c.num ? c.num + '번 칸. ' : '칸. '}${c.ok ? c.ch : '비어 있음'}">
        ${c.num ? `<span class="num">${c.num}</span>` : ''}${c.given ? '<span class="spark">✨</span>' : ''}
        <span class="ch">${c.got || ''}</span><span class="chk">✓</span></button>`;
    }).join('');
    $$('.tile', grid).forEach((el) => el.addEventListener('click', () => xwPickCell(el.dataset.k)));
  }

  function xwWordOfCell(k) {
    const st = WKP.xw;
    const alive = st.words.filter((w) => w.keys.includes(k) && !w.done);
    if (!alive.length) return st.words.find((w) => w.keys.includes(k));
    return alive.find((w) => w === st.sel) || alive[0];
  }

  function xwPickCell(k) {
    const st = WKP.xw;
    const word = xwWordOfCell(k);
    st.sel = word;
    st.active = k;
    xwPaint();
    xwFocusInput();
  }

  function xwPickWord(word) {
    const st = WKP.xw;
    st.sel = word;
    const empty = word.done ? null : word.keys.find((k) => !st.cells[k].got);
    st.active = empty || word.keys[0];
    xwPaint();
    xwFocusInput();
  }

  function xwPaint() {
    const st = WKP.xw;
    const sel = st.sel;
    $$('#xwGrid .tile').forEach((el) => {
      const k = el.dataset.k;
      const cell = st.cells[k];
      el.classList.toggle('ok', cell.ok && !cell.given);
      el.classList.toggle('given', cell.given);
      el.classList.toggle('word', !!sel && sel.keys.includes(k) && !cell.ok);
      el.classList.toggle('sel', !!sel && k === st.active);
      const chEl = el.querySelector('.ch');
      if (chEl.textContent !== (cell.got || '')) chEl.textContent = cell.got || '';
    });
    $$('#weekendView .clue').forEach((el) => {
      const n = Number(el.dataset.n), dir = el.dataset.dir;
      const w = st.words.find((x) => x.n === n && x.dir === dir);
      el.classList.toggle('on', !!sel && sel === w);
      el.classList.toggle('done', !!w && w.done);
    });
    const nowNum = $('#trayNum'), nowLen = $('#trayLen'), leftN = $('#trayLeft');
    const clueLine = $('#trayClue');
    xwRenderHint(sel);
    if (!sel) {
      if (nowNum) nowNum.textContent = '';
      if (nowLen) nowLen.textContent = '낱말을 골라 주세요';
      if (leftN) leftN.textContent = '';
      if (clueLine) clueLine.innerHTML = '<b>열쇠</b>왼쪽 열쇠나 격자 칸을 눌러 시작해요.';
      $('#traySlots').innerHTML = '';
      return;
    }
    nowNum.textContent = `${sel.n}번 ${sel.dir === 'A' ? '가로' : '세로'}`;
    nowLen.textContent = sel.done ? '다 풀었어요 ✓' : `${sel.w.length}글자`;
    const emptyKeys = sel.keys.filter((k) => !st.cells[k].got);
    leftN.textContent = sel.done ? '' : `${emptyKeys.length}칸 남았어요`;
    clueLine.innerHTML = `<b>열쇠</b>${esc(sel.clue)}`;
    xwRenderSlots(sel);
  }

  /* v1.4: 💡 초성 힌트 — 지금 고른 낱말 답의 첫소리 */
  const XW_CHO = ['ㄱ','ㄲ','ㄴ','ㄷ','ㄸ','ㄹ','ㅁ','ㅂ','ㅃ','ㅅ','ㅆ','ㅇ','ㅈ','ㅉ','ㅊ','ㅋ','ㅌ','ㅍ','ㅎ'];
  function xwCho(ch) {
    const n = ch.charCodeAt(0) - 0xAC00;
    return (n >= 0 && n < 11172) ? XW_CHO[Math.floor(n / 588)] : ch;
  }
  function xwRenderHint(sel) {
    const st = WKP.xw;
    const btn = $('#xwHintBtn'), box = $('#xwHintBox');
    if (btn) {
      btn.classList.toggle('on', !!st.hintOn);
      btn.setAttribute('aria-pressed', st.hintOn ? 'true' : 'false');
    }
    if (!box) return;
    if (!st.hintOn || !sel) { box.classList.remove('on'); box.innerHTML = ''; return; }
    const chs = sel.w.split('').map((c) => `<b>${esc(xwCho(c))}</b>`).join('');
    box.innerHTML = `<div class="top"><span class="lab">💡 초성 힌트</span><span class="who">${sel.n}번 ${sel.dir === 'A' ? '가로' : '세로'} · 답 ${sel.w.length}글자</span></div>`
      + `<span class="chs">${chs}</span><span class="note">답 글자의 첫소리예요</span>`;
    box.classList.add('on');
  }

  function xwRenderSlots(sel) {
    const st = WKP.xw;
    const box = $('#traySlots');
    box.innerHTML = '';
    sel.keys.forEach((k, i) => {
      if (i) box.insertAdjacentHTML('beforeend', '<span class="arrow">·</span>');
      const cell = st.cells[k];
      const d = el('div', 'slot');
      if (cell.given) d.classList.add('given');
      else if (cell.ok) d.classList.add('ok');
      if (k === st.active && !cell.got) d.classList.add('on');
      d.textContent = cell.got || '';
      box.appendChild(d);
    });
  }

  function xwPlace(ch) {
    const st = WKP.xw;
    const sel = st.sel;
    if (!sel) return;
    if (sel.done) { wToast('이 낱말은 다 맞혔어요 ✓ · 다른 낱말을 골라 보세요'); return; }
    let target = st.active;
    if (!target || !sel.keys.includes(target) || st.cells[target].got) {
      target = sel.keys.find((k) => !st.cells[k].got);
    }
    if (!target) { wToast('이 낱말은 다 채웠어요 🙂'); return; }
    const cell = st.cells[target];
    const tileEl = document.querySelector(`#xwGrid .tile[data-k="${target}"]`);
    if (ch === cell.ch) {
      cell.got = ch; cell.ok = true;
      if (tileEl) {
        tileEl.classList.add('ok'); tileEl.classList.remove('wrong');
        tileEl.querySelector('.ch').textContent = ch;
      }
      const next = sel.keys.find((k) => !st.cells[k].got);
      st.active = next || target;
      /* 열쇠가 서로 만나는 칸이면 두 낱말이 함께 풀릴 수도 있다 */
      st.words.forEach((w) => xwCheckWord(w));
      xwPaint();
    } else {
      if (tileEl) {
        tileEl.classList.add('wrong');
        const chEl = tileEl.querySelector('.ch');
        const before = chEl.textContent;
        chEl.textContent = ch;
        setTimeout(() => { tileEl.classList.remove('wrong'); chEl.textContent = before; }, 480);
      }
      wToast('음, 다시 한 번 볼까요? 🤔');
    }
  }

  function xwErase() {
    const st = WKP.xw;
    const sel = st.sel;
    if (!sel) return;
    const ks = sel.keys;
    let key = st.active, idx = ks.indexOf(key), i;
    if (idx < 0 || !st.cells[key] || !st.cells[key].got || st.cells[key].given) {
      for (i = Math.min(idx < 0 ? ks.length - 1 : idx - 1, ks.length - 1); i >= 0; i--) {
        if (st.cells[ks[i]].got && !st.cells[ks[i]].given) { key = ks[i]; break; }
      }
    }
    if (key && st.cells[key] && st.cells[key].got && !st.cells[key].given) {
      st.cells[key].got = ''; st.cells[key].ok = false;
      if (sel.done) { sel.done = false; st.solved.delete(sel.w); xwRenderSolved(); }
      /* 이 칸을 쓰던 다른 낱말도 풀림 표시를 되돌린다 */
      st.words.forEach((w) => {
        if (w.done && w.keys.includes(key) && !w.keys.every((k) => st.cells[k].ok)) {
          w.done = false; st.solved.delete(w.w);
        }
      });
      xwRenderSolved();
      $('#xwProgress').textContent = `${st.solved.size} / ${st.words.length} 낱말`;
      $('#xwAgain').hidden = st.solved.size === 0;
      st.active = key;
      xwPaint();
      xwFocusInput();
    }
  }
  function xwMove(delta) {
    const st = WKP.xw;
    const sel = st.sel;
    if (!sel) return;
    const ks = sel.keys;
    let idx = ks.indexOf(st.active);
    if (idx < 0) idx = 0;
    let j = idx + delta;
    while (j >= 0 && j < ks.length && st.cells[ks[j]].got) j += delta;
    if (j < 0 || j >= ks.length) j = Math.max(0, Math.min(ks.length - 1, idx + delta));
    st.active = ks[j];
    xwPaint();
    xwFocusInput();
  }
  /* v1.4: 📰 나온 기사 보기 — 이 열쇠 낱말이 나온 기사를 찾아 바로 펼친다 */
  function xwArticleFor(w) {
    if (!w) return null;
    const it = weekIssue();
    const arts = it ? it.articles : [];
    if (w.aid) { const hit = byId(w.aid); if (hit) return hit; }
    const norm = (x) => String(x == null ? '' : x).replace(/<[^>]+>/g, ' ').replace(/\s+/g, '').toLowerCase();
    const tw = norm(w.w);
    const srcTokens = String(w.src || '').split(/\s+/).map(norm).filter((x) => x.length >= 2);
    let best = null, bestScore = 0;
    arts.forEach((a) => {
      const title = norm(a.title), dek = norm(a.dek);
      const body = norm(Array.isArray(a.body) ? a.body.join(' ') : (a.body || ''));
      const why = norm(a.why || '');
      const wordsTxt = norm((a.words || []).join('')), keysTxt = norm((a.keys || []).join(''));
      let sc = 0;
      if (tw) {
        if (title.includes(tw)) sc = Math.max(sc, 12);
        if (wordsTxt.includes(tw)) sc = Math.max(sc, 10);
        if (keysTxt.includes(tw)) sc = Math.max(sc, 9);
        if (dek.includes(tw)) sc = Math.max(sc, 8);
        if (body.includes(tw) || why.includes(tw)) sc = Math.max(sc, 6);
      }
      srcTokens.forEach((tk) => {
        if (title.includes(tk)) sc = Math.max(sc, 7);
        else if (dek.includes(tk) || body.includes(tk) || wordsTxt.includes(tk) || keysTxt.includes(tk)) sc = Math.max(sc, 5);
      });
      if (sc > bestScore) { bestScore = sc; best = a; }
    });
    return best;
  }
  function xwOpenArticle() {
    const st = WKP.xw;
    const a = xwArticleFor(st.sel);
    if (!a) { wToast('이 낱말이 나온 기사를 찾지 못했어요'); return; }
    xwBlurInput();
    $('#weekendView').hidden = true;
    openArticle(a.id);
  }
  /* 칸에 직접 쓰는 진짜 입력칸 — 아이패드 사파리에서도 키보드가 뜬다 */
  let xwComposing = false;
  function xwFocusInput() {
    const inp = $('#xwInput');
    if (!inp) return;
    try { inp.focus({ preventScroll: true }); } catch (e) { try { inp.focus(); } catch (e2) {} }
  }
  function xwBlurInput() {
    const inp = $('#xwInput');
    if (!inp) return;
    try { inp.blur(); } catch (e) {}
    inp.value = '';
  }
  function bindXwInput() {
    const inp = $('#xwInput');
    if (!inp || inp.__bound) return;
    inp.__bound = true;
    inp.addEventListener('compositionstart', () => { xwComposing = true; });
    inp.addEventListener('compositionend', () => {
      xwComposing = false;
      const v = inp.value; inp.value = '';
      if (v) { const ch = v.slice(-1); if (ch >= '가' && ch <= '힣') xwPlace(ch); }
    });
    inp.addEventListener('input', (e) => {
      if (xwComposing || e.isComposing) return;
      const v = inp.value; if (!v) return;
      const ch = v.slice(-1); inp.value = '';
      if (ch >= '가' && ch <= '힣') xwPlace(ch);
    });
    inp.addEventListener('keydown', (e) => {
      if (e.isComposing || xwComposing) return;
      if (e.key === 'Backspace') { e.preventDefault(); xwErase(); }
      else if (e.key === 'ArrowLeft') { e.preventDefault(); xwMove(-1); }
      else if (e.key === 'ArrowRight') { e.preventDefault(); xwMove(1); }
      else if (e.key === 'Escape') { xwBlurInput(); }
    });
  }

  function xwCheckWord(word) {
    const st = WKP.xw;
    if (word.done) return;
    if (!word.keys.every((k) => st.cells[k].ok)) return;
    word.done = true;
    st.solved.add(word.w);
    const n = st.solved.size;
    wToast(`🎉 「${word.w}」 정답! 별 ${n}개`);
    xwRenderSolved();
    $('#xwProgress').textContent = `${n} / ${st.words.length} 낱말`;
    if (n === st.words.length) {
      $('#xwAgain').hidden = false;
      $('#doneText').innerHTML = `이번 주 기사 속 낱말 ${st.words.length}개를 모두 맞혔어요.<br>엄마·아빠한테 오늘 푼 낱말을 들려줄까요?`;
      $('#doneStars').textContent = '⭐️'.repeat(st.words.length);
      setTimeout(() => $('#doneLayer').classList.add('on'), 620);
    }
  }

  function xwRenderSolved() {
    const st = WKP.xw;
    const strip = $('#solvedStrip');
    strip.innerHTML = '';
    st.words.slice().sort((a, b) => a.n - b.n || (a.dir === 'A' ? -1 : 1)).forEach((w) => {
      const d = el('div', 'wchip' + (w.done ? ' done' : ''));
      d.innerHTML = `<span class="st">${w.done ? '★' : '☆'}</span>${w.n}${w.dir === 'A' ? '→' : '↓'}`;
      strip.appendChild(d);
    });
  }

  function xwRenderClues() {
    const st = WKP.xw;
    const A = $('#cluesA'), D = $('#cluesD');
    A.innerHTML = ''; D.innerHTML = '';
    const sorted = st.words.slice().sort((a, b) => a.n - b.n || (a.dir === 'A' ? -1 : 1));
    sorted.forEach((w) => {
      const b = el('button', 'clue' + (w.done ? ' done' : ''));
      b.type = 'button';
      b.dataset.n = w.n;
      b.dataset.dir = w.dir;
      b.innerHTML = `<span class="n">${w.n}</span><span class="t">${esc(w.clue)} <b>${w.w.length}글자</b><span class="csrc">${esc(w.src)}</span></span>`;
      b.addEventListener('click', () => xwPickWord(w));
      (w.dir === 'A' ? A : D).appendChild(b);
    });
    $('#cntA').textContent = `${st.words.filter((w) => w.dir === 'A').length}개`;
    $('#cntD').textContent = `${st.words.filter((w) => w.dir === 'D').length}개`;
  }

  /* ── 이번 주 1등 뉴스 ── */
  const STICKERS = ['😲 너무 신기해요', '💡 새로 알았어요', '💛 재미있었어요', '🗣️ 엄마·아빠한테 들려줄래요'];

  function bestRender() {
    const arts = weekIssue() ? weekIssue().articles : [];
    const grid = $('#bestGrid');
    grid.innerHTML = arts.map((a) => {
      const f = FIELDS[a.field];
      const img = a.photo && a.photo.src ? a.photo.src : '';
      return `<button class="ncard" type="button" data-id="${a.id}">
        <span class="ph"${img ? ` style="background-image:url('${esc(img)}')"` : ''}>
          <span class="cap">${a.photo ? esc(a.photo.cap || '') : '그림 · 오늘의 신문'}</span></span>
        <span class="stamp">👑 이번 주 1등!</span>
        <span class="body">
          <span class="fld" style="color:${f.color}">${f.emoji} ${f.label}</span>
          <h3>${esc(a.title)}</h3>
          <span class="dek">${esc(a.dek)}</span>
          <span class="src">${esc(a.source)} · ${a.date}</span>
        </span>
        <span class="tagline"></span>
      </button>`;
    }).join('');
    $$('#bestGrid .ncard').forEach((c) => c.addEventListener('click', () => bestPick(c.dataset.id)));
    bestPaint();
  }

  function bestPick(id) {
    WKP.best.picked = WKP.best.picked === id ? null : id;
    const a = byId(id);
    if (WKP.best.picked && a) wToast(`👑 「${a.title.slice(0, 14)}…」 1등!`);
    bestPaint();
  }

  function bestPaint() {
    const st = WKP.best;
    $$('#bestGrid .ncard').forEach((card) => {
      const on = card.dataset.id === st.picked;
      card.classList.toggle('picked', on);
      card.classList.toggle('dim', !!st.picked && !on);
      card.querySelector('.tagline').textContent = on ? (st.sticker || '') : '';
    });
    const lab = $('#stickerLab'), btns = $('#stickerBtns'), empty = $('#stickerEmpty'), mine = $('#stickerMine'), cnt = $('#bestCount');
    if (!st.picked) {
      lab.innerHTML = '<b>기사를 먼저 골라 주세요</b>고르면 한마디 스티커를 붙일 수 있어요';
      btns.innerHTML = '';
      empty.hidden = false; mine.hidden = true;
      cnt.textContent = '아직 고르지 않았어요';
      return;
    }
    const a = byId(st.picked);
    lab.innerHTML = `<b>👑 「${esc(a ? a.title : '')}」</b>에 한마디를 붙여 볼까요?`;
    empty.hidden = true;
    if (!btns.children.length) {
      STICKERS.forEach((s) => {
        const b = el('button', 'sticker');
        b.type = 'button';
        b.textContent = s;
        b.addEventListener('click', () => bestSticker(s));
        btns.appendChild(b);
      });
    }
    [...btns.children].forEach((b) => b.classList.toggle('on', b.textContent === st.sticker));
    mine.hidden = !st.sticker;
    if (st.sticker) {
      mine.innerHTML = `내 1등 뉴스 · <b>${esc(st.sticker)}</b><br>왜 그랬는지 엄마·아빠한테 한마디 들려줘요`;
      cnt.textContent = '👑 1편 골랐어요';
    } else {
      cnt.textContent = '👑 1편 골랐어요 · 스티커를 골라 보세요';
    }
  }

  function bestSticker(k) {
    WKP.best.sticker = WKP.best.sticker === k ? null : k;
    bestPaint();
  }

  /* ── 뉴스 OX 퀴즈 (기사에 ox 가 있으면 그대로, 없으면 퀴즈에서 만든다) ── */
  function buildOX() {
    const arts = weekIssue() ? weekIssue().articles : [];
    const items = [];
    arts.forEach((a) => {
      if (a.ox && items.length < 5) {
        items.push({ field: FIELDS[a.field], q: a.ox.q, a: !!a.ox.a, exp: a.ox.exp || '' });
      }
    });
    if (items.length < 3) {
      items.length = 0;
      arts.forEach((a, i) => {
        if (items.length >= 5) return;
        const q = a.quiz && a.quiz.content;
        if (!q) return;
        const wantTrue = i % 2 === 0;
        const wrongs = q.options.filter((_, k) => k !== q.answer);
        const pick = q.options[q.answer];
        items.push({
          field: FIELDS[a.field],
          q: wantTrue ? `“${q.q}”의 답은 ‘${pick}’이에요.` : `“${q.q}”의 답은 ‘${wrongs[0]}’이에요.`,
          a: wantTrue,
          exp: q.explain
        });
      });
    }
    return items;
  }

  function oxInit() {
    const st = WKP.ox;
    st.items = buildOX();
    st.i = 0; st.answered = false; st.last = null; st.score = 0; st.results = [];
    $('#oxStars').innerHTML = st.items.map(() => '<span class="s">★</span>').join('');
    oxRender();
  }

  function oxRender() {
    const st = WKP.ox;
    const main = $('#oxMain');
    if (!st.items.length) {
      main.innerHTML = '<div class="ox-final"><div class="big">🌱</div><h3>이번 주는 OX 문제가 없어요</h3><p>다음 주 신문에서 다시 만나요.</p></div>';
      return;
    }
    if (st.i >= st.items.length) { oxRenderFinal(); return; }
    const q = st.items[st.i];
    const color = q.field.color;
    const head = `<div class="ox-top"><span class="qnum">문제 <b>${st.i + 1}</b> / ${st.items.length}</span>
      <span class="fld" style="color:${color}">${q.field.emoji} ${q.field.label}</span></div>`;
    if (!st.answered) {
      main.innerHTML = `${head}
        <div class="ox-center">
          <div class="ox-q">
            <div class="emo">📰</div>
            <p>${esc(q.q)}</p>
            <span class="cap">기사를 떠올리며 골라 보세요</span>
          </div>
          <div class="ox-btns">
            <button class="oxbtn o" type="button" data-a="true"><span class="mark-o"></span> 맞아요</button>
            <button class="oxbtn x" type="button" data-a="false"><span class="mark-x"></span> 아니에요</button>
          </div>
        </div>`;
      $$('#oxMain .oxbtn').forEach((b) => b.addEventListener('click', () => oxAnswer(b.dataset.a === 'true')));
    } else {
      const right = st.last && st.last.right;
      main.innerHTML = `${head}
        <div class="ox-res">
          <p class="qrecap"><b>문제</b>${esc(q.q)}</p>
          <div class="mark">${q.a ? '<span class="bigmark o"></span>' : '<span class="bigmark x"></span>'}</div>
          <div class="verdict ${right ? 'good' : 'bad'}">${right ? '정답이에요!' : `아쉬워요, 정답은 ${q.a ? '⭕' : '❌'}예요`}</div>
          <p class="exp">${esc(q.exp)}</p>
          <div class="nextrow">
            <button class="ox-next" type="button">${st.i === st.items.length - 1 ? '별을 세어 볼까요 →' : '다음 문제 →'}</button>
            <span class="ox-starnote">${right ? '⭐ 별 하나를 모았어요' : '해설을 읽고 다음 문제로 가요'}</span>
          </div>
        </div>`;
      main.querySelector('.ox-next').addEventListener('click', oxNext);
    }
    oxPaintSide();
  }

  function oxAnswer(val) {
    const st = WKP.ox;
    const q = st.items[st.i];
    const right = val === q.a;
    st.answered = true;
    st.last = { right };
    st.results[st.i] = right;
    if (right) st.score++;
    oxRender();
    if (right) {
      const stars = $$('#oxStars .s');
      const s = stars[st.score - 1];
      if (s) { s.classList.add('on', 'pop'); setTimeout(() => s.classList.remove('pop'), 600); }
      wToast(`⭐ 정답! 별 ${st.score}개`);
    } else {
      wToast('괜찮아요, 해설을 읽어 봐요 🙂');
    }
  }

  function oxNext() {
    WKP.ox.i++;
    WKP.ox.answered = false;
    oxRender();
  }

  function oxPaintSide() {
    const st = WKP.ox;
    const dots = $('#oxDots');
    dots.innerHTML = st.items.map((q, i) => {
      const r = st.results[i];
      const k = r === true ? '✓' : r === false ? '✕' : String(i + 1);
      return `<div class="dot${r === true ? ' done' : r === false ? ' wrong' : ''}"><span class="k">${k}</span><span>${r === true ? '맞았어요' : r === false ? '틀렸어요' : `문제 ${i + 1}`}</span></div>`;
    }).join('');
    $$('#oxStars .s').forEach((s, i) => s.classList.toggle('on', i < st.score));
  }

  function oxRenderFinal() {
    const st = WKP.ox;
    const total = st.items.length;
    const n = st.score;
    $('#oxMain').innerHTML = `
      <div class="ox-top"><span class="qnum">이번 주 OX <b>다 풀었어요</b></span><span class="src">${total}문제 · 별 ${n}개</span></div>
      <div class="ox-final">
        <div class="big">${n >= 4 ? '🌟' : n >= 2 ? '😊' : '🌱'}</div>
        <h3>별을 ${n}개 모았어요!</h3>
        <p>${n >= 4 ? '이번 주 기사를 아주 잘 읽었네요. 다음 주 신문도 기다려져요!' : n >= 2 ? '절반 넘게 맞혔어요. 틀린 문제는 해설을 다시 읽어 보면 좋아요.' : '하나씩 다시 읽어 보면 금방 늘어요. 다음 주에 또 만나요!'}</p>
        <div class="stars">${'⭐️'.repeat(n)}${'☆'.repeat(total - n)}</div>
        <div class="nextrow"><button class="ox-next" type="button" id="oxAgain2">다시 풀기</button></div>
      </div>`;
    $('#oxAgain2').addEventListener('click', () => { oxInit(); });
    oxPaintSide();
  }

  /* ── 여닫기·탭 ── */
  function setPane(name) {
    if (WKP.pane !== name) xwBlurInput();
    WKP.pane = name;
    $$('#wkpTabs .wk-tab').forEach((t) => {
      const on = t.dataset.view === name;
      t.classList.toggle('on', on);
      t.setAttribute('aria-selected', on ? 'true' : 'false');
    });
    $$('#weekendView .view').forEach((v) => v.classList.toggle('on', v.id === 'view-' + name));
  }

  function renderLock() {
    const ns = $('#wkpLock');
    const total = weekTotal(), n = weekReadN();
    const left = total - n;
    const dayLine = isWeekendDay()
      ? (left > 0 ? '토·일요일이지만 이번 주 7편을 다 읽어야 열려요.' : '이번 주 7편을 다 읽었어요!')
      : '주말 놀이터는 토요일과 일요일에 열려요.';
    const readLine = left > 0 ? `이번 주 ${total}편 중 <b>${left}편</b>이 남았어요.` : `이번 주 ${total}편을 모두 읽었어요.`;
    ns.innerHTML = `<div class="lock-card">
      <div class="big">🔒</div>
      <h3>주말 놀이터는 아직 잠겨 있어요</h3>
      <p>${dayLine}<br>${readLine}</p>
      <div class="lock-bar"><i style="width:${total ? Math.round((n / total) * 100) : 0}%"></i></div>
      <div class="lock-prog">칭찬 도장 <b>${n} / ${total}</b></div>
      <div class="lock-btns">
        <button class="ghost" type="button" id="lockBack">신문으로 돌아가기</button>
      </div>
      <p class="lock-hint">${left > 0 ? '아직 안 읽은 기사를 읽고 퀴즈까지 풀면 도장이 하나씩 찍혀요.' : '토요일 아침에 다시 열어 볼까요?'}</p>
    </div>`;
    const back = $('#lockBack');
    if (back) back.addEventListener('click', () => { $('#weekendView').hidden = true; });
  }

  function openWeekend() {
    const open = weekendOpen() && !LOCK_PARAM;
    $('#weekendView').hidden = false;
    $('#wkpLock').hidden = open;
    $('#wkpBody').hidden = !open;
    $('#wkpTabs').hidden = !open;
    $('#wkpLead').innerHTML = open
      ? `${weekIssue() ? esc(weekIssue().date) : ''} 기사로 노는 세 가지 놀이.<br>읽은 기사를 떠올리며 하나씩 눌러 보세요.`
      : '이번 주 7편을 다 읽으면 열려요.';
    if (!open) { renderLock(); return; }
    if (!WKP.built) {
      xwInit();
      bestRender();
      oxInit();
      WKP.built = true;
    }
    setPane(WKP.pane || 'xw');
    if (WKP.pane === 'xw') xwPaint();
  }

  function bindWeekend() {
    $('#btnWeekend').addEventListener('click', openWeekend);
    $('#btnCloseWeekend').addEventListener('click', () => { xwBlurInput(); $('#weekendView').hidden = true; });
    bindXwInput();
    const hintBtn = $('#xwHintBtn');
    if (hintBtn) hintBtn.addEventListener('click', () => {
      const st = WKP.xw;
      st.hintOn = !st.hintOn;
      xwPaint();
      xwFocusInput();
    });
    const eraseBtn = $('#xwEraseBtn');
    if (eraseBtn) eraseBtn.addEventListener('click', () => xwErase());
    const artBtn = $('#xwArticleBtn');
    if (artBtn) artBtn.addEventListener('click', () => xwOpenArticle());
    $$('#wkpTabs .wk-tab').forEach((t) => t.addEventListener('click', () => setPane(t.dataset.view)));
    const xwReset = $('#xwReset');
    if (xwReset) xwReset.addEventListener('click', () => { $('#doneLayer').classList.remove('on'); xwInit(); });
    $('#xwAgain').addEventListener('click', () => { $('#doneLayer').classList.remove('on'); xwInit(); });
    $('#doneClose').addEventListener('click', () => $('#doneLayer').classList.remove('on'));
    $('#doneAgain').addEventListener('click', () => { $('#doneLayer').classList.remove('on'); xwInit(); });
    $('#doneLayer').addEventListener('click', (e) => { if (e.target.id === 'doneLayer') $('#doneLayer').classList.remove('on'); });
  }

  /* ── 이벤트 연결 ─────────────────────────────────── */
  $('#btnCloseArt').addEventListener('click', closeArticle);
  $('#btnPrint').innerHTML = `${ICON_PRINT} 인쇄하기`;
  $('#btnScrapArt').innerHTML = `${ICON_BOOK(false)} 스크랩`;
  $('#btnPrint').addEventListener('click', () => window.print());
  $('#btnScrapArt').addEventListener('click', () => {
    if (!currentId) return;
    toggleScrap(currentId);
  });
  $('#btnCloseStats').addEventListener('click', closeStats);
  $('#statsReset').addEventListener('click', resetStats);
  $('#statsBack').addEventListener('click', closeStats);
  $('#btnCloseScrap').addEventListener('click', closeScrap);
  $('#scrapBack').addEventListener('click', closeScrap);
  $('#scrapMore').addEventListener('click', () => { scrapAll = !scrapAll; renderScraps(); });
  $$('#flowSeg button').forEach((b) => b.addEventListener('click', () => {
    state.flow = b.dataset.flow;
    save();
    renderStats();
  }));
  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape') return;
    if (!$('#settingsPop').hidden) { closeSettings(); return; }
    if (!$('#weekendView').hidden) { xwBlurInput(); $('#weekendView').hidden = true; return; }
    if (!$('#scrapView').hidden) { closeScrap(); return; }
    if (!$('#statsView').hidden) { closeStats(); return; }
    if (!$('#articleView').hidden) { closeArticle(); }
  });

  /* ── 날씨 (네이버 날씨 중계 Worker · 실패하면 기본값) ───────── */
  const weatherIcon = (txt) => {
    const t = String(txt || '');
    if (t.includes('눈')) return '🌨';
    if (t.includes('비') || t.includes('소나기')) return '🌧';
    if (t.includes('흐림')) return '☁️';
    if (t.includes('구름')) return '⛅';
    if (t.includes('맑')) return '☀️';
    return '🌤';
  };

  let liveWeather = null;
  function applyLiveWeather() {
    if (!liveWeather) return;
    const d = liveWeather;
    const min = Math.round(d.today && d.today.min);
    const max = Math.round(d.today && d.today.max);
    $('#wIcon').textContent = weatherIcon(d.current.txt);
    $('#wText').textContent = `${d.current.txt} ${min}°/${max}°`;
    const grade = (d.dust && d.dust.pm10Grade) || (d.pm10Grade) || '—';
    $('#wDust').textContent = grade;
    $('#wDust').style.color = grade === '나쁨' || grade === '매우나쁨' ? '#A83B24' : '#3C6B4E';
  }

  async function loadWeather() {
    try {
      const r = await fetch('https://twilight-salad-4306.psy6742.workers.dev/', { cache: 'no-store' });
      const d = await r.json();
      if (!d || d.ok !== true || !d.current) return;
      liveWeather = d;
      if (isLatest()) applyLiveWeather();   // 지난 호를 보고 있으면 그 호의 날씨를 그대로 둔다
    } catch { /* 네트워크가 없으면 data.js 기본 날씨를 그대로 둔다 */ }
  }

  /* ── 사진 출처 ──────────────────────────────────────── */
  function renderPhotoCredit() {
    const box = $('#photoCredit');
    if (!box || !view.credits) return;
    box.innerHTML = '사진 · Wikimedia Commons — ' + view.credits
      .map((c) => `${esc(c.author)} (${esc(c.lic)})`).join(' · ');
  }

  /* ── 창을 닫을 때 못 올린 기록 바로 보내기 ──────────────── */
  document.addEventListener('pagehide', () => {
    if (!cloudDirty || !cloudReady()) return;
    try {
      fetch(CLOUD_URL + '/backup?app=' + CLOUD_APP, {
        method: 'POST',
        keepalive: true,
        headers: { 'Content-Type': 'application/json', 'X-Backup-Code': cloudCode() },
        body: JSON.stringify({ savedAt: new Date().toISOString(), summary: cbSummary(), payload: exportPayload() })
      });
    } catch {}
  });

  /* ── 시작 ─────────────────────────────────────────── */
  const shelfBtn = $('#btnShelf');
  if (shelfBtn) {
    if (backToShelf()) shelfBtn.hidden = false;
    shelfBtn.addEventListener('click', () => {
      location.href = 'https://psy6742.github.io/reading-calendar/?mode=kid';
    });
  }
  renderTop();
  renderFilters();
  renderLead();
  renderGrid();
  renderBriefs();
  renderWeekBar();
  applySettings();
  bindSettings();
  bindProgress();
  bindIssues();
  bindWeekend();
  renderPhotoCredit();
  loadWeather();
  loadReading(true);
  if (cloudReady()) cbShow('백업 코드가 들어 있어요 · ' + (cloudCfg().at ? '마지막 백업 ' + cbFmt(cloudCfg().at) : '연결을 확인해 보세요'), 'ok');
})();
