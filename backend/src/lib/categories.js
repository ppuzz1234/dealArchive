/* 분류(대분류 · 소분류) — taxonomy.js 의 기본 목록에, 화면(딜 등록 · 편집)에서 사람이 추가한 항목(custom_categories 표)을 더한 것.
   추가 항목의 입력 일시(created_ymdhms, 한국 시간 YYYYMMDDHH24MISS)와 작업자(created_by · created_by_name)는 DB 에만 두고 화면으로 내려보내지 않는다(234번).
   서버가 여러 대일 수 있어 메모리에 담아 두지 않고 쓸 때마다 읽는다(표가 작다). */
import { randomBytes } from "node:crypto";
import { query } from "../db.js";
import { CATEGORIES } from "../taxonomy.js";
import { HttpError, clean } from "./http.js";

const NAME_MAX = 30;
const same = (a, b) => a.replace(/\s+/g, "").toLowerCase() === b.replace(/\s+/g, "").toLowerCase();

/* 기본 + 추가 분류. 추가한 대분류는 맨 뒤에, 추가한 소분류는 그 대분류의 맨 뒤에 붙는다. 내려보내는 값은 id · name(· desc · subs)뿐 */
export async function allCategories() {
  const { rows } = await query("select code, kind, parent, name from custom_categories order by id");
  const cats = CATEGORIES.map((c) => ({ ...c, subs: [...c.subs] }));
  for (const x of rows) if (x.kind === "category") cats.push({ id: x.code, name: x.name, subs: [] });
  for (const x of rows) if (x.kind === "sub") cats.find((c) => c.id === x.parent)?.subs.push({ id: x.code, name: x.name });
  return cats;
}

export const isValidIn = (cats, cat, sub) => {
  const c = cats.find((x) => x.id === cat);
  return !!c && (!sub || c.subs.some((s) => s.id === sub));
};

/* 분류 추가 — parent 가 없으면 대분류, 있으면 그 대분류의 소분류. 같은 자리에 같은 이름이 있으면 409 */
export async function addCategory({ name, parent }, userId) {
  const nm = clean(name), par = clean(parent);
  if (!nm) throw new HttpError(400, "분류 이름을 입력하세요");
  if (nm.length > NAME_MAX) throw new HttpError(400, `분류 이름은 ${NAME_MAX}자까지 쓸 수 있습니다`);
  const cats = await allCategories();
  const parentCat = par ? cats.find((c) => c.id === par) : null;
  if (par && !parentCat) throw new HttpError(400, "대분류가 올바르지 않습니다");
  const siblings = parentCat ? parentCat.subs : cats;
  if (siblings.some((s) => same(s.name, nm))) throw new HttpError(409, `이미 있는 ${parentCat ? "소분류" : "대분류"}입니다: ${nm}`);
  const code = `u_${randomBytes(5).toString("hex")}`; // deals.category / subcategory 에 저장되는 id — 기본 분류의 id 와 겹치지 않게 u_ 로 시작
  await query(
    `insert into custom_categories(code, kind, parent, name, created_ymdhms, created_by, created_by_name)
     values ($1, $2, $3, $4, to_char(now() at time zone 'Asia/Seoul', 'YYYYMMDDHH24MISS'), $5, (select name from users where id = $5))`,
    [code, parentCat ? "sub" : "category", parentCat?.id ?? null, nm, userId]
  );
  return { id: code, name: nm, parent: parentCat?.id ?? null };
}
