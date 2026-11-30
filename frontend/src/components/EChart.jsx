/* ECharts 래퍼 — Business Intelligence 화면의 차트.
   색은 styles.css 의 토큰(--seq-* 순차 · --st-* 단계 · 글자·선 색)을 읽어 넘기므로 라이트/다크가 그대로 따라온다.
   option 은 (토큰, 차트 폭px) => ECharts option 함수. deps 가 바뀌거나 테마·폭이 바뀌면 다시 그린다. */
import { useEffect, useRef, useState } from "react";
import * as echarts from "echarts/core";
import { BarChart, CustomChart, ScatterChart, TreemapChart } from "echarts/charts";
import { GridComponent, MarkAreaComponent, MarkLineComponent, TitleComponent, TooltipComponent } from "echarts/components";
import { SVGRenderer } from "echarts/renderers";

echarts.use([BarChart, CustomChart, ScatterChart, TreemapChart, GridComponent, MarkAreaComponent, MarkLineComponent, TitleComponent, TooltipComponent, SVGRenderer]);

const REDUCED = typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

function readTokens() {
  const cs = getComputedStyle(document.documentElement);
  const v = (name) => cs.getPropertyValue(name).trim();
  return {
    txt: v("--txt"), txt2: v("--txt-2"), txt3: v("--txt-3"), panel: v("--panel"), panel2: v("--panel-2"),
    line: v("--line"), lineStrong: v("--line-strong"), grid: v("--grid"), axis: v("--axis"),
    accent: v("--accent"), accentInk: v("--accent-ink"), s1: v("--s1"), none: v("--g-none"),
    seq: [3, 4, 5, 6, 7].map((i) => v(`--seq-${i}`)),
    st: [1, 2, 3, 4, 5].map((i) => v(`--st-${i}`)), hold: v("--st-hold"),
    font: v("--font"), shadow: v("--shadow-lg"),
  };
}

/* 테마 토큰 — 테마 전환(data-theme 변경 · OS 다크 전환) 때 다시 읽는다 */
export function useChartTokens() {
  const [t, setT] = useState(readTokens);
  useEffect(() => {
    const update = () => setT(readTokens());
    const mo = new MutationObserver(update);
    mo.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
    const mq = window.matchMedia("(prefers-color-scheme: dark)");
    mq.addEventListener("change", update);
    update();
    return () => { mo.disconnect(); mq.removeEventListener("change", update); };
  }, []);
  return t;
}

export function EChart({ option, deps = [], height, onClick, label }) {
  const el = useRef(null);
  const chart = useRef(null);
  const click = useRef(onClick);
  click.current = onClick;
  const [width, setWidth] = useState(0);
  const t = useChartTokens();

  useEffect(() => {
    const c = echarts.init(el.current, null, { renderer: "svg" });
    chart.current = c;
    c.on("click", (p) => click.current?.(p));
    const ro = new ResizeObserver(([e]) => { setWidth(Math.round(e.contentRect.width)); c.resize(); });
    ro.observe(el.current);
    return () => { ro.disconnect(); c.dispose(); chart.current = null; };
  }, []);

  useEffect(() => {
    if (!width || !chart.current) return;
    chart.current.setOption({
      animation: !REDUCED, animationDuration: 260, animationDurationUpdate: 200,
      textStyle: { fontFamily: t.font },
      ...option(t, width),
    }, { notMerge: true });
  }, [t, width, ...deps]); // eslint-disable-line react-hooks/exhaustive-deps

  return <div ref={el} className="echart" role="img" aria-label={label} style={{ height }} />;
}

/* ---------- 공용 조각 ---------- */
const ESC = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
export const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ESC[c]);

/* 툴팁 — 기존 차트 툴팁(.tooltip)과 같은 모양. 딜 이름 등 사용자 입력은 반드시 esc 를 거친다 */
export const tipHtml = (title, rows = []) =>
  `<div class="tt-title">${esc(title)}</div>${rows.filter(Boolean).map(([k, v]) => `<div class="tt-row"><span>${esc(k)}</span><b>${esc(v)}</b></div>`).join("")}`;

export const tooltipBase = (t) => ({
  trigger: "item", className: "ec-tt", appendToBody: true, confine: true, transitionDuration: 0,
  backgroundColor: t.panel, borderColor: t.lineStrong, borderWidth: 1, padding: [9, 11],
  textStyle: { color: t.txt, fontSize: 12.5, fontFamily: t.font },
  extraCssText: `border-radius:8px;box-shadow:${t.shadow};max-width:280px;white-space:normal;line-height:1.45;`,
});

const rgb = (hex) => { const h = hex.replace("#", ""); const n = parseInt(h.length === 3 ? h.replace(/./g, "$&$&") : h, 16); return [n >> 16, (n >> 8) & 255, n & 255]; };
const mix = (a, b, k) => { const x = rgb(a), y = rgb(b); return `#${x.map((c, i) => Math.round(c + (y[i] - c) * k).toString(16).padStart(2, "0")).join("")}`; };

/* 종합 점수(1~5) → 순차 색. 실제 분포가 몰린 1.5~4.5 구간에 램프를 편다. 점수 없음은 중립색 */
export const SCORE_MIN = 1.5, SCORE_MAX = 4.5;
export function scoreColor(t, score) {
  if (score == null) return t.none;
  const k = Math.min(1, Math.max(0, (score - SCORE_MIN) / (SCORE_MAX - SCORE_MIN))) * (t.seq.length - 1);
  const i = Math.min(t.seq.length - 2, Math.floor(k));
  return mix(t.seq[i], t.seq[i + 1], k - i);
}

/* 채운 색 위에 올릴 글자색 — 밝기에 따라 흰색 또는 어두운 색 */
export function inkOn(hex) {
  const [r, g, b] = rgb(hex).map((c) => { const s = c / 255; return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4; });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b > 0.32 ? "#10151b" : "#ffffff";
}

export const stageColor = (t, stages, id) => {
  const s = stages.find((x) => x.id === id);
  return !s || s.off ? t.hold : t.st[stages.filter((x) => !x.off).indexOf(s)] || t.hold;
};
