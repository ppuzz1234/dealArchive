/* 2026-12-04 투표 채우기(요청 171번). 한 번 쓰고 마는 스크립트 — 기록용으로 남긴다.
     node db/migrate-20261204b.js            # 무엇이 바뀔지만 보여 준다(쓰지 않음)
     node db/migrate-20261204b.js --apply    # 한 트랜잭션으로 적용. 넣은 줄을 .data/backups/ 에 JSON 으로 남긴다
   하는 일: 심사일이 2026-11-19 이하인 딜마다, 아직 투표하지 않은 다른 담당자가 그 딜 담당자의 등급(최종 등급)과 같은 등급으로 투표한 것으로 넣는다.
     · 이미 있는 투표는 건드리지 않는다. 담당자 등급이 없는(미투표) 딜은 건너뛴다.
     · 투표자 = 관리자 · 경영진이 아닌 사용자(딜 담당자 본인 제외).
     · 넣는 투표의 시각은 그 딜의 심사일. 의견(comment)은 비운다. */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { db } from "../src/db.js";

const APPLY = process.argv.includes("--apply");
const UNTIL = "2026-11-19";
const rows = async (q, sql, p) => (await q(sql, p)).rows;

async function plan(q) {
  const voters = await rows(q, "select id, name from users where not coalesce(is_admin, false) and not coalesce(is_exec, false) order by id");
  const deals = await rows(q, `select d.id, d.no, d.name, d.status, d.owner_id, to_char(coalesce(d.review_date, d.created_at::date), 'YYYY-MM-DD') as day,
      (select grade from votes v where v.deal_id = d.id and v.user_id = d.owner_id) as grade,
      (select coalesce(array_agg(v.user_id), '{}') from votes v where v.deal_id = d.id) as voted
    from deals d where coalesce(d.review_date, d.created_at::date) <= $1::date order by d.no nulls last, d.id`, [UNTIL]);
  const later = (await rows(q, "select count(*)::int as n from deals where coalesce(review_date, created_at::date) > $1::date", [UNTIL]))[0].n;
  const add = [], skipped = [], untouched = [];
  for (const d of deals) {
    if (!d.grade) { skipped.push(`No.${d.no ?? "-"} ${d.name}: 담당자 등급 없음`); continue; }
    const voted = new Set(d.voted.map(Number));
    const others = voted.size - (voted.has(d.owner_id) ? 1 : 0);
    const miss = voters.filter((u) => u.id !== d.owner_id && !voted.has(u.id));
    if (others && miss.length) untouched.push(`No.${d.no ?? "-"} ${d.name}: 다른 담당자 투표 ${others}건은 그대로, ${miss.length}명 채움`);
    for (const u of miss) add.push({ deal_id: d.id, no: d.no, name: d.name, user_id: u.id, user: u.name, grade: d.grade, day: d.day });
  }
  return { voters, deals, later, add, skipped, untouched };
}

function show(p) {
  console.log(`투표자 ${p.voters.length}명: ${p.voters.map((u) => u.name).join(", ")}`);
  console.log(`대상 딜(심사일 ${UNTIL} 이하) ${p.deals.length}건 · 그 뒤 날짜라 제외 ${p.later}건`);
  const byDeal = new Map();
  for (const a of p.add) byDeal.set(a.deal_id, [...(byDeal.get(a.deal_id) || []), a]);
  console.log(`넣을 투표 ${p.add.length}건 (딜 ${byDeal.size}건)`);
  for (const list of byDeal.values()) console.log(`   No.${list[0].no ?? "-"} ${list[0].name} [${list[0].day}] ${list[0].grade} × ${list.length}명`);
  for (const s of p.untouched) console.log(`   · ${s}`);
  for (const s of p.skipped) console.log(`   · 건너뜀 — ${s}`);
}

const before = await plan(db.query);
console.log(`[${db.kind}${db.schema ? " · " + db.schema : ""}] ${APPLY ? "적용" : "미리 보기(쓰지 않음)"}`);
show(before);
if (!APPLY) process.exit(0);

const dir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../.data/backups");
fs.mkdirSync(dir, { recursive: true });
const stamp = new Date().toISOString().replace(/[-:]/g, "").slice(0, 13);
const file = path.join(dir, `migrate-20261204b-${db.kind}-${stamp}.json`);

let done = [];
await db.tx(async (t) => {
  const p = await plan(t.query); // 트랜잭션 안에서 다시 계산
  for (const a of p.add) {
    const r = await t.query(`insert into votes(deal_id, user_id, grade, created_at, updated_at) values ($1,$2,$3,$4::date,$4::date)
                             on conflict (deal_id, user_id) do nothing returning deal_id`, [a.deal_id, a.user_id, a.grade, a.day]);
    if (r.rows.length) done.push(a);
  }
});
// 되돌리려면 이 파일의 (deal_id, user_id) 줄을 votes 에서 지우면 된다
fs.writeFileSync(file, JSON.stringify({ at: new Date().toISOString(), driver: db.kind, schema: db.schema, inserted_votes: done }, null, 1));
console.log(`✓ 투표 ${done.length}건을 넣음 — 넣은 줄 기록: ${file}`);
show(await plan(db.query));
process.exit(0);
