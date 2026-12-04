/* 스키마 적용 + (비어 있으면) 시트 이관 시드. 서버 기동 시와 db/setup.js 에서 공용. */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { db } from "./db.js";
import { USERS, DEALS } from "../db/seed-data.js";
import { NEED_SEED } from "../db/needs-seed.js";
import { METRICS } from "./taxonomy.js";
import { ADMIN_NAME, EXEC_NAME } from "./lib/auth.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const SCHEMA = fs.readFileSync(path.resolve(__dirname, "../db/schema.sql"), "utf8");

export async function applySchema() {
  // DB_SCHEMA 를 쓰면 그 스키마가 있는지 먼저 본다. 있으면 건드리지 않는다
  // (운영 계정은 스키마를 만들 권한 없이 그 안에 테이블을 만들 권한만 가진다 — deploy/cloud/README.md).
  if (db.schema) {
    const { rows } = await db.query("select 1 from pg_namespace where nspname = $1", [db.schema]);
    if (!rows.length) await db.exec(`create schema "${db.schema}"`);
  }
  await db.exec(SCHEMA);
}

export async function resetDb() {
  await db.exec(`drop table if exists deal_route_log, deal_routes, deal_diffs, partner_opinions, exec_issue_files, exec_issue_feedback, exec_issues, exec_feedback, drafts, stage_notes, schedule_events, market_items, attachments, answers, questions, votes, deals, users cascade;`);
}

export async function seedIfEmpty({ force = false } = {}) {
  const { rows } = await db.query("select count(*)::int as n from deals");
  if (rows[0].n > 0 && !force) return false;

  await db.tx(async (t) => {
    const ids = {};
    for (const u of USERS) {
      const r = await t.query(
        "insert into users(name) values ($1) on conflict (name) do update set name = excluded.name returning id",
        [u.name]
      );
      ids[u.name] = r.rows[0].id;
    }
    for (const d of DEALS) await insertSheetDeal(t, d, ids[d.owner]);
  });
  return true;
}

/* 시트 한 줄 → 딜 1건(기본은 아카이브 상태, status 로 바꿀 수 있다). 6대 지표(m)가 있으면 초기 추정치로, 없으면 비워서 넣는다 */
export async function insertSheetDeal(t, d, ownerId, status = "archived") {
  const metrics = d.m ? Object.fromEntries(METRICS.map((m, i) => [m.id, d.m[i]])) : {};
  const r = await t.query(
    `insert into deals(no, name, summary, cases, risks, category, subcategory, region, vehicle, sourcing_model,
                       grade_reason, next_action, metrics, metrics_estimated, status, owner_id, review_date, created_at, needs)
     values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$18,$15,$16,$16::date,$17)
     returning id`,
    [d.no, d.name, d.summary, d.cases, d.risks, d.cat, d.sub, d.region, d.vehicle || null, d.sourcing || null,
     d.reason || null, d.next || null, JSON.stringify(metrics), !!d.m, ownerId, d.date, NEED_SEED[d.no] || null, status]
  );
  // 시트의 '우선순위' = 담당자 본인의 투표로 이관 (TBD는 미투표)
  if (d.grade) {
    await t.query(
      "insert into votes(deal_id, user_id, grade, created_at, updated_at) values ($1,$2,$3,$4::date,$4::date)",
      [r.rows[0].id, ownerId, d.grade, d.date]
    );
  }
  return r.rows[0].id;
}

/* 시트에 새로 늘어난 줄만 추가 이관 — DB에 그 번호(no)가 없는 시드 딜만 넣는다. 이미 있는 딜은 건드리지 않는다.
   기동할 때 자동으로 돌리지 않는다(화면에서 지운 시트 딜이 되살아나지 않게) — `node db/setup.js --add-sheet-deals` 로만 실행. */
export async function addMissingSheetDeals() {
  const have = new Set((await db.query("select no from deals where no is not null")).rows.map((r) => r.no));
  const missing = DEALS.filter((d) => !have.has(d.no));
  if (!missing.length) return [];
  await db.tx(async (t) => {
    for (const d of missing) {
      const u = await t.query("insert into users(name) values ($1) on conflict (name) do update set name = excluded.name returning id", [d.owner]);
      await insertSheetDeal(t, d, u.rows[0].id);
    }
  });
  return missing.map((d) => `No.${d.no} ${d.name}`);
}

/* 시트 이관 딜의 고객 니즈 초기 연결 — 한 번도 지정하지 않은(needs is null) 딜만 채운다. 사람이 바꾸거나 비운 값은 건드리지 않는다 */
export async function backfillNeeds() {
  const { rows } = await db.query("select count(*)::int as n from deals where needs is null and no is not null");
  if (!rows[0].n) return 0;
  for (const [no, needs] of Object.entries(NEED_SEED)) {
    await db.query("update deals set needs = $1 where no = $2 and needs is null", [needs, Number(no)]);
  }
  return rows[0].n;
}

/* 관리자 계정 — 이름 '관리자'인 사용자를 두고 관리자 권한을 준다(이미 있으면 권한만 맞춘다) */
export async function ensureAdmin() {
  await db.query("insert into users(name, is_admin) values ($1, true) on conflict (name) do update set is_admin = true", [ADMIN_NAME]);
}

/* 경영진 계정 — 이름 '경영진'인 사용자가 없으면 경영진 권한으로 하나 만든다.
   이미 있으면 건드리지 않는다(관리자가 담당자 화면에서 해제한 것을 기동할 때 되돌리지 않도록) */
export async function ensureExec() {
  await db.query("insert into users(name, is_exec) values ($1, true) on conflict (name) do nothing", [EXEC_NAME]);
}

/* 예전 '소싱 모델' 글 칸 → 추진 방식 데이터. 뜻이 분명한 값(Original · 파트너 · 큐레이션)만 그 방식을 '유력'으로 옮긴다.
   이미 그 방식의 줄이 있는 딜은 건드리지 않으므로 기동할 때마다 돌려도 한 번만 들어간다. 글 칸의 원래 값은 지우지 않는다.
   그 밖의 값(잡화점 · 무역상 등)은 어느 방식인지 정해지지 않아 옮기지 않는다 */
const OLD_SOURCING = { original: ["original", "오리지널"], partner: ["partner", "파트너"], curation: ["curation", "큐레이션"] };
export async function migrateSourcing() {
  for (const [route, words] of Object.entries(OLD_SOURCING)) {
    await db.query(
      `insert into deal_routes(deal_id, route, status, reason)
       select id, $1, 'lead', '예전 소싱 모델 입력(' || trim(sourcing_model) || ')에서 옮김' from deals where lower(trim(sourcing_model)) = any($2)
       on conflict (deal_id, route) do nothing`, [route, words]);
  }
}

export async function bootstrap() {
  await applySchema();
  await migrateSourcing();
  await ensureAdmin();
  await ensureExec();
  const seeded = await seedIfEmpty();
  await backfillNeeds();
  return { driver: db.kind, schema: db.schema, seeded };
}
