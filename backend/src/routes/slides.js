/* 슬라이드 업로드 보조 — AI 추천(선택).
   슬라이드 자체는 브라우저에서 규칙으로 읽는다(frontend/src/slides.js). 장표에 적혀 있지 않은 분류·지역·태그·핵심 조건만
   Claude 에게 추천받는다. ANTHROPIC_API_KEY 가 있을 때만 켜지고(GET /api/meta 의 ai_fill), 화면에서 사용자가 체크한 경우에만 호출된다.
   호출하면 슬라이드 글 내용이 Anthropic API 로 전송된다. */
import { Router } from "express";
import Anthropic from "@anthropic-ai/sdk";
import { wrap, HttpError, requireUser, clean } from "../lib/http.js";
import { REGIONS } from "../taxonomy.js";
import { allCategories, isValidIn } from "../lib/categories.js";

const r = Router();
const MODEL = process.env.SLIDE_AI_MODEL || "claude-opus-5-5";
const str = { type: "string" };
/* 분류 목록은 사람이 추가할 수 있어(lib/categories.js) 요청마다 그때의 목록으로 만든다 */
const schemaOf = (CATEGORIES) => ({
  type: "object",
  properties: {
    category: { type: "string", enum: CATEGORIES.map((c) => c.id) },
    subcategory: { type: "string", enum: CATEGORIES.flatMap((c) => c.subs.map((s) => s.id)) },
    region: { type: "string", enum: [...REGIONS, ""] },
    tags: { type: "array", items: str },
    vehicle: str, target_return: str, horizon: str, liquidity_terms: str, min_ticket: str,
  },
  required: ["category", "subcategory", "region", "tags", "vehicle", "target_return", "horizon", "liquidity_terms", "min_ticket"],
  additionalProperties: false,
});
const systemOf = (CATEGORIES) => `사내 딜 아카이브에 등록할 딜 심사 노트(슬라이드 2장의 글)를 읽고 분류와 핵심 조건을 채운다.

분류 체계 (대분류 id: 이름 — 설명 / 소분류 id: 이름):
${CATEGORIES.map((c) => `- ${c.id}: ${c.name}${c.desc ? ` — ${c.desc}` : ""}\n${c.subs.map((s) => `    · ${s.id}: ${s.name}`).join("\n")}`).join("\n")}

규칙:
- category 와 subcategory 는 위 목록의 id 로, subcategory 는 고른 category 에 속한 것으로 고른다.
- region 은 주요 사례·투자 대상 지역. 판단할 수 없으면 빈 문자열.
- tags 는 검색에 쓸 짧은 한국어 키워드 2~5개.
- vehicle(투자 비히클), target_return(기대수익률), horizon(투자기간·만기), liquidity_terms(유동성·환매 조건), min_ticket(최소 투자금액)은
  슬라이드에 적힌 내용만 짧게 옮긴다. 적혀 있지 않으면 빈 문자열로 두고 지어내지 않는다. 담당자가 화면에서 확인하고 고친다.`;

r.post("/suggest", wrap(async (req, res) => {
  requireUser(req);
  if (!process.env.ANTHROPIC_API_KEY) throw new HttpError(503, "AI 추천이 설정되어 있지 않습니다 (ANTHROPIC_API_KEY)");
  const text = clean(req.body?.text);
  if (!text) throw new HttpError(400, "슬라이드 내용이 없습니다");
  if (text.length > 20_000) throw new HttpError(413, "슬라이드 내용이 너무 깁니다");

  const cats = await allCategories();
  let msg;
  try {
    msg = await new Anthropic().messages.create({
      model: MODEL,
      max_tokens: 2000,
      output_config: { effort: "low", format: { type: "json_schema", schema: schemaOf(cats) } },
      system: systemOf(cats),
      messages: [{ role: "user", content: text }],
    });
  } catch (e) {
    if (e instanceof Anthropic.AuthenticationError) throw new HttpError(502, "AI 추천: API 키가 올바르지 않습니다");
    if (e instanceof Anthropic.RateLimitError) throw new HttpError(503, "AI 추천: 요청이 많습니다. 잠시 후 다시 시도해 주세요");
    if (e instanceof Anthropic.APIError) throw new HttpError(502, `AI 추천에 실패했습니다 (${e.status ?? "연결 오류"})`);
    throw e;
  }
  if (msg.stop_reason === "refusal") throw new HttpError(502, "AI가 이 슬라이드의 추천을 거절했습니다");
  const raw = msg.content.find((b) => b.type === "text")?.text;
  let out;
  try { out = JSON.parse(raw); } catch { throw new HttpError(502, "AI 추천 결과를 읽지 못했습니다"); }

  const valid = isValidIn(cats, out.category, out.subcategory);
  res.json({
    category: valid ? out.category : "",
    subcategory: valid ? out.subcategory : "",
    region: REGIONS.includes(out.region) ? out.region : "",
    tags: (Array.isArray(out.tags) ? out.tags : []).map(clean).filter(Boolean).slice(0, 5),
    vehicle: clean(out.vehicle) || "", target_return: clean(out.target_return) || "", horizon: clean(out.horizon) || "",
    liquidity_terms: clean(out.liquidity_terms) || "", min_ticket: clean(out.min_ticket) || "",
  });
}));

export default r;
