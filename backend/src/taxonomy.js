/* 분류 체계 · 6대 지표 · 등급 — 프론트는 GET /api/meta 로 받아 사용한다(단일 기준).
   대분류/소분류를 추가·변경할 때는 이 파일만 고치면 된다. id는 DB에 저장되므로 기존 id는 바꾸지 말 것. */

export const CATEGORIES = [
  {
    id: "credit", name: "크레딧·구조화",
    desc: "대출채권·유동화·리스크 이전 등 이자/프리미엄 수취형",
    subs: [
      { id: "abf", name: "자산담보대출(ABF)" },
      { id: "ils", name: "보험연계증권(ILS)" },
      { id: "srt", name: "은행 리스크이전(SRT)" },
      { id: "securitization", name: "유동화·ABS" },
      { id: "private_credit", name: "사모신용" },
    ],
  },
  {
    id: "real_asset", name: "실물자산·원자재",
    desc: "실물 보유형 원자재·금속",
    subs: [
      { id: "metals", name: "금속" },
      { id: "energy_commodity", name: "에너지 원자재" },
    ],
  },
  {
    id: "infra", name: "인프라·에너지전환",
    desc: "장기 이용료·리스 기반 인프라와 탈탄소 자산",
    subs: [
      { id: "energy_infra", name: "에너지 인프라" },
      { id: "transport", name: "교통 인프라" },
      { id: "transition", name: "탈탄소·전환" },
      { id: "space_defense", name: "우주·방산" },
    ],
  },
  {
    id: "real_estate", name: "부동산·레저",
    desc: "해외 부동산·호스피탈리티·토큰화 부동산",
    subs: [
      { id: "tokenized_re", name: "토큰화 부동산" },
      { id: "hospitality", name: "호스피탈리티·레저" },
      { id: "residential", name: "해외 주거" },
      { id: "home_equity", name: "주택 지분(HEI)" },
    ],
  },
  {
    id: "passion", name: "패션자산·IP",
    desc: "스포츠·음악·미술·악기 등 취향 기반 자산과 로열티",
    subs: [
      { id: "sports", name: "스포츠" },
      { id: "royalty", name: "로열티·음악" },
      { id: "art", name: "미술·갤러리" },
      { id: "collectibles", name: "악기·컬렉터블" },
    ],
  },
  {
    id: "insurance", name: "보험·연금",
    desc: "보험사 상품 구조를 활용한 연금·보장형",
    subs: [
      { id: "annuity", name: "연금" },
      { id: "fx_insurance", name: "외화보험" },
      { id: "pnc", name: "손해보험" },
    ],
  },
  {
    id: "liquid_alt", name: "리퀴드 얼터너티브",
    desc: "상장·일일유동성 전략형 ETF/펀드",
    subs: [
      { id: "buffer", name: "버퍼·옵션 전략" },
      { id: "managed_futures", name: "매니지드 퓨처스" },
      { id: "extension", name: "롱숏·확장 전략" },
    ],
  },
  {
    id: "digital", name: "디지털자산",
    desc: "크립토·토큰화·온체인 시장",
    subs: [
      { id: "crypto_income", name: "크립토 인컴" },
      { id: "tokenized_credit", name: "토큰화 신용" },
      { id: "onchain_market", name: "온체인 마켓" },
    ],
  },
  {
    id: "private_markets", name: "사모시장·GP",
    desc: "운용사 지분·세컨더리 등 사모시장 구조",
    subs: [
      { id: "gp_stakes", name: "GP 지분" },
      { id: "secondaries", name: "세컨더리" },
      { id: "growth_equity", name: "브랜드·성장 지분" },
      { id: "emerging_manager", name: "신진 운용사" },
    ],
  },
  {
    id: "wm", name: "WM 솔루션·플랫폼",
    desc: "증여·승계·패밀리오피스 등 서비스형 솔루션",
    subs: [
      { id: "gifting", name: "증여·승계" },
      { id: "family_office", name: "패밀리오피스" },
    ],
  },
];

/* 육각형 6대 지표 — 1~5점. 높을수록 유리(안정성 = 하방방어가 강할수록 높음). */
export const METRICS = [
  { id: "return", name: "기대수익", hint: "목표·과거 수익률 수준" },
  { id: "stability", name: "안정성", hint: "하방방어·손실 가능성(높을수록 안정)" },
  { id: "liquidity", name: "유동성", hint: "환매·매도 용이성" },
  { id: "feasibility", name: "실행가능성", hint: "국내 규제·상품화 난이도(높을수록 쉬움)" },
  { id: "appeal", name: "고객매력도", hint: "HNW 수요·스토리" },
  { id: "synergy", name: "그룹 시너지", hint: "한화 밸류체인 연계" },
];

/* 등급 — 시트의 '우선순위'와 동일. 투표도 같은 4단계로만 받는다. */
export const GRADES = [
  { id: "A", score: 4 },
  { id: "B+", score: 3 },
  { id: "B", score: 2 },
  { id: "C", score: 1 },
];

export const REGIONS = ["북미", "유럽", "일본", "중동", "아시아", "글로벌", "국내"];

export const STATUSES = [
  { id: "review", name: "심사중" },
  { id: "archived", name: "아카이브" },
];

/* 사업 단계 — Business Intelligence 화면의 파이프라인. deals.stage 에 저장한다.
   stage 가 비어 있으면 화면이 자동으로 정한다(frontend lib.js stageOf): 담당자 등급이 A 이고 다른 담당자 투표가 3건 이상이면 review, 그 밖에는 ideation.
   등록 상태(심사중/아카이브)와는 무관하다.
   selected 이후와 hold 는 BI 화면에서 사람이 지정한다(manual). id는 DB에 저장되므로 바꾸지 말 것. */
export const STAGES = [
  { id: "ideation", name: "아이디어", desc: "소싱·아이디에이션 단계의 후보 풀 (심사 기준 미달 포함)" },
  { id: "review", name: "심사", desc: "최종 등급 A · 다른 담당자 투표 3건 이상" },
  { id: "selected", name: "선정", desc: "추진 대상으로 선정", manual: true },
  { id: "structuring", name: "구조화", desc: "상품 구조화·실행 준비 진행 중", manual: true },
  { id: "launched", name: "출시", desc: "상품 출시 완료", manual: true },
  { id: "hold", name: "보류", desc: "추진 보류·중단", manual: true, off: true },
];

/* 고객 니즈 — BI '전략적 접근'의 출발 축. deals.needs(text[])에 id 목록으로 저장하고 첫 번째가 주 접점이다.
   앞의 넷은 처음 정한 니즈, 뒤의 셋(draft)은 화면을 채우려고 덧붙인 초안 — 확정 전.
   id는 DB에 저장되므로 바꾸지 말 것. 화면 색이 순서를 따르므로 새 니즈는 맨 뒤에 붙인다. */
export const NEEDS = [
  { id: "phil", name: "Philanthropy", desc: "사회에 남기고 싶은 것" },
  { id: "inherit", name: "자녀 상속", desc: "다음 세대로의 이전" },
  { id: "stable", name: "안정적 장기투자", desc: "오래 맡겨 두는 자산" },
  { id: "rare", name: "희귀한 가치 추구", desc: "남들이 갖기 어려운 것" },
  { id: "income", name: "꾸준한 현금흐름", desc: "정기적으로 들어오는 수입", draft: true },
  { id: "hedge", name: "변동성 방어", desc: "시장이 흔들릴 때의 대비", draft: true },
  { id: "growth", name: "새로운 기회 선점", desc: "신산업·디지털 자산", draft: true },
];

/* 경영진 이슈의 주제 — 담당자가 경영진에게 올리는 이슈를 이 묶음으로 나눈다(routes/exec.js). id는 DB에 저장되므로 바꾸지 말 것 */
export const ISSUE_CATEGORIES = [
  { id: "internal", name: "내부업무" },
  { id: "gov", name: "대관" },
  { id: "budget", name: "예산" },
  { id: "affiliate", name: "계열사" },
  { id: "hr", name: "인사조직" },
  { id: "regulation", name: "규제" },
];

/* 추진 방식 — 모든 딜이 셋을 다 갖고 시작해 진행하면서 좁혀 간다(routes/routes.js). 단계와는 묶지 않는다.
   reason: 그 상태로 바꿀 때 사유가 꼭 있어야 하는가 */
export const ROUTES = [
  { id: "original", name: "오리지널", desc: "자체적으로 만드는 상품" },
  { id: "partner", name: "파트너", desc: "외부 파트너와 합작해 만드는 상품" },
  { id: "curation", name: "큐레이션", desc: "외부에 있는 상품을 들여와 판매" },
];
export const ROUTE_STATUSES = [
  { id: "open", name: "검토 중" },
  { id: "lead", name: "유력" },
  { id: "dropped", name: "제외", reason: true },
  { id: "chosen", name: "확정", reason: true },
];

export const gradeScore = (g) => GRADES.find((x) => x.id === g)?.score ?? null;

/* 평균 점수 → 가장 가까운 등급 */
export const scoreToGrade = (s) => {
  if (s == null) return null;
  if (s >= 3.5) return "A";
  if (s >= 2.5) return "B+";
  if (s >= 1.5) return "B";
  return "C";
};

export const isValidCategory = (cat, sub) => {
  const c = CATEGORIES.find((x) => x.id === cat);
  return !!c && (!sub || c.subs.some((s) => s.id === sub));
};
