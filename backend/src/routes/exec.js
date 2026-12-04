/* 경영진 이슈 — 딜마다 생기는 보고 건. 그 딜의 담당자가 경영진에게 올리는 이슈(주제별)와, 그에 대한 경영진의 피드백.
   이슈: 누구나 읽는다. 쓰기는 그 딜의 담당자 또는 관리자(딜은 필수). 고치기 · 지우기 · 완료 처리는 쓴 사람 또는 관리자.
   thread: 이슈마다 시간순으로 쌓이는 기록(exec_issue_feedback). kind = go(진행) · hold(재검토) · comment(경영진 코멘트) · reply(담당자 답글).
           판단(go · hold · comment)은 경영진으로 지정된 사람(users.is_exec)만, 답글은 그 딜의 담당자 · 이슈를 쓴 사람 · 관리자만 남긴다.
           지우기는 쓴 사람 또는 관리자.
   첨부: 판단 · 답글마다 파일(최대 5개, 파일당 15MB — DB 에 보관)과 링크(최대 5개, http/https)를 붙일 수 있다(exec_issue_files).
   경영진도 담당자의 특정 글에 코멘트를 단다(parent_id).
         multipart 로 보낸다: files(파일들) · links(주소 배열의 JSON 글자) · verdict · body. 글과 함께 지워진다.
   경영진 지정: 관리자만(PUT /exec/users/:id). 로그인이 없어 화면에서 그 사람을 고르면 누구나 그 권한으로 쓸 수 있다는 한계는 그대로다. */
import { Router } from "express";
import multer from "multer";
import { query } from "../db.js";
import { wrap, HttpError, requireUser, clean } from "../lib/http.js";
import { canManage, isAdmin } from "../lib/auth.js";
import { ISSUE_CATEGORIES } from "../taxonomy.js";

const r = Router();
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 15 * 1024 * 1024, files: 5 } });
const MAX_LINKS = 5;
const SELECT = `select i.id, i.category, i.title, i.body, i.ask, to_char(i.due_on, 'YYYY-MM-DD') as due_on, i.status, i.deal_id, d.name as deal_name, d.owner_id as deal_owner_id,
                       i.user_id, u.name as user_name, i.created_at, i.updated_at
                from exec_issues i join users u on u.id = i.user_id left join deals d on d.id = i.deal_id`;
const FB = `select f.id, f.issue_id, f.parent_id, f.kind, f.body, f.user_id, u.name as user_name, f.created_at
            from exec_issue_feedback f join users u on u.id = f.user_id`;

const isExec = async (userId) => !!(await query("select is_exec from users where id = $1", [userId])).rows[0]?.is_exec;
const requireExec = async (req) => {
  const userId = requireUser(req);
  if (!(await isExec(userId))) throw new HttpError(403, "경영진으로 지정된 사람만 남길 수 있습니다");
  return userId;
};
const VERDICTS = ["go", "hold"];
const text1000 = (v) => { const t = clean(v); if (t && t.length > 1000) throw new HttpError(400, "1000자까지 쓸 수 있습니다"); return t; };
/* 요청에 딸린 첨부 — 링크는 http/https 주소만 받는다 */
function attachmentsOf(req) {
  let links = req.body?.links ?? [];
  if (typeof links === "string") { try { links = JSON.parse(links); } catch { throw new HttpError(400, "링크 형식이 올바르지 않습니다"); } }
  if (!Array.isArray(links)) throw new HttpError(400, "링크 형식이 올바르지 않습니다");
  if (links.length > MAX_LINKS) throw new HttpError(400, `링크는 ${MAX_LINKS}개까지 붙일 수 있습니다`);
  const urls = links.map((v) => {
    let u;
    try { u = new URL(String(v).trim()); } catch { throw new HttpError(400, "링크 주소가 올바르지 않습니다"); }
    if (!["http:", "https:"].includes(u.protocol) || u.href.length > 2000) throw new HttpError(400, "링크는 http 또는 https 주소만 붙일 수 있습니다");
    return u.href;
  });
  return { files: req.files || [], urls };
}
async function saveAttachments(feedbackId, { files, urls }) {
  for (const f of files) {
    const filename = Buffer.from(f.originalname, "latin1").toString("utf8"); // multer 는 파일명을 latin1 로 읽는다 — 한글 복원
    await query("insert into exec_issue_files(feedback_id, kind, filename, mime, size, data) values ($1,'file',$2,$3,$4,$5)", [feedbackId, filename, f.mimetype, f.size, f.buffer]);
  }
  for (const url of urls) await query("insert into exec_issue_files(feedback_id, kind, url) values ($1,'link',$2)", [feedbackId, url]);
}
/* 어느 글에 다는 글인지(parent_id) — 같은 이슈의 글이어야 하고, 답글에 다는 글은 그 맨 위 글 아래로 모은다(한 단계). 없으면 맨 위 글 */
async function parentOf(v, issueId) {
  if (!v) return null;
  const p = (await query("select id, parent_id from exec_issue_feedback where id = $1 and issue_id = $2", [idOf(v), issueId])).rows[0];
  if (!p) throw new HttpError(400, "글을 달 대상을 찾을 수 없습니다");
  return p.parent_id || p.id;
}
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
  if (due && !/^\d{4}-\d{2}-\d{2}$/.test(due)) throw new HttpError(400, "목표일의 날짜 형식이 올바르지 않습니다");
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
  const files = (await query("select id, feedback_id, kind, filename, mime, size, url from exec_issue_files order by id")).rows;
  const thread = fb.rows.map((f) => ({ ...f, attachments: files.filter((x) => x.feedback_id === f.id) }));
  res.json(issues.rows.map((i) => ({ ...i, feedback: thread.filter((f) => f.issue_id === i.id) })));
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

/* 경영진 판단 — { verdict: "go" 진행 | "hold" 재검토 | 없음(코멘트만), body } · 경영진만.
   재검토와 코멘트만은 내용이 필수. 판단을 바꿔도 앞의 기록은 지우지 않고 새 줄로 쌓는다(thread) */
r.post("/issues/:id/feedback", upload.array("files"), wrap(async (req, res) => {
  const userId = await requireExec(req), id = idOf(req.params.id);
  if (!(await query("select 1 from exec_issues where id = $1", [id])).rows[0]) throw new HttpError(404, "이슈를 찾을 수 없습니다");
  const verdict = req.body?.verdict || null;
  if (verdict && !VERDICTS.includes(verdict)) throw new HttpError(400, "판단 값이 올바르지 않습니다");
  const body = text1000(req.body?.body), att = attachmentsOf(req);
  if (!body && verdict === "hold") throw new HttpError(400, "재검토는 사유를 적어 주세요");
  if (!body && !verdict && !att.files.length && !att.urls.length) throw new HttpError(400, "코멘트 내용을 입력하세요");
  // 특정 글에 다는 코멘트(parent_id)는 판단 없이 — 판단(진행 · 재검토)은 이슈 전체에 대한 것이라 맨 위 글로만 남긴다
  const parentId = verdict ? null : await parentOf(req.body?.parent_id, id);
  const { rows } = await query("insert into exec_issue_feedback(issue_id, parent_id, kind, body, user_id) values ($1,$2,$3,$4,$5) returning id", [id, parentId, verdict || "comment", body, userId]);
  await saveAttachments(rows[0].id, att);
  res.status(201).json({ ok: true });
}));

/* 담당자 글 · 답글 — { body, parent_id? } · 그 딜의 담당자, 이슈를 쓴 사람, 관리자 */
r.post("/issues/:id/replies", upload.array("files"), wrap(async (req, res) => {
  const userId = requireUser(req), id = idOf(req.params.id);
  const { rows } = await query("select i.user_id, d.owner_id from exec_issues i left join deals d on d.id = i.deal_id where i.id = $1", [id]);
  if (!rows[0]) throw new HttpError(404, "이슈를 찾을 수 없습니다");
  const mine = rows[0].user_id === userId || (rows[0].owner_id != null && rows[0].owner_id === userId) || (await isAdmin(userId));
  if (!mine) throw new HttpError(403, "그 딜의 담당자(또는 관리자)만 답글을 달 수 있습니다");
  const body = text1000(req.body?.body), att = attachmentsOf(req);
  if (!body && !att.files.length && !att.urls.length) throw new HttpError(400, "답글 내용을 입력하세요");
  const parentId = await parentOf(req.body?.parent_id, id);
  const fb = await query("insert into exec_issue_feedback(issue_id, parent_id, kind, body, user_id) values ($1,$2,'reply',$3,$4) returning id", [id, parentId, body, userId]);
  await saveAttachments(fb.rows[0].id, att);
  res.status(201).json({ ok: true });
}));

/* 첨부 파일 내려받기 */
r.get("/files/:id", wrap(async (req, res) => {
  const { rows } = await query("select filename, mime, data from exec_issue_files where id = $1 and kind = 'file'", [idOf(req.params.id)]);
  if (!rows[0]) throw new HttpError(404, "파일을 찾을 수 없습니다");
  res.setHeader("Content-Type", rows[0].mime || "application/octet-stream");
  res.setHeader("Content-Disposition", `attachment; filename*=UTF-8''${encodeURIComponent(rows[0].filename)}`);
  res.send(Buffer.from(rows[0].data));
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
