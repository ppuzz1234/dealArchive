/* 딜의 추진 방식 — 오리지널 · 파트너 · 큐레이션. 모든 딜이 세 방식을 다 갖고 시작하고(처음에는 모두 '검토 중'),
   진행하면서 방식마다 상태를 바꿔 좁혀 간다: 검토 중(open) · 유력(lead) · 제외(dropped) · 확정(chosen).
   단계와 묶지 않는다 — 어느 단계에서든 여러 방식이 함께 열려 있을 수 있고, 어느 단계에서든 필요 없는 방식을 뺄 수 있다.
   확정은 딜마다 하나뿐(다른 방식을 확정하면 앞서 확정한 방식은 '검토 중'으로 돌아간다. 나머지 방식은 건드리지 않는다).
   바꿀 때마다 deal_route_log 에 한 줄 남는다. 읽기는 누구나, 바꾸기는 그 딜의 담당자 또는 관리자. */
import { Router } from "express";
import { db, query } from "../db.js";
import { wrap, HttpError, requireUser, clean } from "../lib/http.js";
import { canManage } from "../lib/auth.js";
import { ROUTES, ROUTE_STATUSES } from "../taxonomy.js";

const r = Router();
const idOf = (v) => { const n = Number(v); if (!Number.isInteger(n) || n <= 0) throw new HttpError(400, "번호가 올바르지 않습니다"); return n; };
const NEED_REASON = new Set(ROUTE_STATUSES.filter((s) => s.reason).map((s) => s.id));

r.get("/deals/:id/routes", wrap(async (req, res) => {
  const id = idOf(req.params.id);
  const [cur, log] = await Promise.all([
    query(`select r.route, r.status, r.reason, r.updated_at, u.name as user_name
             from deal_routes r left join users u on u.id = r.user_id where r.deal_id = $1`, [id]),
    query(`select l.id, l.route, l.from_status, l.to_status, l.reason, l.created_at, u.name as user_name
             from deal_route_log l left join users u on u.id = l.user_id where l.deal_id = $1 order by l.id desc limit 50`, [id]),
  ]);
  // 줄이 없는 방식은 '검토 중' — 항상 세 줄을 정해진 순서로 내보낸다
  const routes = ROUTES.map((x) => cur.rows.find((c) => c.route === x.id) || { route: x.id, status: "open", reason: null, updated_at: null, user_name: null });
  res.json({ routes, log: log.rows });
}));

r.put("/deals/:id/routes/:route", wrap(async (req, res) => {
  const userId = requireUser(req), id = idOf(req.params.id), route = req.params.route;
  if (!ROUTES.some((x) => x.id === route)) throw new HttpError(400, "추진 방식이 올바르지 않습니다");
  const status = clean(req.body?.status), reason = clean(req.body?.reason);
  if (!ROUTE_STATUSES.some((s) => s.id === status)) throw new HttpError(400, "상태가 올바르지 않습니다");
  if (reason && reason.length > 500) throw new HttpError(400, "사유가 너무 깁니다");
  if (NEED_REASON.has(status) && !reason) throw new HttpError(400, "제외하거나 확정할 때는 사유를 적어야 합니다");
  const deal = (await query("select owner_id from deals where id = $1", [id])).rows[0];
  if (!deal) throw new HttpError(404, "딜을 찾을 수 없습니다");
  if (!(await canManage(deal.owner_id, userId))) throw new HttpError(403, "딜 담당자(또는 관리자)만 추진 방식을 바꿀 수 있습니다");

  await db.tx(async (t) => {
    const before = (await t.query("select route, status, reason from deal_routes where deal_id = $1", [id])).rows;
    const was = before.find((b) => b.route === route) || { status: "open", reason: null };
    if (was.status === status && (was.reason || null) === (reason || null)) return; // 바뀐 것이 없다
    const put = (rt, st, why) => t.query(
      `insert into deal_routes(deal_id, route, status, reason, user_id) values ($1,$2,$3,$4,$5)
       on conflict (deal_id, route) do update set status = excluded.status, reason = excluded.reason, user_id = excluded.user_id, updated_at = now()`,
      [id, rt, st, why, userId]);
    const log = (rt, from, to, why) => t.query(
      "insert into deal_route_log(deal_id, route, from_status, to_status, reason, user_id) values ($1,$2,$3,$4,$5,$6)", [id, rt, from, to, why, userId]);
    if (status === "chosen") { // 확정은 하나뿐 — 앞서 확정한 다른 방식은 검토 중으로
      for (const b of before.filter((x) => x.route !== route && x.status === "chosen")) {
        const why = "다른 방식을 확정해 확정이 풀림";
        await put(b.route, "open", why);
        await log(b.route, "chosen", "open", why);
      }
    }
    await put(route, status, reason);
    await log(route, was.status, status, reason);
  });
  res.json({ ok: true });
}));

export default r;
