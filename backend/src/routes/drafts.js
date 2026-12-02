/* 임시저장 — 딜 등록 화면에서 쓰다 만 글(‘임시저장’ 버튼 · 슬라이드 업로드로 만든 항목).
   서버에 두어 다른 기기에서도 이어 쓴다. 본인 것만 읽고 쓴다(X-User-Id) — 다른 담당자·관리자에게는 내려보내지 않는다.
   id 는 화면이 만든 문자열(담당자 안에서만 고유). 목록에는 본문(data)을 싣지 않는다 — 원본 슬라이드 도형까지 담겨 크다. */
import { Router } from "express";
import { query } from "../db.js";
import { wrap, HttpError, requireUser, clean } from "../lib/http.js";

const r = Router();
const MAX_COUNT = 60;           // 담당자 한 명이 둘 수 있는 건수
const MAX_BYTES = 1_500_000;    // 한 건의 본문 크기(JSON) — 요청 본문 한도(2mb) 안쪽

const draftId = (v) => {
  const id = String(v || "");
  if (!/^[\w-]{1,64}$/.test(id)) throw new HttpError(400, "임시저장 id 가 올바르지 않습니다");
  return id;
};

r.get("/", wrap(async (req, res) => {
  const userId = requireUser(req);
  const { rows } = await query("select id, name, saved_at from drafts where user_id = $1 order by saved_at desc, id", [userId]);
  res.json(rows);
}));

r.get("/:id", wrap(async (req, res) => {
  const userId = requireUser(req);
  const { rows } = await query("select id, name, saved_at, data from drafts where user_id = $1 and id = $2", [userId, draftId(req.params.id)]);
  if (!rows[0]) throw new HttpError(404, "임시저장한 글을 찾을 수 없습니다");
  res.json(rows[0]);
}));

/* 저장(없으면 만들고 있으면 덮어쓴다). saved_at(선택)은 브라우저에만 있던 예전 임시저장을 옮길 때 원래 시각을 살리는 용도 — 미래 시각은 지금으로 맞춘다 */
r.put("/:id", wrap(async (req, res) => {
  const userId = requireUser(req);
  const id = draftId(req.params.id);
  const data = req.body?.data;
  if (!data || typeof data !== "object" || Array.isArray(data)) throw new HttpError(400, "저장할 내용이 없습니다");
  const json = JSON.stringify(data);
  if (Buffer.byteLength(json) > MAX_BYTES) throw new HttpError(413, "임시저장할 내용이 너무 큽니다");
  const name = (clean(req.body?.name) || "(제목 없음)").slice(0, 200);
  const at = req.body?.saved_at ? new Date(req.body.saved_at) : null;
  if (at && Number.isNaN(at.getTime())) throw new HttpError(400, "저장 시각이 올바르지 않습니다");

  const exists = await query("select 1 from drafts where user_id = $1 and id = $2", [userId, id]);
  if (!exists.rows[0]) {
    const { rows } = await query("select count(*)::int as n from drafts where user_id = $1", [userId]);
    if (rows[0].n >= MAX_COUNT) throw new HttpError(409, `임시저장은 ${MAX_COUNT}건까지 둘 수 있습니다. 쓰지 않는 것을 지워 주세요`);
  }
  const { rows } = await query(
    `insert into drafts(user_id, id, name, data, saved_at) values ($1,$2,$3,$4::jsonb, least(coalesce($5::timestamptz, now()), now()))
     on conflict (user_id, id) do update set name = excluded.name, data = excluded.data, saved_at = excluded.saved_at
     returning id, name, saved_at`,
    [userId, id, name, json, at ? at.toISOString() : null]
  );
  res.json(rows[0]);
}));

/* 내 임시저장 전부 삭제 — 슬라이드를 다시 올려 목록을 새로 만들 때 */
r.delete("/", wrap(async (req, res) => {
  const userId = requireUser(req);
  const { rows } = await query("delete from drafts where user_id = $1 returning id", [userId]);
  res.json({ ok: true, deleted: rows.length });
}));

r.delete("/:id", wrap(async (req, res) => {
  const userId = requireUser(req);
  await query("delete from drafts where user_id = $1 and id = $2", [userId, draftId(req.params.id)]);
  res.json({ ok: true });
}));

export default r;
