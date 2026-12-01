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

export function useTooltip() {
  const [tip, setTip] = useState(null);
  const place = (x, y, content) => setTip({ x, y, content });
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
export function Treemap({ items, height = 300, onSelect, gradeLabel = "합의 등급", dense = false, active = null, wrap = false }) {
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
            // dense: 좁은 패널(아카이브 왼쪽)용 — 여백·글자를 줄여 작은 타일에도 이름이 들어가게
            const px = dense ? 10 : 15, nameFs = dense ? 12.5 : 13.5, clipW = gw - (dense ? 16 : 26);
            const fitsName = dense ? gw > 44 && gh > 28 : gw > 64 && gh > 34;
            const fitsSub = dense ? gw > 58 && gh > 46 : gw > 64 && gh > 54;
            const fitsCount = dense ? gw > 36 && gh > 76 : gw > 44 && gh > 92; // 딜 수를 큰 숫자로 — 들어가면 보조 문구에서는 건수를 뺀다
            const dim = active != null && t.key !== active;
            const lines = wrap ? wrapLabel(t.label, clipW, nameFs, Math.max(1, Math.floor((gh - 8) / WRAP_LH))) : null;
            const showCount = lines ? gw > 30 && gh > lines.length * WRAP_LH + 40 : fitsCount;
            if (!dense && !wrap) return <BigTile key={t.key} t={t} gw={gw} gh={gh} ink={ink} dim={dim} active={active} gradeLabel={gradeLabel} onSelect={onSelect} tt={tt} />;
            return (
              <g
                key={t.key}
                className="treemap-tile"
                role="listitem"
                tabIndex={0}
                opacity={dim ? 0.4 : 1}
                aria-current={active != null && !dim ? "true" : undefined}
                aria-label={`${t.label} ${t.value}건, ${gradeLabel} ${t.grade || "미평가"}`}
                onClick={() => onSelect?.(t)}
                onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); onSelect?.(t); } }}
                onMouseMove={(e) => tt.show(e, t.tooltip)}
                onMouseLeave={tt.hide}
                onFocus={(e) => tt.showAt(e.currentTarget, t.tooltip)}
                onBlur={tt.hide}
              >
                <rect x={t.x + gx} y={t.y + gx} width={gw} height={gh} rx={10} fill={t.grade ? gradeVar(t.grade) : "url(#tm-hatch)"}
                  stroke={active != null && !dim ? "var(--txt)" : "none"} strokeWidth={2} />
                {lines && (
                  <text style={{ fill: ink, fontWeight: 700, fontSize: nameFs }}>
                    {lines.map((l, i) => <tspan key={i} x={t.x + px} y={t.y + (dense ? 22 : 27) + i * WRAP_LH}>{l}</tspan>)}
                  </text>
                )}
                {fitsName && !lines && (
                  <text x={t.x + px} y={t.y + (dense ? 22 : 27)} style={{ fill: ink, fontWeight: 700, fontSize: nameFs }}>
                    {clip(t.label, clipW, nameFs)}
                  </text>
                )}
                {fitsSub && !lines && (
                  <text x={t.x + px} y={t.y + (dense ? 38 : 45)} style={{ fill: ink, opacity: 0.8, fontSize: 11.5 }}>
                    {clip((fitsCount && t.subShort) || (t.sub ?? `${t.value}건`), clipW, 11.5)}
                  </text>
                )}
                {showCount && (
                  <text x={t.x + px} y={t.y + gx + gh - (dense ? 10 : 14)} style={{ fill: ink, fontWeight: 800, fontSize: dense ? 21 : 26, letterSpacing: "-0.04em" }}>
                    {t.value}
                  </text>
                )}
              </g>
            );
          })}
        </svg>
      )}
      {tt.node}
    </div>
  );
}

/* 넓은 트리맵(대시보드) 타일 — 제목을 크게, 자르지 않는다. 한 줄에 안 들어가면 줄을 바꾸고, 그래도 넘치면 글자를 한 단계씩 줄인다 */
const BIG_FS = [16, 15, 14, 13, 12];
function BigTile({ t, gw, gh, ink, dim, active, gradeLabel, onSelect, tt }) {
  const px = gw < 110 ? 10 : 14, maxW = gw - 2 * px + 5; // 좁은 타일은 여백을 줄여 글자 자리를 더 준다
  let fs = BIG_FS[BIG_FS.length - 1], lines = [];
  // 1순위: 띄어쓰기·가운뎃점에서만 줄이 바뀌는 가장 큰 크기. 없으면 낱말 중간에서 나누더라도 들어가는 가장 큰 크기
  const tries = BIG_FS.map((size) => {
    const got = wrapLabel(t.label, maxW, size, 99, realW);
    return { size, got, ok: got.length <= Math.min(3, Math.max(1, Math.floor((gh - 14) / (size + 3)))) };
  });
  const pick = tries.find((x) => x.ok && !x.got.hard && x.got.length <= 2) || tries.find((x) => x.ok && !x.got.hard) || tries.findLast((x) => x.ok) || tries[tries.length - 1];
  fs = pick.size; lines = pick.got;
  const lh = fs + 3, top = 12 + fs;
  const nameEnd = top + (lines.length - 1) * lh;
  const fits = gw > 40 && nameEnd + 6 <= gh;
  const showCount = fits && gh - nameEnd > 62 && gw > 44;
  const sub = (showCount && t.subShort) || (t.sub ?? `${t.value}건`);
  const showSub = fits && gh - nameEnd > (showCount ? 62 : 24) && realW(sub, 12, 400) <= maxW;
  return (
    <g
      className="treemap-tile" role="listitem" tabIndex={0} opacity={dim ? 0.4 : 1}
      aria-label={`${t.label} ${t.value}건, ${gradeLabel} ${t.grade || "미평가"}`}
      onClick={() => onSelect?.(t)}
      onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); onSelect?.(t); } }}
      onMouseMove={(e) => tt.show(e, t.tooltip)} onMouseLeave={tt.hide}
      onFocus={(e) => tt.showAt(e.currentTarget, t.tooltip)} onBlur={tt.hide}
    >
      <rect x={t.x + 2.5} y={t.y + 2.5} width={gw} height={gh} rx={10} fill={t.grade ? gradeVar(t.grade) : "url(#tm-hatch)"}
        stroke={active != null && !dim ? "var(--txt)" : "none"} strokeWidth={2} />
      {fits && (
        <text style={{ fill: ink, fontWeight: 700, fontSize: fs }}>
          {lines.map((l, i) => <tspan key={i} x={t.x + px} y={t.y + top + i * lh}>{l}</tspan>)}
        </text>
      )}
      {showSub && <text x={t.x + px} y={t.y + nameEnd + 18} style={{ fill: ink, opacity: 0.8, fontSize: 12 }}>{sub}</text>}
      {showCount && <text x={t.x + px} y={t.y + 2.5 + gh - 14} style={{ fill: ink, fontWeight: 800, fontSize: 26, letterSpacing: "-0.04em" }}>{t.value}</text>}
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
                  return <path key={k} d={d} fill={k === "none" ? "var(--g-none)" : gradeVar(k)} />;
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
export function HBars({ rows, labelW = 92, unit = "건", onSelect }) {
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
                <path d={barPath(labelW, y, bw, barH)} fill="var(--s1)" />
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
