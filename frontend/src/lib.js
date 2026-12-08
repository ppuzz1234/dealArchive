/* 공용 유틸 — 등급 계산, 분류 이름, 포맷 */

export const GRADE_IDS = ["A", "B+", "B", "C"];
export const GRADE_SCORE = { A: 4, "B+": 3, B: 2, C: 1 };
export const gradeClass = (g) => (g === "B+" ? "g-Bp" : g ? `g-${g}` : "g-none");
export const gradeVar = (g) => `var(--${gradeClass(g)})`;

/* 평균 점수 → 가장 가까운 등급 (백엔드 taxonomy.scoreToGrade 와 동일) */
export const scoreToGrade = (s) => {
  if (s == null || Number.isNaN(s)) return null;
  if (s >= 3.5) return "A";
  if (s >= 2.5) return "B+";
  if (s >= 1.5) return "B";
  return "C";
};

/* 합의 등급 — 투표 평균 */
export const consensus = (deal) => scoreToGrade(deal?.avg_score);

export const gradeDist = (grades = []) => {
  const out = { A: 0, "B+": 0, B: 0, C: 0 };
  for (const g of grades) if (g in out) out[g] += 1;
  return out;
};

/* 전략관점 — 딜의 주 접점 니즈(needs 의 첫 번째)와 그 아래 키워드(need_sub). 니즈가 없으면 null.
   { need, sub, text: "묶음 › 키워드" } — 정의에 없는 id 는 건너뛴다 */
export function needPath(meta, deal) {
  const defs = meta?.needs || [];
  const need = (deal?.needs || []).map((id) => defs.find((n) => n.id === id)).find(Boolean);
  if (!need) return null;
  const sub = need.subs?.find((s) => s.id === deal.need_sub) || null;
  return { need, sub, text: sub ? `${need.name} › ${sub.name}` : need.name };
}

export function catName(meta, cat, sub) {
  const c = meta?.categories.find((x) => x.id === cat);
  if (!c) return cat || "-";
  if (!sub) return c.name;
  return c.subs.find((s) => s.id === sub)?.name || sub;
}

export const fmtDate = (v) => {
  if (!v) return "-";
  const d = new Date(v);
  if (Number.isNaN(d.getTime())) return String(v);
  return `${d.getFullYear()}.${String(d.getMonth() + 1).padStart(2, "0")}.${String(d.getDate()).padStart(2, "0")}`;
};

export const fmtAgo = (v) => {
  const t = new Date(v).getTime();
  const s = (Date.now() - t) / 1000;
  if (s < 60) return "방금";
  if (s < 3600) return `${Math.floor(s / 60)}분 전`;
  if (s < 86400) return `${Math.floor(s / 3600)}시간 전`;
  if (s < 86400 * 7) return `${Math.floor(s / 86400)}일 전`;
  return fmtDate(v);
};

export const fmtSize = (n) => (n < 1024 ? `${n}B` : n < 1024 * 1024 ? `${(n / 1024).toFixed(0)}KB` : `${(n / 1024 / 1024).toFixed(1)}MB`);

export const initials = (name = "") => [...String(name || "?").trim()][0] || "?"; // 썸네일 글자 — 이름(닉네임)의 첫 글자(238번)

/* "해외 사례 / 국내: ..." 형식의 사례 문자열을 해외/국내로 분리 */
export function splitCases(text) {
  if (!text) return [];
  const idx = text.search(/\/\s*국내\s*:/);
  if (idx < 0) return [{ tag: "사례", body: text.trim() }];
  return [
    { tag: "해외", body: text.slice(0, idx).trim() },
    { tag: "국내", body: text.slice(idx).replace(/^\/\s*국내\s*:\s*/, "").trim() },
  ];
}

/* ---------- 일정(딜소싱 마감일 · 심사일) ---------- */
export const SCHEDULE_KINDS = { sourcing: "딜소싱 마감", review: "심사일" };
const WEEKDAYS = ["일", "월", "화", "수", "목", "금", "토"];
const pad2 = (n) => String(n).padStart(2, "0");
export const parseYmd = (s) => { const [y, m, d] = s.split("-").map(Number); return new Date(y, m - 1, d); };
export const toYmd = (dt) => `${dt.getFullYear()}-${pad2(dt.getMonth() + 1)}-${pad2(dt.getDate())}`;
export const fmtMD = (s) => { const d = parseYmd(s); return `${d.getMonth() + 1}.${d.getDate()} (${WEEKDAYS[d.getDay()]})`; };
/* 오늘 기준 남은 일수 — 0이면 당일, 음수면 지남 */
export const ddayOf = (s) => Math.round((parseYmd(s) - parseYmd(toYmd(new Date()))) / 86400000);
export const fmtDday = (n) => (n === 0 ? "D-DAY" : n > 0 ? `D-${n}` : `D+${-n}`);
/* 가장 가까운 다가오는 일정 (schedule 은 날짜순) */
export const upcomingEvent = (schedule, kind) => (schedule || []).find((e) => e.kind === kind && ddayOf(e.date) >= 0) || null;
/* 딜소싱 마감 D-1 · 당일인데 이번 회차에 딜을 올리지 않은 담당자에게 등록을 독려할 일정 */
export function sourcingNudge(schedule, userId) {
  if (!userId) return null;
  const e = upcomingEvent(schedule, "sourcing");
  if (!e) return null;
  const dday = ddayOf(e.date);
  return dday <= 1 && !e.submitted?.includes(userId) ? { ...e, dday } : null;
}

export const avg = (arr) => (arr.length ? arr.reduce((a, b) => a + b, 0) / arr.length : null);

export function metricAverages(meta, deals) {
  const out = {};
  for (const m of meta.metrics) {
    out[m.id] = avg(deals.map((d) => d.metrics?.[m.id]).filter((v) => v != null));
  }
  return out;
}

export const matchesSearch = (d, q) => {
  if (!q) return true;
  const s = q.trim().toLowerCase();
  return [d.name, d.summary, d.cases, d.risks, d.owner_name, d.vehicle, ...(d.tags || [])]
    .filter(Boolean)
    .some((t) => t.toLowerCase().includes(s));
};

/* ---------- 사업 단계 · 종합 점수 (Business Intelligence) ---------- */
/* 단계 — 사람이 지정한 값(deals.stage: 선정·구조화·출시·보류)이 있으면 그 값.
   없으면 자동: 담당자 등급이 A 이고 다른 담당자 투표가 STAGE_REVIEW_MIN_PEERS 건 이상이면 심사, 그 밖에는 모두 아이디어.
   등록 상태(심사중/아카이브)와는 무관하다. (설명 문구는 backend taxonomy.js STAGES) */
export const STAGE_REVIEW_GRADE = "A", STAGE_REVIEW_MIN_PEERS = 3;
export const stageOf = (d) => d.stage || (d.owner_grade === STAGE_REVIEW_GRADE && (d.peer_votes ?? 0) >= STAGE_REVIEW_MIN_PEERS ? "review" : "ideation");
/* 종합 점수 — 6대 지표 평균(1~5). 지표가 하나도 없으면 null */
/* 추진 방식(오리지널 · 파트너 · 큐레이션) — 딜 목록의 routes 는 { 방식: 상태 }, 없는 방식은 검토 중(open) */
export const routeStatus = (d, id) => d?.routes?.[id] || "open";
/* 한 줄 요약 — "파트너 확정" · "오리지널 · 파트너 검토 중" · 모두 제외했으면 "모두 제외" */
export const routeText = (meta, d) => {
  const rs = meta?.routes || [];
  const chosen = rs.find((r) => routeStatus(d, r.id) === "chosen");
  if (chosen) return `${chosen.name} 확정`;
  const alive = rs.filter((r) => routeStatus(d, r.id) !== "dropped");
  if (!alive.length) return rs.length ? "모두 제외" : "";
  return `${alive.map((r) => r.name + (routeStatus(d, r.id) === "lead" ? "(유력)" : "")).join(" · ")} 검토 중`;
};
/* 아카이브 필터 — 방식 id: 그 방식이 아직 살아 있는(제외하지 않은) 딜 · decided: 확정한 딜 · undecided: 아직 확정하지 않은 딜 */
export const matchesRoute = (d, f) => !f || (f === "decided" ? Object.values(d.routes || {}).includes("chosen")
  : f === "undecided" ? !Object.values(d.routes || {}).includes("chosen") : routeStatus(d, f) !== "dropped");

export const scoreOf = (d, meta) => avg(meta.metrics.map((m) => d.metrics?.[m.id]).filter((v) => v != null));
/* 우선순위 매트릭스의 두 축 — 6대 지표를 셋씩 묶은 평균 */
export const ATTRACT_IDS = ["return", "appeal", "synergy"];        // 매력도: 기대수익 · 고객매력도 · 그룹 시너지
export const EASE_IDS = ["stability", "liquidity", "feasibility"]; // 실행 용이성: 안정성 · 유동성 · 실행가능성
export const groupScore = (d, ids) => { const v = ids.map((id) => d.metrics?.[id]); return v.every((x) => x != null) ? avg(v) : null; };

/* ---------- 사용자 유형별 메뉴(요청 174번) ----------
   관리자: 모든 메뉴. 경영진: Executive BI 와 거기서 열리는 화면(딜 상세)만. 그 밖(담당자 · 사용자를 고르지 않은 상태): 대시보드2 · 글로벌 딜 피드 · 담당자를 숨긴다.
   로그인이 없어 접근을 막는 장치는 아니다 — 화면을 정리하는 용도. 사이드바(Shell)와 Executive BI 의 '나가기'가 같이 쓴다 */
export const roleOf = (me) => (me?.is_admin ? "admin" : me?.is_exec ? "exec" : "staff");
export const homeOf = (me) => (roleOf(me) === "exec" ? "/exec" : "/");
const STAFF_HIDDEN = ["/bi", "/feed", "/people"];
export function canOpen(me, path) {
  const role = roleOf(me);
  if (role === "admin") return true;
  // 경영진: 대시보드 · Executive BI · 거기서 여는 딜 상세(216번)
  if (role === "exec") return path === "/" || path === "/exec" || /^\/deals\/\d+\/?$/.test(path);
  return !STAFF_HIDDEN.some((p) => path === p || path.startsWith(p + "/"));
}

/* 중요도 순위 상위 n건의 딜 id — 순위 번호(priority)가 작은 순. 지운 딜 때문에 번호에 빈 자리가 있어도 '앞에서 n건'으로 센다.
   대시보드 딜 맵(상위 딜이 든 묶음 강조)과 아카이브(상위 딜 줄 강조)가 같이 쓴다 */
export const TOP_PRIORITY = 5;
export const topPriorityIds = (deals, n = TOP_PRIORITY) =>
  new Set((deals || []).filter((d) => d.priority != null).sort((a, b) => a.priority - b.priority || a.id - b.id).slice(0, n).map((d) => d.id));
