/* 고객 니즈 — BI '전략적 접근' 타일의 출발 축.
   니즈 목록은 서버(/meta 의 needs — backend/src/taxonomy.js NEEDS), 딜별 연결은 deals.needs(첫 번째가 주 접점)가 기준이다.
   색은 styles.css 의 --need-1~7 을 목록 순서대로 붙인다(순서 고정 — 니즈를 추가할 때는 뒤에 붙인다).
   색 토큰이 7개뿐이라 니즈가 7개를 넘으면 색이 겹친다 — 그때는 색을 다시 정해야 한다. */
export const NEED_NONE = { id: "none", name: "니즈 미지정", desc: "아직 니즈를 정하지 않은 딜", color: "var(--st-hold)" };

export const withNeedColors = (needs) => (needs || []).map((n, i) => ({ ...n, color: `var(--need-${(i % 7) + 1})` }));

/* 딜이 닿는 니즈 id 목록(첫 번째가 주 접점) — 정의에 없는 id 는 버린다. 없으면 빈 배열 */
export const needsOf = (d, needs) => (d.needs || []).filter((id) => needs.some((n) => n.id === id));

/* 딜을 니즈에 끌어다 놓았을 때 고를 수 있는 변경 — [버튼 이름, 바뀐 니즈 목록][] */
export function dropOptions(cur, needId) {
  if (needId === NEED_NONE.id) return cur.length ? [["니즈 모두 지우기", []]] : [];
  const i = cur.indexOf(needId);
  const rest = cur.filter((n) => n !== needId);
  if (i === -1) return cur.length ? [["주 접점을 이 니즈로 바꾸기", [needId, ...cur.slice(1)]], ["함께 닿는 니즈로 추가", [...cur, needId]]] : [["주 접점으로 지정", [needId]]];
  if (i === 0) return [["이 니즈에서 빼기", rest]];
  return [["주 접점으로 올리기", [needId, ...rest]], ["이 니즈에서 빼기", rest]];
}
