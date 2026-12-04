/* 딜의 차별성 — 이 딜이 다른 상품과 무엇이 다른지, 담당자가 딜마다 적어 두는 항목(차별점 + 근거 + 근거 링크).
   Executive BI 의 딜 시트 가운데에 나온다. 읽기는 누구나, 쓰기 · 고치기 · 지우기는 그 딜의 담당자 또는 관리자. */
import { Router } from "express";
import { query } from "../db.js";
import { wrap, HttpError, requireUser, clean } from "../lib/http.js";
import { canManage } from "../lib/auth.js";

const r = Router();
const MAX = 8; // 딜마다 최대 항목 수
const idOf = (v) => { const n = Number(v); if (!Number.isInteger(n) || n <= 0) throw new HttpError(400, "번호가 올바르지 않습니다"); return n; };

function fields(body) {
  const point = clean(body?.point), basis = clean(body?.basis);
  if (!point) throw new HttpError(400, "차별점을 입력하세요");
  if (point.length > 120 || (basis && basis.length > 1000)) throw new HttpError(400, "내용이 너무 깁니다");
  let url = clean(body?.url);
  if (url) {
    let u;
    try { u = new URL(url); } catch { throw new HttpError(400, "근거 링크 주소가 올바르지 않습니다"); }
    if (!["http:", "https:"].includes(u.protocol) || u.href.length > 2000) throw new HttpError(400, "근거 링크는 http 또는 https 주소만 넣을 수 있습니다");
    url = u.href;
  }
  return [point, basis, url];
}
async function ownerOf(dealId, userId) {
  const { rows } = await query("select owner_id from deals where id = $1", [dealId]);
  if (!rows[0]) throw new HttpError(404, "딜을 찾을 수 없습니다");
  if (!(await canManage(rows[0].owner_id, userId))) throw new HttpError(403, "딜 담당자(또는 관리자)만 차별성을 적을 수 있습니다");
}

r.get("/deals/:id/diffs", wrap(async (req, res) => {
  const { rows } = await query("select id, deal_id, point, basis, url, user_id, created_at from deal_diffs where deal_id = $1 order by id", [idOf(req.params.id)]);
  res.json(rows);
}));

r.post("/deals/:id/diffs", wrap(async (req, res) => {
  const userId = requireUser(req), id = idOf(req.params.id);
  await ownerOf(id, userId);
  const v = fields(req.body);
  if ((await query("select count(*)::int as n from deal_diffs where deal_id = $1", [id])).rows[0].n >= MAX) throw new HttpError(400, `차별성은 딜마다 ${MAX}개까지 적을 수 있습니다`);
  const { rows } = await query("insert into deal_diffs(deal_id, point, basis, url, user_id) values ($1,$2,$3,$4,$5) returning id", [id, ...v, userId]);
  res.status(201).json({ id: rows[0].id });
}));

async function target(id, userId) {
  const { rows } = await query("select deal_id from deal_diffs where id = $1", [id]);
  if (!rows[0]) throw new HttpError(404, "항목을 찾을 수 없습니다");
  await ownerOf(rows[0].deal_id, userId);
}
r.put("/diffs/:id", wrap(async (req, res) => {
  const userId = requireUser(req), id = idOf(req.params.id);
  await target(id, userId);
  await query("update deal_diffs set point = $1, basis = $2, url = $3 where id = $4", [...fields(req.body), id]);
  res.json({ ok: true });
}));
r.delete("/diffs/:id", wrap(async (req, res) => {
  const userId = requireUser(req), id = idOf(req.params.id);
  await target(id, userId);
  await query("delete from deal_diffs where id = $1", [id]);
  res.json({ ok: true });
}));

export default r;
