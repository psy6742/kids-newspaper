/**
 * ☁️ 클라우드 자동 백업 Worker — v3 (newspaper 추가판)
 * ─────────────────────────────────────────────────────────────────────────
 * 서연 님의 다섯 웹앱 기록을 Cloudflare KV에 백업한다.
 *   reading(독서 캘린더) · growth(성장 캘린더) · morning(등원 대시보드) · class-diary(학급일지) · newspaper(오늘의 신문)
 *
 *  v3 변경: APPS 에 newspaper 를 더했다. 다른 동작·저장 형태는 v2와 같다.
 *
 *  · KV 바인딩 이름: BACKUP_KV
 *  · Secret 이름:    BACKUP_CODE   (앱 설정에 넣는 개인 백업 코드)
 *
 *  ★ 절대 kv.list() · kv.delete() 를 부르지 않는다. kv.get() · kv.put() 만 쓴다.
 *    (kv.list 는 무료 플랜의 '목록 읽기' 한도를 따로 먹는다)
 *
 *  엔드포인트
 *    GET  /health                              → { ok:true, hasCode:Boolean }        (인증 없음)
 *    GET  /backup?app=reading|growth|class-diary|newspaper&meta=1
 *                                              → { ok:true, rev, savedAt, summary }   (가벼운 버전 확인)
 *    GET  /backup?app=reading|growth|class-diary|newspaper → { ok:true, rev, savedAt, summary, payload }
 *    POST /backup?app=reading|growth|class-diary|newspaper → { ok:true, rev, savedAt, summary }
 *    POST /backup?app=morning                  → 최근 3개 시점(슬롯) 보관
 *    GET  /backup?app=morning                  → { ok:true, slots:[{id,label,savedAt,summary}] }
 *    GET  /backup?app=morning&slot=<id>        → { ok:true, slot:{…,payload} }
 *
 *  저장 형태(reading·growth·class-diary·newspaper)
 *    backup:<app>:latest = { rev, savedAt, summary, payload }
 *    rev 는 저장할 때마다 새로 생기는 짧은 버전 표식 — 앱이 5초마다 meta 로만 비교한다.
 *
 *  모든 응답에 CORS 헤더를 붙인다(앱은 GitHub Pages에서 열리므로 다른 출처).
 */

const APPS = ['reading', 'growth', 'morning', 'class-diary', 'newspaper'];
const LATEST_KEY = app => `backup:${app}:latest`;
const MORNING_KEY = 'backup:morning:slots';
const MAX_SLOTS = 3;
const MAX_BYTES = 24 * 1024 * 1024; /* KV 값 한도 25MB — 넘기기 전에 막는다 */

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'Content-Type, X-Backup-Code',
  'Access-Control-Allow-Methods': 'GET, POST, HEAD, OPTIONS',
  'Access-Control-Max-Age': '86400'
};

function json(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: Object.assign({ 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' }, CORS)
  });
}

/* 코드 비교 — 길이·글자 수가 달라도 같은 시간이 걸리도록 한 글자씩 본다 */
function sameCode(given, want) {
  const a = String(given || '');
  const b = String(want || '');
  let diff = a.length ^ b.length;
  const n = Math.max(a.length, b.length);
  for (let i = 0; i < n; i++) diff |= (a.charCodeAt(i) || 0) ^ (b.charCodeAt(i) || 0);
  return diff === 0;
}

function cleanSummary(v) {
  if (v == null) return '';
  if (typeof v === 'string') return v.slice(0, 300);
  try { return JSON.stringify(v).slice(0, 300); } catch (e) { return ''; }
}

function newRev() {
  return Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 8);
}

async function readBody(request) {
  let body;
  try { body = await request.json(); } catch (e) { return { error: 'bad_json' }; }
  if (!body || typeof body !== 'object' || Array.isArray(body)) return { error: 'bad_body' };
  if (!body.payload || typeof body.payload !== 'object') return { error: 'no_payload' };
  let text;
  try { text = JSON.stringify(body.payload); } catch (e) { return { error: 'bad_payload' }; }
  if (text.length > MAX_BYTES) return { error: 'too_large' };
  return {
    slotId: body.slotId != null ? String(body.slotId).slice(0, 64) : '',
    label: body.label != null ? String(body.label).slice(0, 60) : '',
    savedAt: typeof body.savedAt === 'string' && body.savedAt ? body.savedAt : new Date().toISOString(),
    summary: cleanSummary(body.summary),
    payload: body.payload,
    size: text.length
  };
}

/* ── reading · growth · class-diary · newspaper: 마지막 한 벌만 ───── */
async function pushLatest(env, app, request) {
  const data = await readBody(request);
  if (data.error) return json({ ok: false, error: data.error }, data.error === 'too_large' ? 413 : 400);
  const record = {
    rev: newRev(),
    savedAt: data.savedAt,
    summary: data.summary,
    payload: data.payload
  };
  await env.BACKUP_KV.put(LATEST_KEY(app), JSON.stringify(record));
  return json({ ok: true, app, rev: record.rev, savedAt: record.savedAt, summary: record.summary, size: data.size });
}

async function loadLatest(env, app, url) {
  const raw = await env.BACKUP_KV.get(LATEST_KEY(app));
  if (!raw) return json({ ok: false, error: 'empty' }, 404);
  let rec;
  try { rec = JSON.parse(raw); } catch (e) { return json({ ok: false, error: 'broken' }, 500); }
  if (!rec || typeof rec !== 'object') return json({ ok: false, error: 'broken' }, 500);

  const metaOnly = url && url.searchParams.get('meta');
  if (metaOnly) {
    /* 가벼운 응답 — payload 없이 버전만. (5초마다 확인하는 용도) */
    return json({
      ok: true,
      app,
      rev: rec.rev || '',
      savedAt: rec.savedAt || '',
      summary: rec.summary || '',
      size: raw.length
    });
  }
  return json({
    ok: true,
    app,
    rev: rec.rev || '',
    savedAt: rec.savedAt || '',
    summary: rec.summary || '',
    payload: rec.payload || null
  });
}

/* ── morning: 최근 3개 시점(정오 · 자정) ──────────────────────────── */
async function readSlots(env) {
  const raw = await env.BACKUP_KV.get(MORNING_KEY);
  if (!raw) return [];
  try {
    const arr = JSON.parse(raw);
    return Array.isArray(arr) ? arr.filter(s => s && typeof s === 'object') : [];
  } catch (e) { return []; }
}

async function pushMorning(env, request) {
  const data = await readBody(request);
  if (data.error) return json({ ok: false, error: data.error }, data.error === 'too_large' ? 413 : 400);
  const id = data.slotId || `manual-${Date.now()}`;
  const label = data.label || '수동 백업';
  /* 같은 시점(슬롯)을 다시 저장하면 새 칸을 만들지 않고 그 칸만 갱신한다 */
  const list = (await readSlots(env)).filter(s => String(s.id) !== id);
  list.unshift({ id, label, rev: newRev(), savedAt: data.savedAt, summary: data.summary, payload: data.payload });
  const kept = list.slice(0, MAX_SLOTS);
  await env.BACKUP_KV.put(MORNING_KEY, JSON.stringify(kept));
  return json({ ok: true, id, rev: kept[0].rev, label, savedAt: data.savedAt, count: kept.length });
}

async function listMorning(env, url) {
  const list = await readSlots(env);
  const want = url.searchParams.get('slot');
  if (want == null || want === '') {
    return json({
      ok: true,
      slots: list.map(s => ({ id: String(s.id), label: s.label || '', rev: s.rev || '', savedAt: s.savedAt || '', summary: s.summary || '' }))
    });
  }
  const hit = list.find(s => String(s.id) === String(want));
  if (!hit) return json({ ok: false, error: 'empty' }, 404);
  return json({
    ok: true,
    slot: { id: String(hit.id), label: hit.label || '', rev: hit.rev || '', savedAt: hit.savedAt || '', summary: hit.summary || '', payload: hit.payload || null }
  });
}

export default {
  async fetch(request, env) {
    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS });

    const url = new URL(request.url);

    try {
      if (url.pathname === '/health' && (request.method === 'GET' || request.method === 'HEAD')) {
        return json({ ok: true, hasCode: Boolean(env && env.BACKUP_CODE), apps: APPS });
      }
      if (url.pathname !== '/backup') return json({ ok: false, error: 'not_found' }, 404);

      if (!env || !env.BACKUP_CODE) return json({ ok: false, error: 'no_code_configured' }, 500);
      if (!sameCode(request.headers.get('X-Backup-Code'), env.BACKUP_CODE)) {
        return json({ ok: false, error: 'unauthorized' }, 401);
      }
      if (!env.BACKUP_KV) return json({ ok: false, error: 'no_kv_binding' }, 500);

      const app = String(url.searchParams.get('app') || '').toLowerCase();
      if (!APPS.includes(app)) return json({ ok: false, error: 'bad_app' }, 400);

      if (request.method === 'GET' || request.method === 'HEAD') {
        return app === 'morning' ? await listMorning(env, url) : await loadLatest(env, app, url);
      }
      if (request.method === 'POST') {
        return app === 'morning' ? await pushMorning(env, request) : await pushLatest(env, app, request);
      }
      return json({ ok: false, error: 'method_not_allowed' }, 405);
    } catch (e) {
      return json({ ok: false, error: 'server_error', message: String((e && e.message) || e) }, 500);
    }
  }
};
