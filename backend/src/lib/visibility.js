/* 담당자 자가 등급(담당자 본인의 A/B+/B/C 투표) 공개 규칙. 6대 지표는 항상 공개.
   심사중(status = review)인 딜은 담당자가 아닌 다른 담당자 REVEAL_MIN_PEER_VOTES명 이상이 투표하기 전까지
   담당자 본인에게만 보이고, 다른 사람에게는 값 자체를 내려보내지 않는다(화면은 '?' 표시).
   마감되어 아카이브(status = archived)에 들어간 딜은 투표 수와 관계없이 모두에게 공개한다
   — 시트에서 옮긴 딜은 이미 심사가 끝난 딜이고, 그 '우선순위'가 담당자가 정한 등급이기 때문(2026-12-01 결정).
   그래서 상태 변경은 딜 담당자만 할 수 있다(routes/deals.js).
   예외: 대시보드 딜 맵의 대분류별 평균 등급(GET /deals/owner-grades)은 비공개 등급도 포함한다.
   담당자 등급이 1건뿐인 대분류는 평균이 곧 그 딜의 등급이 된다(모든 분류에 색을 표시하기로 한 결정).
   예외 2: 대시보드의 A등급 수 · 등급 분포(GET /deals/owner-grade-counts)는 비공개 등급도 건수에 넣는다
   — 시트의 담당자 등급과 같은 수가 누구에게나 보이게 한 결정(2026-12-06). 딜별 값은 내려보내지 않지만,
   공개된 딜의 등급을 빼면 그 분류의 비공개 딜들이 어떤 등급인지(1건이면 그 딜의 등급이) 드러난다. */
export const REVEAL_MIN_PEER_VOTES = 3;

const GRADE_SCORE = { A: 4, "B+": 3, B: 2, C: 1 };

/* row: { status, owner_id, peer_votes } — peer_votes 는 담당자 본인을 제외한 투표 수 */
export function selfScoreHidden(row, userId) {
  return row.status === "review" && row.owner_id != null && row.owner_id !== userId
    && (row.peer_votes ?? 0) < REVEAL_MIN_PEER_VOTES;
}

/* DEAL_SELECT 결과 한 행을 보는 사람 기준으로 가린다.
   담당자 표가 섞인 집계(투표 수·평균·등급 분포)로 역산할 수 없도록 집계에서도 담당자 표를 뺀다. */
export function maskDeal(row, userId) {
  const hidden = selfScoreHidden(row, userId);
  const out = { ...row, self_hidden: hidden, reveal_min: REVEAL_MIN_PEER_VOTES };
  if (!hidden) return out;
  if (row.owner_grade) {
    const grades = [...(row.grades || [])];
    const i = grades.indexOf(row.owner_grade);
    if (i >= 0) grades.splice(i, 1);
    out.grades = grades;
    out.vote_count = grades.length;
    out.avg_score = grades.length ? grades.reduce((s, g) => s + (GRADE_SCORE[g] ?? 1), 0) / grades.length : null;
  }
  out.owner_grade = null;
  return out;
}
