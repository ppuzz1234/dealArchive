import { Router } from "express";
import multer from "multer";
import { query, db } from "../db.js";
import { wrap, HttpError, currentUserId, requireUser, clean } from "../lib/http.js";
import { similarDeals } from "../lib/similarity.js";
import { maskDeal } from "../lib/visibility.js";
import { canManage } from "../lib/auth.js";
import { METRICS, GRADES, STATUSES, STAGES, NEEDS, isValidNeedSub, REGIONS, scoreToGrade } from "../taxonomy.js";
import { allCategories, isValidIn } from "../lib/categories.js";

const r = Router();
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 15 * 1024 * 1024, files: 10 } });

const GRADE_SCORE_SQL = `case v.grade when 'A' then 4 when 'B+' then 3 when 'B' then 2 else 1 end`;

/* 담당자 본인을 제외한 투표 수 — 담당자 등급 공개 조건(lib/visibility.js) */
const PEER_VOTES_SQL = `(select count(*) from votes v where v.deal_id = d.id and v.user_id is distinct from d.owner_id)::int`;

/* 목록/상세 공용 SELECT — 투표 집계·Q&A·첨부 카운트 포함.
   응답으로 내보내기 전에 반드시 maskDeal 을 거친다(담당자 등급 비공개 처리). */
const DEAL_SELECT = `
  select d.id, d.no, d.name, d.summary, d.structure, d.cases, d.risks, d.category, d.subcategory, d.region,
         d.vehicle, d.sourcing_model, d.target_return, d.horizon, d.liquidity_terms, d.min_ticket,
         d.grade_reason, d.next_action, d.tags, d.metrics, d.metrics_estimated, d.status, d.stage, d.needs, d.need_sub, d.priority, d.owner_id,
         to_char(d.review_date, 'YYYY-MM-DD') as review_date, d.created_at, d.updated_at,
         u.name as owner_name,
         (select count(*) from votes v where v.deal_id = d.id)::int as vote_count,
         (select avg(${GRADE_SCORE_SQL}) from votes v where v.deal_id = d.id)::float as avg_score,
         (select coalesce(json_agg(v.grade), '[]'::json) from votes v where v.deal_id = d.id) as grades,
         (select v.grade from votes v where v.deal_id = d.id and v.user_id = d.owner_id) as owner_grade,
         ${PEER_VOTES_SQL} as peer_votes,
         (select v.grade from votes v where v.deal_id = d.id and v.user_id = $1) as my_grade,
         (select count(*) from questions q where q.deal_id = d.id)::int as question_count,
         (select count(*) from questions q where q.deal_id = d.id
            and not exists (select 1 from answers a where a.question_id = q.id))::int as open_questions,
         (select count(*) from attachments a where a.deal_id = d.id)::int as attachment_count,
         (select coalesce(json_object_agg(dr.route, dr.status), '{}'::json) from deal_routes dr where dr.deal_id = d.id) as routes
    from deals d left join users u on u.id = d.owner_id`;

/* 단건에는 상품화 방안(plan)·원본 슬라이드(slides)를 붙인다 — 크기가 커서 목록(DEAL_SELECT)에는 싣지 않는다 */
async function loadDeal(id, userId) {
  const { rows } = await query(`${DEAL_SELECT} where d.id = $2`, [userId, id]);
  if (!rows[0]) throw new HttpError(404, "딜을 찾을 수 없습니다");
  const extra = await query("select plan, slides from deals where id = $1", [id]);
  return { ...maskDeal(rows[0], userId), plan: extra.rows[0]?.plan ?? null, slides: extra.rows[0]?.slides ?? null };
}

/* 입력 정리 — 화면 양식(resume형)의 필드만 허용 */
const TEXT_FIELDS = ["name", "summary", "structure", "cases", "risks", "region", "vehicle", "sourcing_model",
  "target_return", "horizon", "liquidity_terms", "min_ticket", "grade_reason", "next_action"];

/* 슬라이드에서 읽어 온 JSON(상품화 방안 · 원본 슬라이드 도형) — 형태와 크기만 확인한다 */
const JSON_FIELDS = { plan: 60_000, slides: 900_000 };
function jsonField(name, v) {
  if (v == null) return null;
  const ok = name === "slides" ? Array.isArray(v) && v.length <= 4 && v.every((s) => s && Array.isArray(s.items)) : typeof v === "object" && !Array.isArray(v);
  const text = ok ? JSON.stringify(v) : "";
  if (!ok || text.length > JSON_FIELDS[name]) throw new HttpError(400, name === "plan" ? "상품화 방안 형식이 올바르지 않습니다" : "원본 슬라이드 데이터가 올바르지 않거나 너무 큽니다");
  return text;
}

/* cats: 기본 + 추가 분류(lib/categories.js allCategories) — 분류 값을 볼 때만 쓴다 */
function normalize(body, { partial, cats }) {
  const out = {};
  for (const f of Object.keys(JSON_FIELDS)) if (f in body) out[f] = jsonField(f, body[f]);
  for (const f of TEXT_FIELDS) if (!partial || f in body) out[f] = clean(body[f]);
  if (!partial || "category" in body || "subcategory" in body) {
    if (!isValidIn(cats, body.category, body.subcategory)) throw new HttpError(400, "분류(대분류/소분류)가 올바르지 않습니다");
    out.category = body.category;
    out.subcategory = clean(body.subcategory);
  }
  if (out.region && !REGIONS.includes(out.region)) throw new HttpError(400, "지역 값이 올바르지 않습니다");
  if (!partial || "tags" in body) {
    out.tags = Array.isArray(body.tags) ? body.tags.map(clean).filter(Boolean).slice(0, 12) : [];
  }
  if (!partial || "metrics" in body) {
    const m = {};
    for (const { id } of METRICS) {
      const v = Number(body.metrics?.[id]);
      if (Number.isFinite(v) && v >= 1 && v <= 5) m[id] = Math.round(v);
    }
    out.metrics = m;
  }
  if ("status" in body) {
    if (!STATUSES.some((s) => s.id === body.status)) throw new HttpError(400, "상태 값이 올바르지 않습니다");
    out.status = body.status;
  }
  // 사업 단계(BI 파이프라인) — 사람이 지정하는 단계만 받는다. 비우면(null) 등록 상태를 따른다
  if ("stage" in body) {
    const st = clean(body.stage) || null;
    if (st && !STAGES.some((s) => s.id === st && s.manual)) throw new HttpError(400, "단계 값이 올바르지 않습니다");
    out.stage = st;
  }
  // 고객 니즈(BI 전략적 접근) — 정의된 니즈 id 만, 중복 없이. 첫 번째가 주 접점. 빈 배열은 '사람이 비움'
  if ("needs" in body) {
    if (!Array.isArray(body.needs) || body.needs.some((n) => !NEEDS.some((x) => x.id === n))) throw new HttpError(400, "니즈 값이 올바르지 않습니다");
    out.needs = [...new Set(body.needs)];
  }
  // 전략관점 키워드 — 주 접점 니즈의 키워드인지는 니즈를 아는 쪽(등록 · 수정)에서 본다(needSubFor)
  if ("need_sub" in body) out.need_sub = clean(body.need_sub) || null;
  if ("review_date" in body) out.review_date = clean(body.review_date);
  if (!partial && !out.name) throw new HttpError(400, "상품명은 필수입니다");
  if (partial && "name" in out && !out.name) throw new HttpError(400, "상품명은 비울 수 없습니다");
  return out;
}

/* 키워드(need_sub)를 주 접점 니즈에 맞춘다 — 보낸 키워드가 그 니즈의 것이 아니면 400,
   니즈만 바꿔 예전 키워드가 맞지 않게 되면 비운다. d = normalize 결과, before = 지금 저장된 값(등록이면 없음) */
function needSubFor(d, before) {
  const primary = ("needs" in d ? d.needs : before?.needs || [])[0];
  if ("need_sub" in d) {
    if (d.need_sub && !isValidNeedSub(primary, d.need_sub)) throw new HttpError(400, "키워드가 주 접점 니즈와 맞지 않습니다");
  } else if ("needs" in d && before?.need_sub && !isValidNeedSub(primary, before.need_sub)) d.need_sub = null;
}

const validGrade = (g) => GRADES.some((x) => x.id === g);

// ---------- 목록 ----------
r.get("/", wrap(async (req, res) => {
  const userId = currentUserId(req);
  const params = [userId];
  let where = "";
  if (req.query.status) { params.push(req.query.status); where = ` where d.status = $${params.length}`; }
  const { rows } = await query(`${DEAL_SELECT}${where} order by d.id`, params);
  res.json(rows.map((d) => maskDeal(d, userId)));
}));

// ---------- 중요도 순위 바꾸기 (아카이브 '중요도' 보기에서 줄을 끌어다 놓을 때) ----------
/* body.ids = 화면에 보이던 딜을 새 순서대로(가장 중요한 것부터). 그 딜들이 지금 차지한 순위 번호들을 작은 것부터 새 순서에 다시 나눠 준다.
   필터로 일부만 보고 옮겨도 보이지 않던 딜의 순위는 그대로다. 새 딜은 맨 뒤 번호로 들어온다(POST /). */
r.put("/priority", wrap(async (req, res) => {
  requireUser(req);
  const ids = Array.isArray(req.body?.ids) ? req.body.ids.map(Number) : [];
  if (ids.length < 2 || ids.some((n) => !Number.isInteger(n) || n <= 0) || new Set(ids).size !== ids.length) throw new HttpError(400, "순서를 바꿀 딜 목록이 올바르지 않습니다");
  await db.tx(async (t) => {
    const { rows } = await t.query("select id, priority from deals where id = any($1::int[]) for update", [ids]);
    if (rows.length !== ids.length) throw new HttpError(404, "딜을 찾을 수 없습니다. 화면을 새로 고쳐 주세요");
    if (rows.some((d) => d.priority == null)) throw new HttpError(409, "아직 순위가 없는 딜이 있습니다. 화면을 새로 고쳐 주세요");
    const slots = rows.map((d) => d.priority).sort((a, b) => a - b);
    await t.query("update deals d set priority = x.p from unnest($1::int[], $2::int[]) as x(id, p) where d.id = x.id", [ids, slots]);
  });
  res.json({ ok: true });
}));

// ---------- 묶음별 담당자 등급 평균 (대시보드 딜 맵 색) ----------
/* { [묶음 id]: 등급 } — 기본은 대분류별, ?by=need 는 주 접점 니즈(needs 의 첫 번째)별이고 니즈가 없는 딜은 'none'.
   등급이 있는 딜이 없는 묶음은 빠진다.
   비공개 담당자 등급도 포함하는 유일한 예외(lib/visibility.js). 딜별 값·평균 점수·건수는 내려보내지 않는다. */
r.get("/owner-grades", wrap(async (req, res) => {
  const key = req.query.by === "need" ? "coalesce(d.needs[1], 'none')" : "d.category";
  const { rows } = await query(
    `select ${key} as k, avg(${GRADE_SCORE_SQL})::float as score
       from deals d join votes v on v.deal_id = d.id and v.user_id = d.owner_id
      group by 1`
  );
  res.json(Object.fromEntries(rows.map((x) => [x.k, scoreToGrade(x.score)])));
}));

// ---------- 담당자 등급별 딜 수 (대시보드 A등급 수 · 등급 분포) ----------
/* { total: { A, B+, B, C, none }, byCategory: { [대분류 id]: 같은 모양 }, byNeed: { [니즈 id | none]: 같은 모양 } } — none 은 담당자 등급이 없는 딜.
   시트의 등급(= 담당자 등급)과 같은 수가 누구에게나 보이도록 비공개 담당자 등급도 건수에 넣는다(lib/visibility.js 의 두 번째 예외).
   어느 딜이 어떤 등급인지는 내려보내지 않는다. */
r.get("/owner-grade-counts", wrap(async (req, res) => {
  const { rows } = await query(
    `select d.category as k, coalesce(v.grade, 'none') as g, count(*)::int as n
       from deals d left join votes v on v.deal_id = d.id and v.user_id = d.owner_id
      group by 1, 2`
  );
  const blank = () => ({ A: 0, "B+": 0, B: 0, C: 0, none: 0 });
  const total = blank(), byCategory = {}, byNeed = {};
  for (const x of rows) {
    if (!(x.g in total)) continue;
    total[x.g] += x.n;
    (byCategory[x.k] ||= blank())[x.g] += x.n;
  }
  // 주 접점 니즈(needs 의 첫 번째)별 — 대시보드 전략관점 딜 맵의 등급 구성 막대. 니즈가 없는 딜은 'none'
  const need = await query(
    `select coalesce(d.needs[1], 'none') as k, coalesce(v.grade, 'none') as g, count(*)::int as n
       from deals d left join votes v on v.deal_id = d.id and v.user_id = d.owner_id
      group by 1, 2`
  );
  for (const x of need.rows) if (x.g in total) (byNeed[x.k] ||= blank())[x.g] += x.n;
  res.json({ total, byCategory, byNeed });
}));

// ---------- 상세 (투표·Q&A·첨부·유사 딜 포함) ----------
r.get("/:id", wrap(async (req, res) => {
  const id = Number(req.params.id);
  const userId = currentUserId(req);
  const deal = await loadDeal(id, userId);
  const [votes, qs, ans, files, all, notes] = await Promise.all([
    query(`select v.id, v.user_id, u.name as user_name, v.grade, v.comment, v.updated_at
             from votes v join users u on u.id = v.user_id where v.deal_id = $1 order by v.updated_at desc`, [id]),
    query(`select q.id, q.user_id, u.name as user_name, q.body, q.created_at, q.edited_at
             from questions q join users u on u.id = q.user_id where q.deal_id = $1 order by q.created_at desc`, [id]),
    query(`select a.id, a.question_id, a.user_id, u.name as user_name, a.body, a.created_at, a.edited_at
             from answers a join users u on u.id = a.user_id
            where a.question_id in (select id from questions where deal_id = $1) order by a.created_at`, [id]),
    query(`select a.id, a.filename, a.mime, a.size, a.user_id, u.name as user_name, a.created_at
             from attachments a left join users u on u.id = a.user_id where a.deal_id = $1 order by a.created_at desc`, [id]),
    query(`select id, category, subcategory, region, vehicle, metrics from deals`),
    stageNotes(id),
  ]);
  // 비공개 상태인 담당자 등급은 투표 목록에서도 제외
  const visibleVotes = deal.self_hidden ? votes.rows.filter((v) => v.user_id !== deal.owner_id) : votes.rows;
  const questions = qs.rows.map((q) => ({ ...q, answers: ans.rows.filter((a) => a.question_id === q.id) }));
  res.json({
    ...deal,
    votes: visibleVotes,
    questions,
    attachments: files.rows,
    stage_notes: notes,
    similar: similarDeals(deal, all.rows),
  });
}));

// ---------- 등록 (신규 온보딩 → 심사중) ----------
r.post("/", wrap(async (req, res) => {
  const userId = requireUser(req);
  const d = normalize(req.body || {}, { partial: false, cats: await allCategories() });
  needSubFor(d, null);
  const grade = req.body?.grade;
  if (grade && !validGrade(grade)) throw new HttpError(400, "등급은 A, B+, B, C 중 하나입니다");
  const id = await db.tx(async (t) => {
    const ins = await t.query(
      `insert into deals(name, summary, structure, cases, risks, category, subcategory, region, vehicle, sourcing_model,
                         target_return, horizon, liquidity_terms, min_ticket, grade_reason, next_action, tags, metrics,
                         metrics_estimated, status, owner_id, review_date, plan, slides, needs, need_sub, priority)
       values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,false,'review',$19,coalesce($20::date, current_date),$21,$22,$23,$24,
               (select coalesce(max(priority), 0) + 1 from deals))
       returning id`,
      [d.name, d.summary, d.structure, d.cases, d.risks, d.category, d.subcategory, d.region, d.vehicle, d.sourcing_model,
       d.target_return, d.horizon, d.liquidity_terms, d.min_ticket, d.grade_reason, d.next_action, d.tags,
       JSON.stringify(d.metrics), userId, d.review_date || null, d.plan ?? null, d.slides ?? null, d.needs ?? null, d.need_sub ?? null]
    );
    const newId = ins.rows[0].id;
    if (grade) await t.query("insert into votes(deal_id, user_id, grade) values ($1,$2,$3)", [newId, userId, grade]);
    return newId;
  });
  res.status(201).json(await loadDeal(id, userId));
}));

// ---------- 수정 ----------
r.put("/:id", wrap(async (req, res) => {
  const userId = requireUser(req);
  const id = Number(req.params.id);
  const before = await loadDeal(id, userId);
  const d = normalize(req.body || {}, { partial: true, cats: await allCategories() });
  needSubFor(d, before);
  // 아카이브로 옮기면 담당자 등급이 모두에게 공개되므로(lib/visibility.js) 상태는 담당자만 바꾼다
  if ("status" in d && d.status !== before.status && before.owner_id != null && !(await canManage(before.owner_id, userId))) {
    throw new HttpError(403, "딜 상태는 담당자(또는 관리자)만 바꿀 수 있습니다");
  }
  const sets = [];
  const params = [];
  for (const [k, v] of Object.entries(d)) {
    params.push(k === "metrics" ? JSON.stringify(v) : v);
    sets.push(`${k} = $${params.length}${k === "review_date" ? "::date" : ""}`);
  }
  if ("metrics" in d) sets.push("metrics_estimated = false");
  if (!sets.length) throw new HttpError(400, "변경할 항목이 없습니다");
  sets.push("updated_at = now()");
  params.push(id);
  await query(`update deals set ${sets.join(", ")} where id = $${params.length}`, params);
  res.json(await loadDeal(id, userId));
}));

r.delete("/:id", wrap(async (req, res) => {
  const userId = requireUser(req);
  const deal = await loadDeal(Number(req.params.id), userId);
  if (!(await canManage(deal.owner_id, userId))) throw new HttpError(403, "딜 담당자(또는 관리자)만 삭제할 수 있습니다");
  await query("delete from deals where id = $1", [deal.id]);
  res.json({ ok: true });
}));

// ---------- 투표 (1인 1표, 재투표 시 덮어쓰기) ----------
r.put("/:id/vote", wrap(async (req, res) => {
  const userId = requireUser(req);
  const id = Number(req.params.id);
  const { grade, comment } = req.body || {};
  if (!validGrade(grade)) throw new HttpError(400, "등급은 A, B+, B, C 중 하나입니다");
  await loadDeal(id, userId);
  await query(
    `insert into votes(deal_id, user_id, grade, comment) values ($1,$2,$3,$4)
     on conflict (deal_id, user_id) do update set grade = excluded.grade, comment = excluded.comment, updated_at = now()`,
    [id, userId, grade, clean(comment)]
  );
  res.json({ ok: true });
}));

r.delete("/:id/vote", wrap(async (req, res) => {
  const userId = requireUser(req);
  await query("delete from votes where deal_id = $1 and user_id = $2", [Number(req.params.id), userId]);
  res.json({ ok: true });
}));

// ---------- Q&A ----------
r.post("/:id/questions", wrap(async (req, res) => {
  const userId = requireUser(req);
  const body = clean(req.body?.body);
  if (!body) throw new HttpError(400, "질문 내용을 입력하세요");
  const id = Number(req.params.id);
  await loadDeal(id, userId);
  const { rows } = await query("insert into questions(deal_id, user_id, body) values ($1,$2,$3) returning id", [id, userId, body]);
  res.status(201).json({ id: rows[0].id });
}));

// ---------- 단계별 추진 기록 (의사결정·주요 사항) ----------
/* 누구나 읽고, 쓰기는 딜 담당자만(담당자가 없는 딜은 담당자를 선택한 누구나). 단계는 STAGES 의 id 아무거나 — 아직 가지 않은 단계에 계획을 적어 둘 수도 있다 */
const NOTE_KINDS = ["decision", "note"];
async function stageNotes(dealId) {
  const { rows } = await query(
    `select n.id, n.stage, n.kind, n.body, to_char(n.noted_on, 'YYYY-MM-DD') as noted_on, n.user_id, u.name as user_name, n.created_at, n.updated_at
       from stage_notes n left join users u on u.id = n.user_id
      where n.deal_id = $1 order by n.noted_on, n.id`, [dealId]);
  return rows;
}
function noteInput(body) {
  const stage = clean(body?.stage), kind = clean(body?.kind) || "note", text = clean(body?.body), on = clean(body?.noted_on);
  if (!STAGES.some((s) => s.id === stage)) throw new HttpError(400, "단계 값이 올바르지 않습니다");
  if (!NOTE_KINDS.includes(kind)) throw new HttpError(400, "기록 종류가 올바르지 않습니다");
  if (!text) throw new HttpError(400, "내용을 입력하세요");
  if (text.length > 2000) throw new HttpError(400, "내용은 2,000자까지 적을 수 있습니다");
  if (on && !/^\d{4}-\d{2}-\d{2}$/.test(on)) throw new HttpError(400, "날짜 형식이 올바르지 않습니다");
  return { stage, kind, text, on };
}
async function requireNoteWriter(req) {
  const userId = requireUser(req);
  const deal = await loadDeal(Number(req.params.id), userId);
  if (deal.owner_id != null && !(await canManage(deal.owner_id, userId))) throw new HttpError(403, "추진 기록은 딜 담당자(또는 관리자)만 쓸 수 있습니다");
  return { userId, deal };
}

r.get("/:id/stage-notes", wrap(async (req, res) => {
  const id = Number(req.params.id);
  await loadDeal(id, currentUserId(req));
  res.json(await stageNotes(id));
}));

r.post("/:id/stage-notes", wrap(async (req, res) => {
  const { userId, deal } = await requireNoteWriter(req);
  const n = noteInput(req.body);
  const { rows } = await query(
    "insert into stage_notes(deal_id, stage, kind, body, noted_on, user_id) values ($1,$2,$3,$4,coalesce($5::date, current_date),$6) returning id",
    [deal.id, n.stage, n.kind, n.text, n.on, userId]);
  res.status(201).json({ id: rows[0].id });
}));

r.put("/:id/stage-notes/:nid", wrap(async (req, res) => {
  const { deal } = await requireNoteWriter(req);
  const n = noteInput(req.body);
  const { rows } = await query(
    "update stage_notes set stage = $1, kind = $2, body = $3, noted_on = coalesce($4::date, noted_on), updated_at = now() where id = $5 and deal_id = $6 returning id",
    [n.stage, n.kind, n.text, n.on, Number(req.params.nid), deal.id]);
  if (!rows[0]) throw new HttpError(404, "기록을 찾을 수 없습니다");
  res.json({ ok: true });
}));

r.delete("/:id/stage-notes/:nid", wrap(async (req, res) => {
  const { deal } = await requireNoteWriter(req);
  const { rows } = await query("delete from stage_notes where id = $1 and deal_id = $2 returning id", [Number(req.params.nid), deal.id]);
  if (!rows[0]) throw new HttpError(404, "기록을 찾을 수 없습니다");
  res.json({ ok: true });
}));

// ---------- 첨부파일 ----------
r.post("/:id/attachments", upload.array("files"), wrap(async (req, res) => {
  const userId = requireUser(req);
  const id = Number(req.params.id);
  await loadDeal(id, userId);
  for (const f of req.files || []) {
    // multer는 latin1로 파일명을 해석하므로 한글 파일명 복원
    const filename = Buffer.from(f.originalname, "latin1").toString("utf8");
    await query(
      "insert into attachments(deal_id, user_id, filename, mime, size, data) values ($1,$2,$3,$4,$5,$6)",
      [id, userId, filename, f.mimetype, f.size, f.buffer]
    );
  }
  res.status(201).json({ ok: true, count: (req.files || []).length });
}));

export default r;
