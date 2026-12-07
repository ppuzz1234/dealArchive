/* 2026-12-07 분류 재정리(214 · 215번)의 딜별 배치 — bootstrap.js migrateTaxonomy 가 한 번만 쓴다.
   NEED_KEYWORDS: [딜 이름, 주 접점 묶음 id, 키워드 id] — 그 딜의 주 접점이 그 묶음일 때만 키워드(need_sub)를 채운다.
   배치는 딜 설명을 보고 정한 초안(design-preview/taxonomy-reclass.html)이고, 이후에는 화면에서 사람이 바꾼 값이 기준이다. */
export const NEED_KEYWORDS = [
  ["ABF 에버그린 펀드", "income", "credit"],
  ["스포츠 구단 지분 펀드", "rare", "passion"],
  ["로열티 펀드", "income", "royalty"],
  ["구리 실물보유 신탁", "stable", "diversify"],
  ["버퍼 ETF", "stable", "hedge"],
  ["RILA (등록형 지수연동 연금)", "stable", "pension"],
  ["매니지드 퓨처스 복제 ETF (DBMF)", "stable", "hedge"],
  ["캣본드(재해채권) 펀드", "stable", "diversify"],
  ["GP 지분(운용사 지분) 펀드", "growth", "gp"],
  ["비트코인 프리미엄 인컴 ETF (BITA)", "income", "digital_income"],
  ["공·사모 혼합 신용 ETF (PRIV)", "income", "credit"],
  ["140/40 확장형 주식 전략", "stable", "hedge"],
  ["Yellow Cake 우라늄", "growth", "frontier"],
  ["폴란드 PKO SRT", "income", "credit"],
  ["음악 저작권료 ABS", "income", "royalty"],
  ["튀르키예 DPR 유동화", "income", "credit"],
  ["아람코 Jafurah 리스백", "stable", "long_hold"],
  ["인도네시아 INA 유료도로", "stable", "long_hold"],
  ["스톡홀름 BECCS 탄소제거", "inherit", "phil"],
  ["사우디 SRC RMBS", "income", "credit"],
  ["필리핀 석탄 조기폐쇄 ETM", "inherit", "phil"],
  ["선·후순위 사모신용 토큰 볼트", "growth", "digital"],
  ["K-자산 무기한 선물 마켓 볼트", "growth", "digital"],
  ["갤러리 인수형 사모펀드", "rare", "passion"],
  ["목표값 도달형 외화보험", "stable", "pension"],
  ["부동산 시큐리티 토큰", "growth", "digital"],
  ["HNW 컬렉터 보험 (가칭)", "inherit", "preserve"],
  ["스트라디바리우스 신디케이트", "rare", "passion"],
  ["위성 리스백", "stable", "long_hold"],
  ["PLUS 오너스 클럽 1호", "rare", "wellness"],
  ["PLUS 두바이 트로피 1호", "rare", "lifestyle"],
  ["PLUS 목적성 증여 플랜", "inherit", "gift"],
  ["PLUS 디지털 패밀리오피스", "inherit", "family_office"],
  ["PLUS FO 플랫폼 (EAM · EFM)", "inherit", "family_office"],
  ["프라이탁 · 브랜디멜빌 지분", "rare", "lifestyle"],
  ["Gymshark 소수지분 성장투자", "rare", "wellness"],
  ["PLUS AI 컴퓨트 인컴", "income", "digital_income"],
  ["PLUS 롱제비티 연금펀드", "stable", "pension"],
  ["PLUS 집 지분 나눔 (HEI)", "stable", "long_hold"],
  ["고가주택 맞춤 종신연금", "income", "annuity"],
  ["PLUS 컬처카드 1호", "rare", "passion"],
  ["PLUS EFM Challenge (Emerging Fund Manager)", "growth", "gp"],
  ["PLUS 솔라 브릿지 1호", "income", "infra_debt"],
  ["CIP Green Credit Fund II", "income", "infra_debt"],
  ["CIP Credit Opportunities Fund", "income", "infra_debt"],
  ["Climate Investor Two", "growth", "frontier"],
  ["PLUS PQC 전환 프라이빗 펀드", "growth", "ai"],
  ["PLUS UFORCE 1호", "growth", "frontier"],
  ["잠든 명품 브랜드 깨우기", "rare", "lifestyle"],
];

/* 규칙으로 옮길 수 없는 딜 — [딜 이름, 예전 대분류, 새 대분류, 새 소분류] */
export const CATEGORY_MOVES = [
  ["PLUS AI 컴퓨트 인컴", "credit", "ai", "ai_infra"],
  ["PLUS PQC 전환 프라이빗 펀드", "private_markets", "ai", "deeptech"],
];

/* 주 접점 묶음을 바꾸는 딜 — [딜 이름, 예전 needs, 새 needs] */
export const NEED_MOVES = [
  ["Gymshark 소수지분 성장투자", ["growth"], ["rare", "growth"]],
];
