/* 2026-12-04 시트 → 시스템 이관(요청 168번). 한 번 쓰고 마는 스크립트 — 기록용으로 남긴다.
     node db/migrate-20261204.js            # 무엇이 바뀔지만 보여 준다(쓰지 않음)
     node db/migrate-20261204.js --apply    # 한 트랜잭션으로 적용. 적용 전에 바뀔 줄을 .data/backups/ 에 JSON 으로 남긴다
   하는 일(요청한 것만):
     1) No.1~42 — 딜 담당자의 투표(= 최종 등급)를 시트의 등급으로 맞춘다. 다른 담당자의 투표는 건드리지 않는다. 시트가 TBD 인 딜은 그대로 둔다.
     2) No.43~49 — DB에 그 번호가 없으면 새 딜로 넣는다(심사중 상태, 시트 등급 = 담당자 투표). 내용은 db/seed-data.js.
     3) 경영진 이슈 보고에 달린 코멘트(판단 · 코멘트 · 답글과 그 첨부)를 모두 지운다. 이슈 자체는 남긴다. 옛 표 exec_feedback 의 코멘트도 지운다. */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { db } from "../src/db.js";
import { insertSheetDeal } from "../src/bootstrap.js";
import { DEALS } from "./seed-data.js";

const APPLY = process.argv.includes("--apply");
const NEW_FROM = 43;
const rows = async (q, sql, p) => (await q(sql, p)).rows;

async function plan(q) {
  const cur = await rows(q, `select d.id, d.no, d.name, d.owner_id, u.name as owner,
      (select grade from votes v where v.deal_id = d.id and v.user_id = d.owner_id) as grade
    from deals d left join users u on u.id = d.owner_id where d.no is not null order by d.no`);
  const byNo = new Map(cur.map((d) => [d.no, d]));
  const grades = [], skipped = [];
  for (const s of DEALS.filter((d) => d.no < NEW_FROM)) {
    const d = byNo.get(s.no);
    if (!d) { skipped.push(`No.${s.no} ${s.name}: DB에 없음`); continue; }
    if (!s.grade) { if (d.grade) skipped.push(`No.${s.no} ${d.name}: 시트는 TBD, 시스템의 ${d.grade} 는 그대로 둠`); continue; }
    if (d.owner_id == null) { skipped.push(`No.${s.no} ${d.name}: 담당자가 없어 건너뜀`); continue; }
    if (d.owner !== s.owner) skipped.push(`(참고) No.${s.no} ${d.name}: 시트 담당자 ${s.owner} ≠ 시스템 담당자 ${d.owner} — 시스템 담당자의 등급을 바꿈`);
    if (d.grade !== s.grade) grades.push({ id: d.id, no: s.no, name: d.name, owner_id: d.owner_id, owner: d.owner, from: d.grade, to: s.grade });
  }
  const add = DEALS.filter((d) => d.no >= NEW_FROM && !byNo.has(d.no));
  const has = async (t) => (await rows(q, "select to_regclass($1) as t", [`${db.schema ? db.schema + "." : ""}${t}`]))[0].t != null;
  const count = async (t) => ((await has(t)) ? (await rows(q, `select count(*)::int as n from ${t}`))[0].n : null);
  return { grades, skipped, add, counts: { feedback: await count("exec_issue_feedback"), files: await count("exec_issue_files"), legacy: await count("exec_feedback"), issues: await count("exec_issues") } };
}

function show(p) {
  console.log(`1) 최종 등급을 시트 값으로: ${p.grades.length}건`);
  for (const g of p.grades) console.log(`   No.${g.no} ${g.name} (${g.owner}): ${g.from || "미투표"} → ${g.to}`);
  for (const s of p.skipped) console.log(`   · ${s}`);
  console.log(`2) 새 딜: ${p.add.length}건`);
  for (const d of p.add) console.log(`   No.${d.no} ${d.name} (${d.owner}, 등급 ${d.grade || "TBD"}, ${d.cat}/${d.sub}, ${d.region})`);
  console.log(`3) 이슈 코멘트 삭제: exec_issue_feedback ${p.counts.feedback ?? "(표 없음)"}건 · 첨부 ${p.counts.files ?? "(표 없음)"}건 · 옛 exec_feedback ${p.counts.legacy ?? "(표 없음)"}건 — 이슈 ${p.counts.issues ?? 0}건은 남김`);
}

const before = await plan(db.query);
console.log(`[${db.kind}${db.schema ? " · " + db.schema : ""}] ${APPLY ? "적용" : "미리 보기(쓰지 않음)"}`);
show(before);
if (!APPLY) process.exit(0);

// 되돌릴 수 있게 바뀔 줄을 먼저 파일로 남긴다
const dir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../.data/backups");
fs.mkdirSync(dir, { recursive: true });
const stamp = new Date().toISOString().replace(/[-:]/g, "").slice(0, 13);
const file = path.join(dir, `migrate-20261204-${db.kind}-${stamp}.json`);
const dump = async (t, sql) => (before.counts[t] == null ? [] : rows(db.query, sql));
const backup = {
  at: new Date().toISOString(), driver: db.kind, schema: db.schema,
  owner_votes: before.grades.length ? await rows(db.query, "select * from votes where (deal_id, user_id) in (select id, owner_id from deals where id = any($1))", [before.grades.map((g) => g.id)]) : [],
  exec_issue_feedback: await dump("feedback", "select * from exec_issue_feedback order by id"),
  exec_issue_files: await dump("files", "select id, feedback_id, kind, filename, mime, size, url, created_at, encode(data, 'base64') as data_base64 from exec_issue_files order by id"),
  exec_feedback: await dump("legacy", "select * from exec_feedback order by id"),
};
fs.writeFileSync(file, JSON.stringify(backup, null, 1));
console.log(`· 적용 전 값을 남김: ${file}`);

await db.tx(async (t) => {
  const p = await plan(t.query); // 트랜잭션 안에서 다시 계산
  for (const g of p.grades) {
    await t.query(`insert into votes(deal_id, user_id, grade) values ($1,$2,$3)
                   on conflict (deal_id, user_id) do update set grade = excluded.grade, updated_at = now()`, [g.id, g.owner_id, g.to]);
  }
  for (const d of p.add) {
    const u = await t.query("insert into users(name) values ($1) on conflict (name) do update set name = excluded.name returning id", [d.owner]);
    await insertSheetDeal(t, d, u.rows[0].id, "review");
  }
  if (p.counts.feedback != null) await t.query("delete from exec_issue_feedback"); // 첨부(exec_issue_files)는 함께 지워진다
  if (p.counts.files != null) await t.query("delete from exec_issue_files");
  if (p.counts.legacy != null) await t.query("delete from exec_feedback");
});
console.log("✓ 적용함 — 적용 뒤 상태:");
show(await plan(db.query));
process.exit(0);
