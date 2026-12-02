/* 경영진 이슈 — 딜마다 생기는 보고 건. 그 딜의 담당자가 경영진에게 올리는 이슈(주제별)와, 그에 대한 경영진의 피드백.
   이슈: 누구나 읽는다. 쓰기는 그 딜의 담당자 또는 관리자(딜은 필수). 고치기 · 지우기 · 완료 처리는 쓴 사람 또는 관리자.
   피드백: 체크("챙기겠습니다" — 한 사람이 한 이슈에 하나, 다시 누르면 취소)와 코멘트. 경영진으로 지정된 사람(users.is_exec)만 남긴다.
           다른 담당자는 보기만 한다. 코멘트 지우기는 쓴 사람 또는 관리자.
   경영진 지정: 관리자만(PUT /exec/users/:id). 로그인이 없어 화면에서 그 사람을 고르면 누구나 그 권한으로 쓸 수 있다는 한계는 그대로다. */
import { Router } from "express";
import { query } from "../db.js";
import { wrap, HttpError, requireUser, clean } from "../lib/http.js";
import { canManage, isAdmin } from "../lib/auth.js";
import { ISSUE_CATEGORIES } from "../taxonomy.js";

const r = Router();
const SELECT = `select i.id, i.category, i.title, i.body, i.ask, to_char(i.due_on, 'YYYY-MM-DD') as due_on, i.status, i.deal_id, d.name as deal_name, d.owner_id as deal_owner_id,
                       i.user_id, u.name as user_name, i.created_at, i.updated_at
                from exec_issues i join users u on u.id = i.user_id left join deals d on d.id = i.deal_id`;
const FB = `select f.id, f.issue_id, f.kind, f.body, f.user_id, u.name as user_name, f.created_at
            from exec_issue_feedback f join users u on u.id = f.user_id`;

const isExec = async (userId) => !!(await query("select is_exec from users where id = $1", [userId])).rows[0]?.is_exec;
const requireExec = async (req) => {
  const userId = requireUser(req);
  if (!(await isExec(userId))) throw new HttpError(403, "경영진으로 지정된 사람만 남길 수 있습니다");
  return userId;
};
const idOf = (v) => { const n = Number(v); if (!Number.isInteger(n) || n <= 0) throw new HttpError(400, "번호가 올바르지 않습니다"); return n; };

/* 입력 정리 — 딜 · 주제 · 제목 · 내용은 필수. 새로 쓸 때(userId 를 주면)는 그 딜의 담당자 또는 관리자인지도 본다 */
async function fields(body, userId = null) {
  const category = body?.category;
  if (!ISSUE_CATEGORIES.some((c) => c.id === category)) throw new HttpError(400, "주제를 골라 주세요");
  const title = clean(body?.title), text = clean(body?.body), ask = clean(body?.ask);
  if (!title) throw new HttpError(400, "제목을 입력하세요");
  if (!text) throw new HttpError(400, "세부 내용을 입력하세요");
  if (title.length > 120) throw new HttpError(400, "제목은 120자까지 쓸 수 있습니다");
  if (text.length > 4000 || (ask && ask.length > 1000)) throw new HttpError(400, "내용이 너무 깁니다");
  const due = clean(body?.due_on);
  if (due && !/^\d{4}-\d{2}-\d{2}$/.test(due)) throw new HttpError(400, "날짜 형식이 올바르지 않습니다");
  if (!body?.deal_id) throw new HttpError(400, "어느 딜의 이슈인지 골라 주세요");
  const dealId = idOf(body.deal_id);
  const deal = (await query("select owner_id from deals where id = $1", [dealId])).rows[0];
  if (!deal) throw new HttpError(404, "딜을 찾을 수 없습니다");
  if (userId && !(await canManage(deal.owner_id, userId))) throw new HttpError(403, "그 딜의 담당자(또는 관리자)만 이슈를 올릴 수 있습니다");
  const status = body?.status === "done" ? "done" : "open";
  return [category, title, text, ask, due, dealId, status];
}
async function own(id, userId) {
  const { rows } = await query("select user_id from exec_issues where id = $1", [id]);
  if (!rows[0]) throw new HttpError(404, "이슈를 찾을 수 없습니다");
  if (rows[0].user_id !== userId && !(await isAdmin(userId))) throw new HttpError(403, "쓴 사람(또는 관리자)만 고치거나 지울 수 있습니다");
}

/* 전체 이슈 + 각 이슈의 피드백 — 진행 중 먼저, 최근에 고친 순 */
r.get("/issues", wrap(async (_req, res) => {
  const [issues, fb] = await Promise.all([query(`${SELECT} order by (i.status = 'done'), i.updated_at desc, i.id desc`), query(`${FB} order by f.created_at, f.id`)]);
  res.json(issues.rows.map((i) => ({ ...i, feedback: fb.rows.filter((f) => f.issue_id === i.id) })));
}));

r.post("/issues", wrap(async (req, res) => {
  const userId = requireUser(req);
  const v = await fields(req.body, userId);
  const { rows } = await query("insert into exec_issues(category, title, body, ask, due_on, deal_id, status, user_id) values ($1,$2,$3,$4,$5::date,$6,$7,$8) returning id", [...v, userId]);
  res.status(201).json({ id: rows[0].id });
}));

r.put("/issues/:id", wrap(async (req, res) => {
  const userId = requireUser(req), id = idOf(req.params.id);
  await own(id, userId);
  const v = await fields(req.body);
  await query("update exec_issues set category = $1, title = $2, body = $3, ask = $4, due_on = $5::date, deal_id = $6, status = $7, updated_at = now() where id = $8", [...v, id]);
  res.json({ ok: true });
}));

r.delete("/issues/:id", wrap(async (req, res) => {
  const userId = requireUser(req), id = idOf(req.params.id);
  await own(id, userId);
  await query("delete from exec_issues where id = $1", [id]);
  res.json({ ok: true });
}));

/* 체크 켜기/끄기 — { on } · 경영진만 */
r.put("/issues/:id/check", wrap(async (req, res) => {
  const userId = await requireExec(req), id = idOf(req.params.id);
  if (!(await query("select 1 from exec_issues where id = $1", [id])).rows[0]) throw new HttpError(404, "이슈를 찾을 수 없습니다");
  await query("delete from exec_issue_feedback where issue_id = $1 and kind = 'check' and user_id = $2", [id, userId]);
  if (req.body?.on) await query("insert into exec_issue_feedback(issue_id, kind, user_id) values ($1,'check',$2)", [id, userId]);
  res.json({ ok: true, on: !!req.body?.on });
}));

/* 코멘트 — { body } · 경영진만 */
r.post("/issues/:id/comments", wrap(async (req, res) => {
  const userId = await requireExec(req), id = idOf(req.params.id);
  if (!(await query("select 1 from exec_issues where id = $1", [id])).rows[0]) throw new HttpError(404, "이슈를 찾을 수 없습니다");
  const body = clean(req.body?.body);
  if (!body) throw new HttpError(400, "코멘트 내용을 입력하세요");
  if (body.length > 1000) throw new HttpError(400, "코멘트는 1000자까지 쓸 수 있습니다");
  await query("insert into exec_issue_feedback(issue_id, kind, body, user_id) values ($1,'comment',$2,$3)", [id, body, userId]);
  res.status(201).json({ ok: true });
}));

r.delete("/feedback/:id", wrap(async (req, res) => {
  const userId = requireUser(req), id = idOf(req.params.id);
  const { rows } = await query("select user_id from exec_issue_feedback where id = $1", [id]);
  if (!rows[0]) throw new HttpError(404, "피드백을 찾을 수 없습니다");
  if (rows[0].user_id !== userId && !(await isAdmin(userId))) throw new HttpError(403, "쓴 사람만 지울 수 있습니다");
  await query("delete from exec_issue_feedback where id = $1", [id]);
  res.json({ ok: true });
}));

/* 경영진 지정/해제 — { is_exec } · 관리자만 */
r.put("/users/:id", wrap(async (req, res) => {
  const userId = requireUser(req);
  if (!(await isAdmin(userId))) throw new HttpError(403, "관리자만 경영진을 지정할 수 있습니다");
  const { rows } = await query("update users set is_exec = $1 where id = $2 returning id", [!!req.body?.is_exec, idOf(req.params.id)]);
  if (!rows[0]) throw new HttpError(404, "사용자를 찾을 수 없습니다");
  res.json({ ok: true });
}));

export default r;
