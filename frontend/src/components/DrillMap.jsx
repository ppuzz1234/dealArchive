/* 드릴다운 트리맵 — 타일을 누르면 그 타일이 다른 타일들 위로 올라와 전체 크기로 펼쳐진 뒤 하위 묶음이 나타난다.
   (ECharts 트리맵은 펼쳐지는 동안 옆 타일과 겹쳐 보이고 이름을 잘라서, BI '분류 드릴다운'은 이 부품으로 그린다.)
   root: { name, children: [{ key, name, value, score, children?, ...나머지 }] } — children 이 없는 타일은 onLeaf 로 넘긴다.
   면적 = value. 다만 이름이 들어가도록 가장 작은 타일도 전체의 MIN_SHARE 만큼은 차지한다. 색 = score(종합 점수) 순차 색. */
import { useEffect, useMemo, useRef, useState } from "react";
import { TT, squarify, useTooltip, useWidth } from "./charts.jsx";
import { inkOn, scoreColor, useChartTokens } from "./EChart.jsx";

const GAP = 2, ZOOM_MS = 320, MIN_SHARE = 0.045;
const FILL = 0.8, F_MIN = 10.5, F_MAX = 64, LINE = 1.2, COUNT_RATIO = 0.6; // 글자가 타일 안쪽의 80%까지 차도록 키운다

/* 글자 폭 어림 — 한글·한자는 글자 크기만큼, 영문·숫자·기호는 약 0.62배, 공백 0.3배(조금 넉넉히 잡아 넘치지 않게) */
const textEm = (s) => [...s].reduce((w, ch) => w + (/[ᄀ-￿]/.test(ch) ? 1.02 : ch === " " ? 0.3 : 0.62), 0);

/* 타일 안쪽(가로 availW × 세로 availH)에 이름(+건수 줄)이 들어가는 가장 큰 글자 크기.
   줄바꿈은 띄어쓰기와 가운뎃점(·) 뒤에서만 한다고 보고 센다 — 한 어절이 폭을 넘으면 그 크기는 탈락(더 작은 글자로). 최소 크기에서는 CSS 가 글자 단위로 꺾는다. */
function fitFont(name, availW, availH, withCount) {
  // 조각: [폭(em), 앞에 띄어쓰기가 있는지] — "패션자산·IP" → "패션자산·" + "IP"
  const words = name.split(" ").flatMap((w) => w.split(/(?<=·)/).filter(Boolean).map((p, i) => [textEm(p), i === 0]));
  const fits = (f) => {
    let lines = 1, cur = 0;
    for (const [em, spaced] of words) {
      const px = em * f, gap = cur && spaced ? 0.3 * f : 0;
      if (px > availW) return false;
      if (cur && cur + gap + px > availW) { lines += 1; cur = px; } else cur += gap + px;
    }
    return lines * f * LINE + (withCount ? f * COUNT_RATIO * 1.35 + 2 : 0) <= availH;
  };
  let lo = F_MIN, hi = F_MAX;
  if (!fits(lo)) return lo;
  for (let i = 0; i < 12; i++) { const mid = (lo + hi) / 2; if (fits(mid)) lo = mid; else hi = mid; }
  return Math.floor(lo * 2) / 2;
}

const reduced = () => typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

export default function DrillMap({ root, height = 338, onLeaf, tipRows, label }) {
  const [ref, w] = useWidth();
  const t = useChartTokens();
  const tt = useTooltip();
  const [path, setPath] = useState([]);   // 들어온 경로(타일 key 들)
  const [zoom, setZoom] = useState(null); // 펼쳐지는 중인 타일 key
  // 펼침이 끝나 하위 타일로 바뀌는 순간, 방금 펼쳐진 타일의 색을 밑에 깔아 둔다 — 하위 타일이 서서히 나타나는 동안
  // 바닥(카드 배경)이 비쳐 한 번 깜빡이는 것을 막는다. 하위 타일이 다 나타나면 스스로 사라진다.
  const [cover, setCover] = useState(null); // { color, id }
  const timer = useRef(null);
  useEffect(() => () => clearTimeout(timer.current), []);

  // 경로를 따라 내려간다 — 필터가 바뀌어 없어진 묶음이 있으면 거기서 멈춘다
  const trail = useMemo(() => {
    const out = [root];
    for (const key of path) {
      const next = out[out.length - 1].children?.find((c) => c.key === key);
      if (!next?.children) break;
      out.push(next);
    }
    return out;
  }, [root, path]);
  const cur = trail[trail.length - 1];
  const depthKey = trail.map((n) => n.key ?? "root").join("/");

  const tiles = useMemo(() => {
    if (!w) return [];
    const total = cur.children.reduce((s, c) => s + c.value, 0);
    return squarify(cur.children.map((c) => ({ ...c, weight: Math.max(c.value, total * MIN_SHARE) })), 0, 0, w, height);
  }, [cur, w, height]);

  const go = (n) => {
    tt.hide();
    if (!n.children) return onLeaf?.(n);
    const enter = (color) => { setCover(color ? { color, id: `${depthKey}/${n.key}` } : null); setPath([...trail.slice(1).map((x) => x.key), n.key]); setZoom(null); };
    if (reduced()) return enter(null);
    setZoom(n.key);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => enter(scoreColor(t, n.score)), ZOOM_MS);
  };
  const back = (i) => { clearTimeout(timer.current); setZoom(null); setCover(null); setPath(trail.slice(1, i + 1).map((x) => x.key)); };

  return (
    <div>
      <div ref={ref} className="dm" style={{ height }} role="group" aria-label={label}>
        {cover && <div key={cover.id} className="dm-cover" style={{ background: cover.color }} onAnimationEnd={() => setCover(null)} />}
        {tiles.map((n) => {
          const color = scoreColor(t, n.score);
          const size = n.w < 62 || n.h < 34 ? "xs" : n.w < 104 || n.h < 50 ? "sm" : "";
          const [py, px] = size === "xs" ? [3, 4] : size === "sm" ? [5, 7] : [8, 10]; // styles.css 의 .dm-tile 안쪽 여백과 같은 값
          const withCount = !!n.children && n.h >= 56;
          const fs = fitFont(n.name, (n.w - GAP - px * 2) * FILL, (n.h - GAP - py * 2) * FILL, withCount);
          const big = zoom === n.key;
          const box = big ? { left: 0, top: 0, width: w, height } : { left: n.x + GAP / 2, top: n.y + GAP / 2, width: Math.max(0, n.w - GAP), height: Math.max(0, n.h - GAP) };
          return (
            <button type="button" key={`${depthKey}/${n.key}`} className={`dm-tile ${size} ${big ? "zoom" : ""} ${cover ? "fade" : ""}`}
              style={{ ...box, background: color, color: inkOn(color) }}
              aria-label={`${n.name} ${n.children ? `${n.value}건 — 눌러서 들어가기` : "— 눌러서 세부 열기"}`}
              onClick={() => !zoom && go(n)}
              onMouseMove={(e) => !zoom && tt.show(e, <TT title={n.name} rows={tipRows ? tipRows(n) : [["건수", `${n.value}건`]]} />)}
              onMouseLeave={tt.hide}>
              {/* 가운뎃점 뒤에서도 줄을 바꿀 수 있게 한다(fitFont 와 같은 기준) */}
              <b style={{ fontSize: fs }}>{n.name.split(/(?<=·)/).map((p, i) => <span key={i} className="dm-part">{i > 0 && <wbr />}{p}</span>)}</b>
              {withCount && <span style={{ fontSize: Math.max(11, fs * COUNT_RATIO) }}>{n.value}건</span>}
            </button>
          );
        })}
      </div>
      {/* 아래 경로 — 화살표 모양 칸이 이어지는 형태(이전 ECharts 트리맵의 경로 표시와 같은 모양). 마지막 칸이 지금 위치 */}
      <div className="dm-path" aria-label="드릴다운 경로">
        {trail.map((n, i) => (
          <button type="button" key={i} className={i === trail.length - 1 ? "cur" : ""} aria-current={i === trail.length - 1 ? "page" : undefined}
            onClick={() => i < trail.length - 1 && back(i)}><span>{n.name}</span></button>
        ))}
      </div>
      {tt.node}
    </div>
  );
}
