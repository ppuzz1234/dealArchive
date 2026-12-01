/* 스키마 적용 / 시드 / 초기화
   npm run db:setup  -w backend   # 스키마만 적용
   npm run db:seed   -w backend   # 스키마 + (비어 있으면) 시트 딜 시드
   npm run db:reset  -w backend   # 모든 테이블 삭제 후 재생성 + 시드 (주의: 데이터 삭제)
   node db/setup.js --add-sheet-deals   # 시트에 새로 늘어난 줄만 추가(시드 파일에 있고 DB에 그 번호가 없는 딜) */
import { addMissingSheetDeals, applySchema, resetDb, seedIfEmpty } from "../src/bootstrap.js";
import { db } from "../src/db.js";

const args = new Set(process.argv.slice(2));

if (args.has("--reset")) {
  await resetDb();
  console.log("✓ tables dropped");
}
await applySchema();
console.log(`✓ schema applied (${db.kind}${db.schema ? ` · schema ${db.schema}` : ""})`);
if (args.has("--seed")) {
  const seeded = await seedIfEmpty();
  console.log(seeded ? "✓ seeded" : "· deals already present — seed skipped");
}
if (args.has("--add-sheet-deals")) {
  const added = await addMissingSheetDeals();
  if (added.length) console.log([`✓ ${added.length}건 추가`, ...added.map((x) => `  ${x}`)].join("\n"));
  else console.log("· 추가할 시트 딜이 없습니다");
}
process.exit(0);
