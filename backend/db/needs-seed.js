/* 시트 이관 딜의 고객 니즈 초기 연결 — 시트 번호(deals.no) → 니즈 id 목록(첫 번째가 주 접점).
   2026-12-01 에 딜 이름·분류만 보고 정한 초안이다. needs 가 null 인 딜에만 한 번 채우고(bootstrap.js backfillNeeds),
   이후에는 BI '전략적 접근' 화면에서 사람이 바꾼 값이 기준이다. */
export const NEED_SEED = {
  1: ["income", "stable"], 2: ["rare"], 3: ["income", "rare"], 4: ["hedge"], 5: ["hedge", "stable"], 6: ["stable", "income"],
  7: ["hedge"], 8: ["hedge"], 9: ["growth"], 10: ["income", "growth"], 11: ["income", "stable"], 12: ["hedge"],
  13: ["growth", "hedge"], 14: ["income"], 15: ["income", "rare"], 16: ["income"], 17: ["stable"], 18: ["stable"],
  19: ["phil"], 20: ["income"], 21: ["phil"], 22: ["growth", "income"], 23: ["growth"], 24: ["rare"],
  25: ["stable", "inherit"], 26: ["growth"], 27: ["inherit", "rare"], 28: ["rare"], 29: ["stable", "growth"],
  30: ["rare", "inherit"], 31: ["rare"], 32: ["inherit", "phil"], 33: ["inherit"], 34: ["inherit"],
  // 2026-12-01 추가 이관(No.35~42)
  35: ["rare"], 36: ["growth"], 37: ["income", "growth"], 38: ["stable", "income"], 39: ["stable"], 40: ["income", "inherit"], 41: ["rare"], 42: ["growth"],
  43: ["income"], 44: ["income", "stable"], 45: ["income"], 46: ["growth"], 47: ["growth"], 48: ["growth"], 49: ["rare", "growth"],
};
