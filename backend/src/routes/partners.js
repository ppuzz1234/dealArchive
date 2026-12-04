/* 외부 파트너 의견 — 딜에 대해 외부 파트너사(운용사 · 증권사 · 판매사 등)가 준 의견을 적어 둔다.
   파트너에게는 계정이 없어(로그인 없음) 화면에서 고른 담당자가 파트너사 이름과 함께 대신 적는다.
   받을 수 있는 딜: 심사 단계로 넘어간 딜부터(심사 · 선정 · 구조화 · 출시). 아이디어 · 보류 단계의 딜에는 적을 수 없다.
     단계 = deals.stage, 비어 있으면 담당자 등급 A + 다른 담당자 투표 3건 이상일 때 심사(frontend lib.js stageOf 와 같은 기준).
   읽기는 누구나. 지우기는 적은 사람 · 그 딜의 담당자 · 관리자. */
import { Router } from "express";
import { query } from "../db.js";
import { wrap, HttpError, requireUser, clean } from "../lib/http.js";
import { canManage } from "../lib/auth.js";

const r = Router();
const STANCES = ["positive", "neutral", "negative"];
const OPEN_STAGES = ["review", "selected", "structuring", "launched"];
const REVIEW_GRADE = "A", REVIEW_MIN_PEERS = 3;
const idOf = (v) => { const n = Number(v); if (!Number.isInteger(n) || n <= 0) throw new HttpError(400, "번호가 올바르지 않습니다"); return n; };

async function dealStage(id) {
  const { rows } = await query(
    `select d.stage, d.owner_id,
            (select v.grade from votes v where v.deal_id = d.id and v.user_id = d.owner_id) as owner_grade,
            (select count(*) from votes v where v.deal_id = d.id and v.user_id is distinct from d.owner_id)::int as peer_votes
       from deals d where d.id = $1`, [id]);
  if (!rows[0]) throw new HttpError(404, "딜을 찾을 수 없습니다");
  const d = rows[0];
  return { ownerId: d.owner_id, stage: d.stage || (d.owner_grade === REVIEW_GRADE && d.peer_votes >= REVIEW_MIN_PEERS ? "review" : "ideation") };
}

r.get("/deals/:id/partner-opinions", wrap(async (req, res) => {
  const { rows } = await query(
    `select p.id, p.deal_id, p.partner, p.stance, p.body, p.user_id, u.name as user_name, p.created_at
       from partner_opinions p left join users u on u.id = p.user_id where p.deal_id = $1 order by p.created_at desc, p.id desc`, [idOf(req.params.id)]);
  res.json(rows);
}));

r.post("/deals/:id/partner-opinions", wrap(async (req, res) => {
  const userId = requireUser(req), id = idOf(req.params.id);
  const { stage } = await dealStage(id);
  if (!OPEN_STAGES.includes(stage)) throw new HttpError(403, "파트너 의견은 심사 단계로 넘어간 딜부터 받을 수 있습니다");
  const partner = clean(req.body?.partner), body = clean(req.body?.body), stance = req.body?.stance;
  if (!partner) throw new HttpError(400, "파트너사 이름을 입력하세요");
  if (!STANCES.includes(stance)) throw new HttpError(400, "의견(긍정 · 중립 · 부정)을 골라 주세요");
  if (!body) throw new HttpError(400, "코멘트를 입력하세요");
  if (partner.length > 60 || body.length > 2000) throw new HttpError(400, "내용이 너무 깁니다");
  const { rows } = await query("insert into partner_opinions(deal_id, partner, stance, body, user_id) values ($1,$2,$3,$4,$5) returning id", [id, partner, stance, body, userId]);
  res.status(201).json({ id: rows[0].id });
}));

r.delete("/partner-opinions/:id", wrap(async (req, res) => {
  const userId = requireUser(req), id = idOf(req.params.id);
  const { rows } = await query("select p.user_id, d.owner_id from partner_opinions p join deals d on d.id = p.deal_id where p.id = $1", [id]);
  if (!rows[0]) throw new HttpError(404, "의견을 찾을 수 없습니다");
  if (rows[0].user_id !== userId && !(await canManage(rows[0].owner_id, userId))) throw new HttpError(403, "적은 사람 또는 딜 담당자(관리자)만 지울 수 있습니다");
  await query("delete from partner_opinions where id = $1", [id]);
  res.json({ ok: true });
}));

export default r;
