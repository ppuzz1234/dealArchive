/* SVG 차트 — 트리맵 · 육각형 레이더 · 등급 누적 바 · 가로 바 · 히트맵 · 분포 바
   마크 규격: 바 ≤24px·4px 둥근 끝(기준선 쪽 직각)·2px 표면 간격, 선 2px, 마커 r4 + 2px 표면 링, 그리드는 1px 실선.
   모든 차트에 hover 툴팁, 주요 차트는 ChartCard 의 '표로 보기' 제공. */
import { useCallback, useLayoutEffect, useRef, useState } from "react";
import { GRADE_IDS, gradeClass, gradeVar } from "../lib.js";

// ---------- 공통 훅 ----------
export function useSize() {
  const ref = useRef(null);
  const [w, setW] = useState(0);
  useLayoutEffect(() => {
    if (!ref.current) return;
    const ro = new ResizeObserver(([e]) => setW(Math.floor(e.contentRect.width)));
    ro.observe(ref.current);
    setW(Math.floor(ref.current.getBoundingClientRect().width));
    return () => ro.disconnect();
  }, []);
  return [ref, w];
}

/* 요소의 폭 — useSize 와 달리, 요소가 화면에서 빠졌다가 다시 만들어져도(표로 보기 ↔ 차트로 보기, 0건 안내 ↔ 그림) 새 요소를 다시 잰다.
   훅을 가진 컴포넌트는 그대로인데 재는 요소만 바뀌는 곳에서 쓴다. */
export function useWidth() {
  const [w, setW] = useState(0);
  const ro = useRef(null);
  const ref = useCallback((el) => {
    ro.current?.disconnect();
    ro.current = null;
    if (!el) return;
    ro.current = new ResizeObserver(([e]) => setW(Math.floor(e.contentRect.width)));
    ro.current.observe(el);
    setW(Math.floor(el.getBoundingClientRect().width));
  }, []);
  return [ref, w];
}

/* 남는 높이를 다 쓰는 상자 — 세로로 쌓인(flex column) 부모 안에서 남은 높이를 재서 children(높이)에 넘긴다.
   화면 한 판이 고정된 곳(Executive BI)에서 차트 높이를 화면에 맞출 때 쓴다 */
export function FillBox({ children }) {
  const [h, setH] = useState(0);
  const ro = useRef(null);
  const ref = useCallback((el) => {
    ro.current?.disconnect();
    ro.current = null;
    if (!el) return;
    ro.current = new ResizeObserver(([e]) => setH(Math.floor(e.contentRect.height)));
    ro.current.observe(el);
    setH(Math.floor(el.getBoundingClientRect().height));
  }, []);
  return <div ref={ref} className="fill-box">{h > 0 && children(h)}</div>;
}

/* 터치에서는 툴팁을 띄우지 않는다 — 터치는 누른 자리에 '마우스 이동'만 생기고 '벗어남'이 오지 않아, 한 번 뜬 툴팁이 꺼지지 않는다.
   마지막 입력이 터치였는지 기억해 두고(마우스·펜을 쓰면 다시 풀림) 그동안의 show 는 무시한다. */
let touching = false;
if (typeof window !== "undefined") {
  const note = (e) => { touching = e.pointerType === "touch"; };
  window.addEventListener("pointerdown", note, true);
  window.addEventListener("pointermove", note, true);
}

export function useTooltip() {
  const [tip, setTip] = useState(null);
  const place = (x, y, content) => { if (!touching) setTip({ x, y, content }); };
  const show = (e, content) => place(e.clientX, e.clientY, content);
  const showAt = (el, content) => {
    const r = el.getBoundingClientRect();
    place(r.left + r.width / 2, r.top, content);
  };
  const hide = () => setTip(null);
  const node = tip ? <TooltipBox {...tip} /> : null;
  return { show, showAt, hide, node };
}

function TooltipBox({ x, y, content }) {
  const ref = useRef(null);
  const [pos, setPos] = useState({ left: x + 14, top: y + 14 });
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const { width, height } = el.getBoundingClientRect();
    let left = x + 14;
    let top = y + 14;
    if (left + width > window.innerWidth - 8) left = x - width - 14;
    if (top + height > window.innerHeight - 8) top = y - height - 14;
    setPos({ left: Math.max(8, left), top: Math.max(8, top) });
  }, [x, y]);
  return <div ref={ref} className="tooltip" style={pos}>{content}</div>;
}

export const TT = ({ title, rows = [] }) => (
  <>
    {title && <div className="tt-title">{title}</div>}
    {rows.map(([k, v], i) => <div key={i} className="tt-row"><span>{k}</span><b>{v}</b></div>)}
  </>
);

/* 바 경로 — 기준선(왼쪽) 직각, 데이터 끝(오른쪽) 4px 라운드 */
function barPath(x, y, w, h, r = 4, roundEnd = true) {
  if (w <= 0) return "";
  const rr = roundEnd ? Math.min(r, w, h / 2) : 0;
  return `M${x},${y} H${x + w - rr} Q${x + w},${y} ${x + w},${y + rr} V${y + h - rr} Q${x + w},${y + h} ${x + w - rr},${y + h} H${x} Z`;
}

// ---------- 차트 카드 (제목 · 범례 · 표 보기) ----------
export function ChartCard({ title, hint, legend, table, right, children, className = "" }) {
  const [asTable, setAsTable] = useState(false);
  // 표로 바꿔도 카드 크기가 그대로이도록, 전환 직전 카드 높이를 고정한다. 표는 카드 안 남는 자리를 다 쓰고, 그보다 길면 그 안에서 스크롤
  const cardRef = useRef(null);
  const [cardH, setCardH] = useState(null);
  const toggle = () => {
    if (!asTable) setCardH(cardRef.current?.offsetHeight || null);
    setAsTable((v) => !v);
  };
  return (
    <section ref={cardRef} className={`card ${asTable ? "as-table" : ""} ${className}`} style={asTable && cardH ? { height: cardH } : undefined}>
      <div className="card-head">
        <h3>{title}</h3>
        {hint && <span className="hint">{hint}</span>}
        <div className="right row">
          {right}
          {table && (
            <button className="btn ghost sm view-toggle" onClick={toggle} aria-pressed={asTable}>
              {asTable ? "차트로 보기" : "표로 보기"}
            </button>
          )}
        </div>
      </div>
      <div className="card-body">
        {asTable ? (
          <div className="chart-table"><DataTable {...table} /></div>
        ) : (
          <>
            {legend && <div className="legend mb-16">{legend}</div>}
            {children}
          </>
        )}
      </div>
    </section>
  );
}

function DataTable({ columns, rows }) {
  return (
    <div className="table-wrap">
      <table className="table-view">
        <thead><tr>{columns.map((c, i) => <th key={i} className={i ? "num" : ""}>{c}</th>)}</tr></thead>
        <tbody>{rows.map((r, i) => <tr key={i}>{r.map((v, j) => <td key={j} className={j ? "num" : ""}>{v ?? "-"}</td>)}</tr>)}</tbody>
      </table>
    </div>
  );
}

export const GradeLegend = ({ withNone = true }) => (
  <>
    {GRADE_IDS.map((g) => <span key={g}><i style={{ background: gradeVar(g) }} />{g}</span>)}
    {withNone && <span><i style={{ background: "var(--g-none)" }} />미평가</span>}
  </>
);

// ---------- 트리맵 (squarified) ----------
function worst(row, side) {
  const sum = row.reduce((s, r) => s + r.area, 0);
  const max = Math.max(...row.map((r) => r.area));
  const min = Math.min(...row.map((r) => r.area));
  return Math.max((side * side * max) / (sum * sum), (sum * sum) / (side * side * min));
}

export function squarify(items, x, y, w, h) {
  const wt = (i) => i.weight ?? i.value; // 면적 기준 — weight 를 주면 딜 수 대신 그 값으로 나눈다
  const total = items.reduce((s, i) => s + wt(i), 0);
  if (!total) return [];
  const scale = (w * h) / total;
  let rest = [...items].sort((a, b) => wt(b) - wt(a)).map((i) => ({ ...i, area: wt(i) * scale }));
  const out = [];
  while (rest.length) {
    const side = Math.min(w, h);
    const row = [rest[0]];
    let i = 1;
    while (i < rest.length && worst([...row, rest[i]], side) <= worst(row, side)) row.push(rest[i++]);
    const sum = row.reduce((s, r) => s + r.area, 0);
    if (w >= h) {
      const cw = sum / h;
      let cy = y;
      for (const r of row) { const rh = r.area / cw; out.push({ ...r, x, y: cy, w: cw, h: rh }); cy += rh; }
      x += cw; w -= cw;
    } else {
      const rh = sum / w;
      let cx = x;
      for (const r of row) { const rw = r.area / rh; out.push({ ...r, x: cx, y, w: rw, h: rh }); cx += rw; }
      y += rh; h -= rh;
    }
    rest = rest.slice(row.length);
  }
  return out;
}

/* items: [{ key, label, value, weight?, grade, tooltip, sub }] — 면적 = weight ?? value(딜 수), 색 = grade (무슨 등급인지는 gradeLabel)
   wrap: 이름을 자르지 않고 여러 줄로 모두 적는다(보조 문구는 생략) */
/* plain: 대시보드 딜 맵 · 아카이브 분류 맵의 모양(203 · 208번) — 타일은 무채색, 중요도 상위 딜이 든 타일만 흰 면 + 주황 테두리 + 그 딜 이름 칩,
   등급은 글자 없이 오른쪽 아래의 작은 구성 막대(초록 · 노랑 계열)로. 항목에 tops(딜 이름들) · mix({A, B+, B, C, none} 건수)를 넣는다 */
export function Treemap({ items, height = 300, onSelect, gradeLabel = "심사 등급", dense = false, active = null, wrap = false, plain = false, bigName = false }) {
  const [ref, w] = useSize();
  const tt = useTooltip();
  const tiles = w ? squarify(items.filter((i) => i.value > 0), 0, 0, w, height) : [];
  return (
    <div ref={ref}>
      {w > 0 && (
        <svg className="chart" width={w} height={height} role="list" aria-label="분류별 딜 트리맵">
          <defs>
            {/* 미평가 타일 — 회색 덩어리 대신 빗금으로 '아직 값 없음'을 구분 */}
            <pattern id="tm-hatch" width="12" height="12" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
              <rect width="12" height="12" fill="var(--g-none)" />
              <rect width="6" height="12" fill="var(--g-none-2)" />
            </pattern>
          </defs>
          {tiles.map((t) => {
            const gx = 2.5, gw = Math.max(0, t.w - 5), gh = Math.max(0, t.h - 5);
            const ink = `var(--g-ink-${gradeClass(t.grade).slice(2)})`;
            const dim = active != null && t.key !== active;
            if (plain) return <PlainTile key={t.key} t={t} gw={gw} gh={gh} onSelect={onSelect} tt={tt} dim={dim} sel={active != null && !dim} big={bigName} />;
            // dense: 좁은 패널(아카이브 왼쪽) — 여백을 줄인다. wrap: 보조 문구(평균 등급 등) 없이 이름과 딜 수만
            return <FitTile key={t.key} t={t} gw={gw} gh={gh} ink={ink} dim={dim} active={active} gradeLabel={gradeLabel} onSelect={onSelect} tt={tt} dense={dense} noSub={wrap} />;
          })}
        </svg>
      )}
      {tt.node}
    </div>
  );
}

/* 트리맵 타일 — 이름과 딜 수를 타일이 허락하는 만큼 크게 쓴다(대시보드 딜 맵 · 아카이브 분류 맵 공용).
   이름: 자르지 않는다. 띄어쓰기·가운뎃점에서만 줄이 바뀌는 가장 큰 글자를 고르고, 없으면 낱말 중간에서 나누더라도 들어가는 크기로 줄인다.
   딜 수: 큰 타일에서는 아래쪽에 큰 숫자로 — 이름 아래 남는 높이와 타일 폭에 맞춰 키운다. */
const NAME_MAX = 40, COUNT_MAX = 68;
const clampN = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
function FitTile({ t, gw, gh, ink, dim, active, gradeLabel, onSelect, tt, dense, noSub }) {
  const px = gw < 110 ? (dense ? 8 : 10) : dense ? 11 : 14, maxW = gw - 2 * px + 5; // 좁은 타일은 여백을 줄여 글자 자리를 더 준다
  const minFs = dense ? 11 : 12;
  const roomy = gh > 56 && gw > 40;           // 딜 수를 아래쪽에 따로 적을 자리가 있는 타일
  const nameH = roomy ? gh * (gh > 84 ? 0.5 : 0.58) : gh - 10; // 이름이 쓸 수 있는 높이(딜 수 자리를 남긴다)
  const lhOf = (size) => Math.round(size * 1.18);
  const tries = [];
  for (let size = Math.min(NAME_MAX, Math.floor(nameH - 8)); size >= minFs; size--) {
    const got = wrapLabel(t.label, maxW, size, 99, realW);
    tries.push({ size, got, ok: got.length <= 3 && 8 + got.length * lhOf(size) <= nameH });
  }
  const pick = tries.find((x) => x.ok && !x.got.hard && x.got.length <= 2) || tries.find((x) => x.ok && !x.got.hard) || tries.findLast((x) => x.ok)
    || { size: minFs, got: wrapLabel(t.label, maxW, minFs, Math.max(1, Math.floor((gh - 8) / lhOf(minFs))), realW) };
  const fs = pick.size, lines = pick.got, lh = lhOf(fs);
  const top = 7 + fs, nameEnd = top + (lines.length - 1) * lh;
  const fits = gw > 36 && nameEnd + 4 <= gh;
  const subFs = clampN(fs * 0.6, 11.5, 15);
  const sub = (roomy && t.subShort) || (t.sub ?? `${t.value}건`);
  const showSub = !noSub && fits && gh - nameEnd > subFs + 8 + (roomy ? 24 : 0) && realW(sub, subFs, 400) <= maxW;
  const rem = gh - nameEnd - (showSub ? subFs + 8 : 0) - 8; // 딜 수가 쓸 수 있는 높이
  const showCount = fits && roomy && rem >= 18;
  const countFs = showCount ? clampN(Math.min(rem * 0.85, gw * 0.42), 16, COUNT_MAX) : 0;
  // 아래에 따로 적을 자리가 없는 낮은 타일 — 보조 문구도 없으면 이름 마지막 줄 오른쪽 끝에 딜 수를 같은 크기로 붙인다
  const inlineCount = fits && !showCount && !showSub && realW(lines[lines.length - 1] || "", fs) + realW(String(t.value), fs, 800) + 2 * px + 6 <= gw;
  return (
    <g
      className="treemap-tile" role="listitem" tabIndex={0} opacity={dim ? 0.4 : 1}
      aria-current={active != null && !dim ? "true" : undefined}
      aria-label={`${t.label} ${t.value}건, ${gradeLabel} ${t.grade || "미평가"}`}
      onClick={() => onSelect?.(t)}
      onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); onSelect?.(t); } }}
      onMouseMove={(e) => tt.show(e, t.tooltip)} onMouseLeave={tt.hide}
      onFocus={(e) => tt.showAt(e.currentTarget, t.tooltip)} onBlur={tt.hide}
    >
      <rect x={t.x + 2.5} y={t.y + 2.5} width={gw} height={gh} rx={10} fill={t.grade ? gradeVar(t.grade) : "url(#tm-hatch)"}
        stroke={active != null && !dim ? "var(--txt)" : "none"} strokeWidth={2} />
      {fits && (
        <text style={{ fill: ink, fontWeight: 700, fontSize: fs, letterSpacing: fs > 20 ? "-0.02em" : undefined }}>
          {lines.map((l, i) => <tspan key={i} x={t.x + px} y={t.y + top + i * lh}>{l}</tspan>)}
        </text>
      )}
      {showSub && <text x={t.x + px} y={t.y + nameEnd + subFs + 6} style={{ fill: ink, opacity: 0.8, fontSize: subFs }}>{sub}</text>}
      {inlineCount && <text x={t.x + 2.5 + gw - px + 3} y={t.y + nameEnd} textAnchor="end" style={{ fill: ink, fontWeight: 800, fontSize: fs, letterSpacing: "-0.03em" }}>{t.value}</text>}
      {showCount && <text x={t.x + px} y={t.y + 2.5 + gh - Math.max(8, countFs * 0.24)} style={{ fill: ink, fontWeight: 800, fontSize: countFs, letterSpacing: "-0.04em" }}>{t.value}</text>}
    </g>
  );
}

/* 등급 구성 색 — 대시보드의 전체 딜 띠 · 분류별 등급 분포 · 딜 맵 막대가 함께 쓴다. 값은 styles.css 의 --m-* 이고
   등급 색 테마(html 의 data-grade: signal 신호등 · sage 세이지 · focus A 강조)에 따라 바뀐다 — context.jsx gradeTheme */
export const MIX_KEYS = ["A", "B+", "B", "C", "none"];
export const MIX_VAR = { A: "var(--m-A)", "B+": "var(--m-Bp)", B: "var(--m-B)", C: "var(--m-C)", none: "var(--m-none)" };
export const MixLegend = () => MIX_KEYS.map((k) => <span key={k}><i className={k === "none" ? "mix-none" : undefined} style={{ background: MIX_VAR[k] }} />{k === "none" ? "미평가" : k}</span>);

/* 무채색 타일(Treemap plain) — 이름 + 작은 딜 수 / 중요도 상위 딜 이름 칩 / 오른쪽 아래 등급 구성 막대 */
const CHIP_H = 20, CHIP_GAP = 4, CHIP_FS = 12, PLAIN_NAME_MAX = 44;
const cutTo = (str, maxW, fs) => { if (realW(str, fs) <= maxW) return str; let s = str; while (s.length > 1 && realW(`${s}…`, fs) > maxW) s = s.slice(0, -1); return `${s.trimEnd()}…`; };
function PlainTile({ t, gw, gh, onSelect, tt, dim = false, sel = false, big = false }) {
  const x0 = t.x + 2.5, y0 = t.y + 2.5, px = gw < 110 ? 9 : 13, maxW = gw - 2 * px;
  const tops = t.tops || [], hot = tops.length > 0, edge = hot || sel; // 테두리가 있는 타일은 선 두께만큼 안으로
  const lhOf = (size) => Math.round(size * 1.2);
  // 이름 — 타일 크기에 맞춘 글자에서 시작해 두 줄 안에 들어갈 때까지 줄인다
  let fs = Math.round(clampN(Math.sqrt(gw * gh) / 7.6, 12, 24)), lines = [];
  for (; fs >= 12; fs--) { lines = wrapLabel(t.label, maxW, fs, 99, realW); if (lines.length <= 2 && !lines.hard) break; }
  if (fs < 12) { fs = 12; lines = wrapLabel(t.label, maxW, fs, 3, realW); }
  /* big(대시보드 상품 분류, 238번): 이름을 타일이 허락하는 가장 큰 글자로 — 줄은 낱말(띄어쓰기 · 가운뎃점) 단위로만 바꾸고 줄 수는 제한하지 않는다.
     아래에 칩과 등급 막대의 자리는 남긴다: 먼저 칩을 모두 둘 자리를 남기고 찾고, 그러면 글자가 너무 작아지는 타일은 칩 한 줄 자리만 남긴다.
     어느 쪽도 안 되면(아주 작은 타일) 위에서 정한 기본 크기를 쓴다 */
  if (big) {
    const mixN = MIX_KEYS.reduce((s, k) => s + (t.mix?.[k] || 0), 0);
    const tryFit = (chipRows, minFs) => {
      const reserve = (chipRows ? 9 + chipRows * (CHIP_H + CHIP_GAP) : 0) + (mixN > 0 ? 24 : 7);
      for (let size = PLAIN_NAME_MAX; size >= minFs; size--) {
        const got = wrapLabel(t.label, maxW, size, 99, realW);
        if (got.hard) continue;
        const inline = realW(got[got.length - 1] || "", size) + realW(` ${t.value}`, size, 800) <= maxW; // 딜 수가 마지막 줄에 붙는가, 한 줄 더 쓰는가
        if (8 + size + (got.length - (inline ? 1 : 0)) * lhOf(size) + reserve <= gh) return { size, got };
      }
      return null;
    };
    const hit = tryFit(tops.length, 18) || tryFit(Math.min(1, tops.length), 13);
    if (hit) { fs = hit.size; lines = hit.got; }
  }
  const lh = lhOf(fs), top = 8 + fs, nameLast = top + (lines.length - 1) * lh;
  const fits = gw > 36 && nameLast + 5 <= gh;
  const cntInline = fits && realW(lines[lines.length - 1] || "", fs) + realW(` ${t.value}`, fs, 800) <= maxW; // 딜 수: 이름 마지막 줄 뒤에 흐리게
  const cntBelow = fits && !cntInline && nameLast + lh + 18 <= gh;                                              // 자리가 없으면 다음 줄에
  const nameEnd = nameLast + (cntBelow ? lh : 0);
  // 등급 구성 막대 — 오른쪽 아래
  const total = MIX_KEYS.reduce((s, k) => s + (t.mix?.[k] || 0), 0);
  const barW = Math.round(clampN(gw * 0.42, 34, 76)), barH = 8, barX = x0 + gw - px - barW, barY = y0 + gh - 10 - barH;
  const showBar = fits && total > 0 && gh - nameEnd >= 26 && gw >= 60;
  // 칩 — 이름 아래로 한 줄에 하나. 자리가 모자라면 마지막 자리에 '+n'
  const chipTop = nameEnd + 9, room = gh - (showBar ? 24 : 7) - chipTop;
  const slots = fits && hot ? Math.max(0, Math.floor((room + CHIP_GAP) / (CHIP_H + CHIP_GAP))) : 0;
  const shown = tops.length <= slots ? tops : tops.slice(0, Math.max(0, slots - 1));
  const chips = slots ? [...shown, ...(shown.length < tops.length ? [`+${tops.length - shown.length}`] : [])] : [];
  let seg = 0;
  return (
    <g
      className={`treemap-tile plain ${hot ? "hot" : ""} ${sel ? "sel" : ""}`} role="listitem" tabIndex={0} opacity={dim ? 0.45 : 1} aria-current={sel ? "true" : undefined}
      aria-label={`${t.label} ${t.value}건${hot ? `, 중요도 상위 딜 ${tops.join(", ")}` : ""}`}
      onClick={() => onSelect?.(t)}
      onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); onSelect?.(t); } }}
      onMouseMove={(e) => tt.show(e, t.tooltip)} onMouseLeave={tt.hide}
      onFocus={(e) => tt.showAt(e.currentTarget, t.tooltip)} onBlur={tt.hide}
    >
      <rect className="bg" x={x0 + (edge ? 1 : 0)} y={y0 + (edge ? 1 : 0)} width={Math.max(0, gw - (edge ? 2 : 0))} height={Math.max(0, gh - (edge ? 2 : 0))} rx={edge ? 9 : 10} />
      {fits && (
        <text className="nm" style={{ fontWeight: 700, fontSize: fs, letterSpacing: fs > 18 ? "-0.02em" : undefined }}>
          {lines.map((l, i) => <tspan key={i} x={x0 + px} y={y0 + top + i * lh}>{l}</tspan>)}
          {cntInline && <tspan className="n" dx={fs * 0.3} style={{ fontWeight: 800 }}>{t.value}</tspan>}
          {cntBelow && <tspan className="n" x={x0 + px} y={y0 + nameEnd} style={{ fontWeight: 800 }}>{t.value}</tspan>}
        </text>
      )}
      {chips.map((c, i) => {
        const label = cutTo(c, maxW - 16, CHIP_FS), w = Math.min(maxW, realW(label, CHIP_FS) + 16), y = y0 + chipTop + i * (CHIP_H + CHIP_GAP);
        return (
          <g key={i} className="chipg">
            <rect x={x0 + px} y={y} width={w} height={CHIP_H} rx={CHIP_H / 2} />
            <text x={x0 + px + 8} y={y + 14.2} style={{ fontSize: CHIP_FS, fontWeight: 700 }}>{label}</text>
          </g>
        );
      })}
      {showBar && (
        <g className="mixbar">
          {/* 짙은 면 위에서 막대가 묻히지 않게 두르는 테 — 색은 styles.css 가 테마에 따라 준다(기본은 안 보임) */}
          <rect className="ring" x={barX - 1.5} y={barY - 1.5} width={barW + 3} height={barH + 3} rx={(barH + 3) / 2} />
          <clipPath id={`tm-mix-${t.key}`}><rect x={barX} y={barY} width={barW} height={barH} rx={barH / 2} /></clipPath>
          <g clipPath={`url(#tm-mix-${t.key})`}>
            {MIX_KEYS.map((k) => {
              const n = t.mix[k] || 0; if (!n) return null;
              const w = (n / total) * barW, x = barX + seg; seg += w;
              return <rect key={k} x={x} y={barY} width={w + 0.5} height={barH} fill={MIX_VAR[k]} className={k === "none" ? "mix-none" : undefined} />;
            })}
          </g>
        </g>
      )}
    </g>
  );
}

/* 실제 글꼴로 잰 글자 폭 (캔버스). 잴 수 없으면 어림값 */
let measureCtx;
function realW(str, fs, weight = 700) {
  try {
    measureCtx ||= document.createElement("canvas").getContext("2d");
    measureCtx.font = `${weight} ${fs}px ${getComputedStyle(document.body).fontFamily}`;
    return measureCtx.measureText(str).width + 1;
  } catch { return estW(str, fs); }
}

/* 대략적인 글자 폭 */
const estW = (str, fs) => [...str].reduce((a, ch) => a + (/[ㄱ-힣]/.test(ch) ? fs * 0.98 : fs * 0.58), 0);
const WRAP_LH = 15;

/* 라벨을 자르지 않고 여러 줄로 — 띄어쓰기·가운뎃점에서 먼저 나누고, 그래도 넘치는 조각은 글자 단위로 나눈다 */
function wrapLabel(text, maxW, fs, maxLines, measure = estW) {
  const lines = [];
  let cur = "";
  const push = () => { if (cur.trim()) lines.push(cur.trim()); cur = ""; };
  for (const tok of String(text).split(/(?<=[· /])/)) {
    if (measure((cur + tok).trimEnd(), fs) <= maxW) { cur += tok; continue; }
    push();
    for (const ch of tok) {
      if (cur && measure(cur + ch, fs) > maxW) { push(); lines.hard = true; } // 낱말 중간에서 나눔
      cur += ch;
    }
  }
  push();
  if (lines.length > maxLines) { lines.length = maxLines; lines[maxLines - 1] = lines[maxLines - 1].slice(0, -1) + "…"; }
  return lines;
}

/* 대략적인 글자 폭으로 라벨을 잘라 타일 밖으로 넘치지 않게 */
function clip(text, maxW, fs) {
  const s = String(text);
  const est = (str) => estW(str, fs);
  if (est(s) <= maxW) return s;
  let out = s;
  while (out.length > 1 && est(out + "…") > maxW) out = out.slice(0, -1);
  return out.length > 1 ? out + "…" : "";
}

// ---------- 육각형 레이더 ----------
/* series: [{ name, values: {metricId: 1~5}, color }]  metrics: [{id, name}] */
/* spread: 항목 이름·점수를 꼭짓점에서 더 띄운다 — 위·아래 항목은 두 줄 전체를 차트 바깥쪽으로 밀어 점과 겹치지 않게 한다(작은 크기용) */
export function Radar({ metrics, series, size = 300, mini = false, max = 5, spread = false }) {
  const tt = useTooltip();
  const pad = mini ? 6 : 58;
  const R = size / 2 - pad;
  const cx = size / 2, cy = size / 2;
  const n = metrics.length;
  const ang = (i) => -Math.PI / 2 + (i * 2 * Math.PI) / n;
  const pt = (i, v) => [cx + Math.cos(ang(i)) * (R * v) / max, cy + Math.sin(ang(i)) * (R * v) / max];
  const ring = (v) => metrics.map((_, i) => pt(i, v).join(",")).join(" ");

  return (
    <div style={{ width: "100%", maxWidth: size, margin: mini ? 0 : "0 auto" }}>
      <svg className="chart" viewBox={`0 0 ${size} ${size}`} width="100%" role="img"
        aria-label={series.map((s) => `${s.name}: ${metrics.map((m) => `${m.name} ${s.values?.[m.id] ?? "-"}`).join(", ")}`).join(" / ")}>
        {Array.from({ length: max }, (_, k) => (
          <polygon key={k} points={ring(k + 1)} fill="none" className="gridline" />
        ))}
        {metrics.map((m, i) => {
          const [x, y] = pt(i, max);
          return <line key={m.id} x1={cx} y1={cy} x2={x} y2={y} className="gridline" />;
        })}
        {/* soft 시리즈(비교 기준인 평균) — 가는 선 · 50% 농도로 뒤에 깔고, 나머지를 그 위에 그린다 */}
        {[...series].sort((a, b) => !!b.soft - !!a.soft).map((s, si) => {
          const pts = metrics.map((m, i) => pt(i, s.values?.[m.id] ?? 0));
          return (
            <g key={si}>
              <polygon points={pts.map((p) => p.join(",")).join(" ")} fill={s.color} fillOpacity={s.soft ? 0.05 : 0.1}
                stroke={s.color} strokeOpacity={s.soft ? 0.5 : 1} strokeWidth={s.soft ? 1.25 : mini ? 1.5 : 2} strokeLinejoin="round" />
              {!mini && pts.map(([x, y], i) => (
                <g key={i}
                  onMouseMove={(e) => tt.show(e, <TT title={metrics[i].name} rows={series.map((x) => [x.name, x.values?.[metrics[i].id] != null ? `${(+x.values[metrics[i].id]).toFixed(1).replace(/\.0$/, "")} / ${max}` : "-"])} />)}
                  onMouseLeave={tt.hide}>
                  <circle cx={x} cy={y} r={12} fill="transparent" />
                  <circle cx={x} cy={y} r={s.soft ? 3 : 4} fill={s.color} fillOpacity={s.soft ? 0.5 : 1} stroke="var(--panel)" strokeWidth={s.soft ? 1.5 : 2} />
                </g>
              ))}
            </g>
          );
        })}
        {!mini && metrics.map((m, i) => {
          let [x, y] = pt(i, max + 0.55);
          let nameY = y - 2;
          if (spread) {
            const [vx, vy] = pt(i, max);
            const c = Math.cos(ang(i)), s = Math.sin(ang(i));
            x = vx + c * 10; y = vy + s * 10;   // 꼭짓점에서 10px 바깥
            nameY = y - 2 + s * 14;             // 위쪽 항목은 위로, 아래쪽 항목은 아래로 두 줄을 함께 민다
          }
          const anchor = Math.abs(x - cx) < 4 ? "middle" : x > cx ? "start" : "end";
          const v = series[0]?.values?.[m.id];
          return (
            <g key={m.id}>
              <text x={x} y={nameY} textAnchor={anchor} className="t-strong">{m.name}</text>
              <text x={x} y={nameY + 15} textAnchor={anchor}>{v != null ? `${(+v).toFixed(1).replace(/\.0$/, "")}점` : "-"}</text>
            </g>
          );
        })}
      </svg>
      {tt.node}
    </div>
  );
}

// ---------- 등급 누적 가로 바 (분류별 등급 분포) ----------
/* rows: [{ key, label, counts: {A,'B+',B,C,none} }] */
export function GradeStackBars({ rows, onSelect, labelW = 132 }) {
  const [ref, w] = useSize();
  const tt = useTooltip();
  const barH = 18, gap = 14, valueW = 36;
  const keys = [...GRADE_IDS, "none"];
  const maxTotal = Math.max(1, ...rows.map((r) => keys.reduce((s, k) => s + (r.counts[k] || 0), 0)));
  const plotW = Math.max(40, w - labelW - valueW);
  const h = rows.length * (barH + gap);
  return (
    <div ref={ref}>
      {w > 0 && (
        <svg className="chart" width={w} height={h}>
          {rows.map((r, ri) => {
            const y = ri * (barH + gap);
            const total = keys.reduce((s, k) => s + (r.counts[k] || 0), 0);
            let x = labelW;
            const parts = keys.filter((k) => r.counts[k] > 0);
            return (
              <g key={r.key} style={{ cursor: onSelect ? "pointer" : "default" }} onClick={() => onSelect?.(r)}
                onMouseMove={(e) => tt.show(e, <TT title={`${r.label} · ${total}건`} rows={keys.filter((k) => r.counts[k]).map((k) => [k === "none" ? "미평가" : k, `${r.counts[k]}건`])} />)}
                onMouseLeave={tt.hide}>
                <rect x={0} y={y - 4} width={w} height={barH + 8} fill="transparent" />
                <text x={0} y={y + barH / 2 + 4} className="t-strong">{clip(r.label, labelW - 10, 12)}</text>
                {parts.map((k, pi) => {
                  const segW = (r.counts[k] / maxTotal) * plotW;
                  const last = pi === parts.length - 1;
                  const d = barPath(x, y, Math.max(0, segW - (last ? 0 : 2)), barH, 4, last);
                  x += segW;
                  return <path key={k} d={d} fill={MIX_VAR[k]} className={k === "none" ? "mix-none" : undefined} />;
                })}
                <text x={x + 8} y={y + barH / 2 + 4}>{total}</text>
              </g>
            );
          })}
        </svg>
      )}
      {tt.node}
    </div>
  );
}

// ---------- 단일 시리즈 가로 바 ----------
export function HBars({ rows, labelW = 92, unit = "건", onSelect, color = "var(--s1)" }) {
  const [ref, w] = useSize();
  const tt = useTooltip();
  const barH = 16, gap = 12, valueW = 36;
  const max = Math.max(1, ...rows.map((r) => r.value));
  const plotW = Math.max(40, w - labelW - valueW);
  return (
    <div ref={ref}>
      {w > 0 && (
        <svg className="chart" width={w} height={rows.length * (barH + gap)}>
          {rows.map((r, i) => {
            const y = i * (barH + gap);
            const bw = (r.value / max) * plotW;
            return (
              <g key={r.key} style={{ cursor: onSelect ? "pointer" : "default" }} onClick={() => onSelect?.(r)}
                onMouseMove={(e) => tt.show(e, <TT title={r.label} rows={[["딜 수", `${r.value}${unit}`], ...(r.extra || [])]} />)}
                onMouseLeave={tt.hide}>
                <rect x={0} y={y - 3} width={w} height={barH + 6} fill="transparent" />
                <text x={0} y={y + barH / 2 + 4} className="t-strong">{clip(r.label, labelW - 8, 12)}</text>
                <path d={barPath(labelW, y, bw, barH)} fill={color} />
                <text x={labelW + bw + 8} y={y + barH / 2 + 4}>{r.value}</text>
              </g>
            );
          })}
        </svg>
      )}
      {tt.node}
    </div>
  );
}

// ---------- 히트맵 (분류 × 6대 지표 평균) ----------
export function Heatmap({ rows, cols, labelW = 132, onSelect }) {
  const [ref, w] = useSize();
  const tt = useTooltip();
  const cellH = 28, headH = 26;
  const cellW = Math.max(28, (w - labelW) / cols.length);
  const bucket = (v) => Math.min(7, Math.max(1, Math.round(((v - 1) / 4) * 6) + 1));
  return (
    <div ref={ref}>
      {w > 0 && (
        <svg className="chart" width={w} height={headH + rows.length * cellH}>
          {cols.map((c, ci) => (
            <text key={c.id} x={labelW + ci * cellW + cellW / 2} y={16} textAnchor="middle">{clip(c.name, cellW - 4, 11.5)}</text>
          ))}
          {rows.map((r, ri) => (
            <g key={r.key} style={{ cursor: onSelect ? "pointer" : "default" }} onClick={() => onSelect?.(r)}>
              <text x={0} y={headH + ri * cellH + cellH / 2 + 4} className="t-strong">{clip(r.label, labelW - 10, 12)}</text>
              {cols.map((c, ci) => {
                const v = r.values[c.id];
                return (
                  <rect key={c.id} className="hm-cell"
                    x={labelW + ci * cellW + 1} y={headH + ri * cellH + 1} width={cellW - 2} height={cellH - 2} rx={4}
                    fill={v == null ? "var(--g-none)" : `var(--seq-${bucket(v)})`}
                    onMouseMove={(e) => tt.show(e, <TT title={`${r.label} · ${c.name}`} rows={[["평균", v == null ? "-" : `${v.toFixed(1)} / 5`], ["딜 수", `${r.n}건`]]} />)}
                    onMouseLeave={tt.hide} />
                );
              })}
            </g>
          ))}
        </svg>
      )}
      {tt.node}
    </div>
  );
}

/* 점 크기 표 — 히트맵과 같은 행(분류) × 열(지표) 구조를, 색 대신 점 크기로 읽는다(점이 클수록 높음, DOT_STRONG 이상은 진하게).
   칸에 숫자는 적지 않는다 — 정확한 값은 툴팁과 '표로 보기'에서. 값이 없는 칸은 작은 빈 고리 */
const DOT_STRONG = 4;
const dotR = (v) => 3.5 + (Math.min(5, Math.max(1, v)) - 1) * 1.9; // 1점 3.5px → 5점 11.1px
export function DotMatrix({ rows, cols, labelW = 132, onSelect }) {
  const [ref, w] = useSize();
  const tt = useTooltip();
  const cellH = 30, headH = 26;
  const cellW = Math.max(28, (w - labelW) / cols.length);
  return (
    <div ref={ref}>
      {w > 0 && (
        <svg className="chart" width={w} height={headH + rows.length * cellH}>
          {cols.map((col, ci) => (
            <text key={col.id} x={labelW + ci * cellW + cellW / 2} y={16} textAnchor="middle">{clip(col.name, cellW - 4, 11.5)}</text>
          ))}
          {rows.map((r, ri) => {
            const cy = headH + ri * cellH + cellH / 2;
            return (
              <g key={r.key} className="dot-row" style={{ cursor: onSelect ? "pointer" : "default" }} onClick={() => onSelect?.(r)}>
                <rect className="dot-row-bg" x={0} y={cy - cellH / 2} width={w} height={cellH} rx={6} />
                {ri > 0 && <line x1={0} x2={w} y1={cy - cellH / 2} y2={cy - cellH / 2} className="gridline" />}
                <text x={0} y={cy + 4} className="t-strong">{clip(r.label, labelW - 10, 12)}</text>
                {cols.map((col, ci) => {
                  const v = r.values[col.id], cx = labelW + ci * cellW + cellW / 2;
                  return (
                    <g key={col.id}
                      onMouseMove={(e) => tt.show(e, <TT title={`${r.label} · ${col.name}`} rows={[["평균", v == null ? "-" : `${v.toFixed(1)} / 5`], ["딜 수", `${r.n}건`]]} />)}
                      onMouseLeave={tt.hide}>
                      <rect x={cx - cellW / 2} y={cy - cellH / 2} width={cellW} height={cellH} fill="transparent" />
                      {v == null
                        ? <circle cx={cx} cy={cy} r={3} fill="none" stroke="var(--dot-soft)" strokeWidth={1.5} />
                        : <circle cx={cx} cy={cy} r={dotR(v)} fill={v >= DOT_STRONG ? "var(--dot-strong)" : "var(--dot-soft)"} />}
                    </g>
                  );
                })}
              </g>
            );
          })}
        </svg>
      )}
      {tt.node}
    </div>
  );
}

export const DotLegend = () => (
  <span className="row" style={{ gap: 14 }}>
    <span className="row" style={{ gap: 5 }}>
      낮음
      <svg width={64} height={24} aria-hidden="true">
        <circle cx={6} cy={12} r={dotR(1)} fill="var(--dot-soft)" /><circle cx={22} cy={12} r={dotR(2.5)} fill="var(--dot-soft)" />
        <circle cx={50} cy={12} r={dotR(5)} fill="var(--dot-strong)" />
      </svg>
      높음
    </span>
    <span className="row" style={{ gap: 5 }}><svg width={18} height={18} aria-hidden="true"><circle cx={9} cy={9} r={8} fill="var(--dot-strong)" /></svg>{DOT_STRONG}점 이상</span>
  </span>
);

export const SeqLegend = () => (
  <span className="row" style={{ gap: 6 }}>
    낮음
    {[1, 2, 3, 4, 5, 6, 7].map((k) => <i key={k} style={{ background: `var(--seq-${k})`, width: 16 }} />)}
    높음
  </span>
);

// ---------- 투표 분포 (한 덩어리 분할 바, 28px) ----------
export function GradeSplitBar({ dist }) {
  const tt = useTooltip();
  const total = GRADE_IDS.reduce((s, g) => s + (dist[g] || 0), 0);
  if (!total) return <div className="muted">아직 투표가 없습니다</div>;
  return (
    <>
      <div style={{ display: "flex", gap: 2, height: 28 }} role="img"
        aria-label={GRADE_IDS.map((g) => `${g} ${dist[g] || 0}표`).join(", ")}>
        {GRADE_IDS.filter((g) => dist[g]).map((g) => {
          const pct = (dist[g] / total) * 100;
          const ink = `var(--g-ink-${gradeClass(g).slice(2)})`;
          return (
            <div key={g} style={{ flex: `${dist[g]} 1 0`, background: gradeVar(g), borderRadius: 4, color: ink, fontSize: 12, fontWeight: 700, display: "flex", alignItems: "center", paddingLeft: 8, minWidth: 0, overflow: "visible" }}
              onMouseMove={(e) => tt.show(e, <TT title={`${g} 등급`} rows={[["투표", `${dist[g]}표`], ["비중", `${Math.round(pct)}%`]]} />)}
              onMouseLeave={tt.hide}>
              {pct >= 14 ? `${dist[g]}표` : ""}
            </div>
          );
        })}
      </div>
      <div className="legend mt-8"><GradeLegend withNone={false} /></div>
      {tt.node}
    </>
  );
}
