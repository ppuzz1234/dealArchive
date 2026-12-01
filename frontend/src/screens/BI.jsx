/* Business Intelligence — 경영진용 종합 뷰.
   한눈에: 단계별 건수 · 전략적 접근(고객 니즈 → 딜 → 단계 리본, components/NeedsFlow.jsx) · 파이프라인 맵(대분류 × 단계에 개별 건을 점으로) · 우선순위 매트릭스 · 6대 지표 닷 플롯(숨김 — SHOW_METRIC_DOTS) · 분류 드릴다운 · 담당자별 단계.
   깊이: 위쪽 필터(차트를 눌러도 걸린다)로 좁히고, 점·행을 누르면 오른쪽에 개별 건 패널이 열린다.
   차트는 ECharts(components/EChart.jsx). 단계는 deals.stage(없으면 담당자 등급 A + 다른 담당자 투표 3건 이상이면 심사, 아니면 아이디어) — lib.js stageOf. */
import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { useApp } from "../context.jsx";
import { api } from "../api.js";
import { ATTRACT_IDS, EASE_IDS, avg, catName, consensus, fmtDate, groupScore, scoreOf, stageOf } from "../lib.js";
import { ChartCard } from "../components/charts.jsx";
import NeedsFlow from "../components/NeedsFlow.jsx";
import DrillMap from "../components/DrillMap.jsx";
import { StageNoteList } from "../components/StageNotes.jsx";
import { useArrowNav } from "../useArrowNav.js";
import { load, peek, warm } from "../dealCache.js";
import { EChart, SCORE_MAX, SCORE_MIN, scoreColor, stageColor, tipHtml, tooltipBase } from "../components/EChart.jsx";
import Select from "../components/Select.jsx";
import { Empty, Grade, Icon, Loading } from "../components/ui.jsx";

const FILTER_KEYS = ["cat", "stage", "owner", "region"];
/* 6대 지표 닷 플롯 — 지금은 화면에서 숨겨 둔다(삭제 아님, 2026-12-01 요청). 다시 보이려면 true 로 */
const SHOW_METRIC_DOTS = false;
const fx = (v, n = 1) => (v == null ? "-" : v.toFixed(n));
const ownerOf = (d) => d.owner_name || "미지정";

export default function BI() {
  const { meta, deals, run, reloadDeals } = useApp();
  const [sp, setSp] = useSearchParams();
  const f = Object.fromEntries(FILTER_KEYS.map((k) => [k, sp.get(k) || ""]));
  const dealId = Number(sp.get("deal")) || null;
  const set = (patch, replace = true) => {
    const n = new URLSearchParams(sp);
    for (const [k, v] of Object.entries(patch)) (v ? n.set(k, v) : n.delete(k));
    setSp(n, { replace });
  };
  const toggle = (k, v) => set({ [k]: f[k] === v ? "" : v });
  const openDeal = (id) => set({ deal: String(id) }, false);
  // 세부 패널의 이전·다음 딜(키보드 ← →) — 전략적 접근 타일에 놓인 순서(위 → 아래)를 따른다. 타일이 없으면 목록 순서
  const flowOrder = useRef(null);
  const stepId = (dir) => {
    if (!dealId) return null;
    const ids = flowOrder.current?.includes(dealId) ? flowOrder.current : (view?.list || []).map((d) => d.id);
    return ids.includes(dealId) ? ids[ids.indexOf(dealId) + dir] ?? null : null;
  };
  const stepDeal = (dir) => { const to = stepId(dir); return to != null ? () => set({ deal: String(to) }) : null; };
  const prevDeal = stepDeal(-1), nextDeal = stepDeal(1);
  const nearIds = [stepId(1), stepId(2), stepId(-1), stepId(-2)]; // 세부 패널이 미리 받아 둘 앞뒤 딜
  useArrowNav(prevDeal, nextDeal);
  // 전략적 접근 타일에서 끌어다 놓아 바꾼 니즈 연결 저장(첫 번째가 주 접점)
  const changeNeeds = async (d, needs) => {
    if (await run(() => api.updateDeal(d.id, { needs }), `'${d.name}'의 니즈 연결을 바꿨습니다`)) await reloadDeals();
  };

  const view = useMemo(() => {
    if (!meta?.stages || !deals) return null;
    const all = deals.map((d) => ({
      ...d, _stage: stageOf(d), _score: scoreOf(d, meta), _attract: groupScore(d, ATTRACT_IDS), _ease: groupScore(d, EASE_IDS), _owner: ownerOf(d),
    }));
    const match = (d) => (!f.cat || d.category === f.cat) && (!f.stage || d._stage === f.stage) && (!f.owner || d._owner === f.owner) && (!f.region || d.region === f.region);
    const list = all.filter(match);
    const stageCount = Object.fromEntries(meta.stages.map((s) => [s.id, all.filter((d) => d._stage === s.id).length]));
    return {
      all, list, match, stageCount,
      owners: [...new Set(all.map((d) => d._owner))],
      regions: meta.regions.filter((r) => all.some((d) => d.region === r)),
      cats: meta.categories.filter((c) => all.some((d) => d.category === c.id)),
    };
  }, [meta, deals, f.cat, f.stage, f.owner, f.region]);

  if (!meta || !deals) return <Loading />;
  if (!view) return <div className="card"><Empty title="단계 정보를 불러오지 못했습니다">API 서버를 최신 버전으로 다시 시작해 주세요</Empty></div>;

  const { all, list } = view;
  const stages = meta.stages;
  const active = FILTER_KEYS.filter((k) => f[k]);
  const stageName = (id) => stages.find((s) => s.id === id)?.name || id;
  const deal = dealId ? all.find((d) => d.id === dealId) : null;
  const inProgress = view.stageCount.selected + view.stageCount.structuring;

  return (
    <div className="bi">
      <div className="page-head dash-head">
        <div>
          <div className="eyebrow">Business Intelligence</div>
          <h1>사업 포트폴리오 <em>종합 뷰</em></h1>
          <p className="sub">아이디어부터 출시까지 모든 건을 한 화면에서 봅니다. 차트의 점·막대·분류를 누르면 그 범위로 좁혀지고, 개별 건을 누르면 세부가 열립니다.</p>
        </div>
      </div>

      {/* 필터 — 아래 모든 차트와 표에 함께 걸린다 */}
      <div className="bi-filters filters">
        <Select value={f.cat} onChange={(e) => set({ cat: e.target.value })} aria-label="대분류">
          <option value="">대분류 전체</option>
          {view.cats.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
        </Select>
        <Select value={f.stage} onChange={(e) => set({ stage: e.target.value })} aria-label="단계">
          <option value="">단계 전체</option>
          {stages.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
        </Select>
        <Select value={f.owner} onChange={(e) => set({ owner: e.target.value })} aria-label="담당자">
          <option value="">담당자 전체</option>
          {view.owners.map((o) => <option key={o} value={o}>{o}</option>)}
        </Select>
        <Select value={f.region} onChange={(e) => set({ region: e.target.value })} aria-label="지역">
          <option value="">지역 전체</option>
          {view.regions.map((r) => <option key={r} value={r}>{r}</option>)}
        </Select>
        {active.length > 0 && <button className="btn ghost sm" onClick={() => set(Object.fromEntries(FILTER_KEYS.map((k) => [k, ""])))}>필터 초기화</button>}
        <span className="bi-count">{active.length ? <><b>{list.length}</b> / {all.length}건</> : <>전체 <b>{all.length}</b>건</>}</span>
      </div>

      {/* 단계 요약 — 누르면 그 단계로 좁힌다 */}
      <div className="card bi-top">
        <div className="bi-hero">
          <div className="label">전체 사업</div>
          <div className="value">{all.length}<small>건</small></div>
          <div className="meta">추진 중(선정·구조화) <b>{inProgress}</b>건 · 출시 <b>{view.stageCount.launched}</b>건</div>
          <div className="meta">종합 점수 평균 <b>{fx(avg(all.map((d) => d._score).filter((v) => v != null)), 2)}</b> / 5</div>
        </div>
        <div className="bi-stages" role="group" aria-label="단계별 건수">
          {stages.map((s, i) => {
            const n = view.stageCount[s.id];
            return (
              <button key={s.id} className={`bi-stage ${f.stage === s.id ? "on" : ""} ${s.off ? "off" : ""}`} aria-pressed={f.stage === s.id}
                title={s.desc} onClick={() => toggle("stage", s.id)}>
                <span className="nm"><i style={{ background: stageVar(stages, s.id) }} />{s.off ? "" : `${i + 1}. `}{s.name}</span>
                <span className={`v ${n ? "" : "zero"}`}>{n}</span>
                <span className="bar"><i style={{ width: `${all.length ? (n / all.length) * 100 : 0}%`, background: stageVar(stages, s.id) }} /></span>
                <span className="ds">{s.desc}</span>
              </button>
            );
          })}
        </div>
      </div>

      <NeedsFlow list={list} stages={stages} needs={meta.needs} selected={dealId} initialPin={sp.get("need")} onOrder={(ids) => { flowOrder.current = ids; }} onDeal={openDeal} onChange={changeNeeds} />

      <div className="mt-16"><PipelineMap view={view} meta={meta} f={f} onDeal={openDeal} onStage={(id) => toggle("stage", id)} onCat={(id) => toggle("cat", id)} /></div>

      <div className="grid g-2 mt-16">
        <PriorityMatrix list={list} stages={stages} onDeal={openDeal} />
        <Drilldown list={list} meta={meta} onDeal={openDeal} />
      </div>

      {SHOW_METRIC_DOTS && <div className="mt-16"><MetricDots list={list} meta={meta} f={f} onDeal={openDeal} onCat={(id) => set({ cat: id })} /></div>}

      <div className="grid g-main mt-16">
        <DealTable list={list} meta={meta} stages={stages} onDeal={openDeal} />
        <OwnerStages list={list} stages={stages} onPick={(owner, stage) => set({ owner, stage })} />
      </div>

      {deal && <DealPanel deal={deal} meta={meta} stageName={stageName} onClose={() => set({ deal: "" })} onPrev={prevDeal} onNext={nextDeal} nearIds={nearIds} />}
    </div>
  );
}

/* 단계 색 — HTML 쪽은 CSS 변수로(차트는 EChart.stageColor 가 같은 토큰을 읽는다) */
const stageVar = (stages, id) => {
  const s = stages.find((x) => x.id === id);
  return !s || s.off ? "var(--st-hold)" : `var(--st-${stages.filter((x) => !x.off).indexOf(s) + 1})`;
};
const StageLegend = ({ stages }) => stages.map((s) => <span key={s.id}><i style={{ background: stageVar(stages, s.id), borderRadius: "50%" }} />{s.name}</span>);
const ScoreLegend = () => (
  <span className="row" style={{ gap: 6 }}>
    종합 점수 {SCORE_MIN} 이하
    {[3, 4, 5, 6, 7].map((k) => <i key={k} style={{ background: `var(--seq-${k})`, width: 16 }} />)}
    {SCORE_MAX} 이상
    <i style={{ background: "var(--g-none)", marginLeft: 8 }} />지표 없음
  </span>
);
const StagePill = ({ stages, id }) => <span className="bi-pill"><i style={{ background: stageVar(stages, id) }} />{stages.find((s) => s.id === id)?.name || id}</span>;

const dealTip = (d, meta) => tipHtml(d.name, [
  ["단계", meta.stages.find((s) => s.id === d._stage)?.name],
  ["분류", `${catName(meta, d.category)} · ${catName(meta, d.category, d.subcategory)}`],
  ["담당자", d._owner],
  ["종합 점수", fx(d._score, 2)],
  ["합의 등급", consensus(d) || "미평가"],
]);

/* ---------- 파이프라인 맵: 대분류(행) × 단계(열), 점 하나 = 사업 1건 ---------- */
function PipelineMap({ view, meta, f, onDeal, onStage, onCat }) {
  const { all, list, match, cats } = view;
  const stages = meta.stages;
  const CH = 46, TOP = 52, L = 150, R = 12, STEP = 17;
  const height = TOP + cats.length * CH + 8;
  const count = (c, s) => list.filter((d) => d.category === c.id && d._stage === s.id).length;

  const option = (t, width) => {
    const cellW = (width - L - R) / stages.length;
    const perRow = Math.max(1, Math.floor((cellW - 14) / STEP));
    const data = [];
    cats.forEach((c, ci) => stages.forEach((s, si) => {
      const cell = all.filter((d) => d.category === c.id && d._stage === s.id).sort((a, b) => (b._score ?? 0) - (a._score ?? 0));
      const nRows = Math.ceil(cell.length / perRow);
      const vStep = Math.min(STEP, (CH - 12) / Math.max(1, nRows));
      cell.forEach((d, i) => {
        const r = Math.floor(i / perRow), col = i % perRow;
        const inRow = r === nRows - 1 ? cell.length - r * perRow : perRow;
        data.push({
          value: [si + 0.5 + ((col - (inRow - 1) / 2) * STEP) / cellW, ci + 0.5 + ((r - (nRows - 1) / 2) * vStep) / CH],
          deal: d,
          itemStyle: { color: scoreColor(t, d._score), opacity: match(d) ? 1 : 0.26 },
        });
      });
    }));
    const hidden = { show: false };
    return {
      grid: { left: L, right: R, top: TOP, height: cats.length * CH },
      tooltip: { ...tooltipBase(t), formatter: (p) => (p.data?.deal ? dealTip(p.data.deal, meta) : "") },
      xAxis: [
        {
          type: "category", position: "top", data: stages.map((s) => s.id), triggerEvent: true,
          axisLine: hidden, axisTick: hidden, splitLine: { show: true, lineStyle: { color: t.grid } },
          axisLabel: {
            interval: 0, margin: 10, lineHeight: 17,
            formatter: (id) => { const s = stages.find((x) => x.id === id); return `{${f.stage === id ? "on" : "n"}|${s.name}}\n{c|${view.stageCount[id]}건}`; },
            rich: { n: { color: t.txt, fontWeight: 700, fontSize: 13 }, on: { color: t.accentInk, fontWeight: 800, fontSize: 13 }, c: { color: t.txt3, fontSize: 11.5 } },
          },
        },
        { type: "value", min: 0, max: stages.length, show: false },
      ],
      yAxis: [
        {
          type: "category", inverse: true, data: cats.map((c) => c.id), triggerEvent: true,
          axisLine: hidden, axisTick: hidden, splitLine: { show: true, lineStyle: { color: t.grid } },
          axisLabel: {
            interval: 0, margin: 14, width: L - 20, overflow: "truncate",
            formatter: (id) => `{${f.cat === id ? "on" : "n"}|${catName(meta, id)}}`,
            rich: { n: { color: t.txt2, fontSize: 12.5, fontWeight: 500 }, on: { color: t.accentInk, fontSize: 12.5, fontWeight: 800 } },
          },
        },
        { type: "value", min: 0, max: cats.length, inverse: true, show: false },
      ],
      series: [{
        type: "scatter", xAxisIndex: 1, yAxisIndex: 1, data, symbolSize: 12, cursor: "pointer", clip: false,
        itemStyle: { borderColor: t.panel, borderWidth: 1.5 },
        emphasis: { scale: 1.5, itemStyle: { borderColor: t.txt, borderWidth: 1.5, opacity: 1 } },
      }],
    };
  };

  const onClick = (p) => {
    if (p.componentType === "series" && p.data?.deal) onDeal(p.data.deal.id);
    else if (p.componentType === "xAxis" && stages.some((s) => s.id === p.value)) onStage(p.value);
    else if (p.componentType === "yAxis" && cats.some((c) => c.id === p.value)) onCat(p.value);
  };

  return (
    <ChartCard
      title="파이프라인 맵" hint="점 하나 = 사업 1건 · 행 = 대분류 · 열 = 단계. 점을 누르면 세부, 행·열 이름을 누르면 그 범위로 좁힘"
      legend={<ScoreLegend />}
      table={{ columns: ["대분류", ...stages.map((s) => s.name), "합계"], rows: cats.map((c) => [c.name, ...stages.map((s) => count(c, s)), list.filter((d) => d.category === c.id).length]) }}
    >
      <EChart height={height} option={option} deps={[all, f.cat, f.stage, f.owner, f.region]} onClick={onClick} label="대분류와 단계별 사업 분포" />
    </ChartCard>
  );
}

/* ---------- 우선순위 매트릭스: 매력도 × 실행 용이성 ---------- */
function PriorityMatrix({ list, stages, onDeal }) {
  const { meta } = useApp();
  const pts = list.filter((d) => d._attract != null && d._ease != null);
  const missing = list.length - pts.length;
  const option = (t) => {
    // 같은 좌표에 겹치는 건은 작은 원으로 벌려 놓는다(정확한 값은 툴팁·표)
    const groups = {};
    for (const d of pts) (groups[`${d._ease}|${d._attract}`] ||= []).push(d);
    const data = Object.values(groups).flatMap((g) => g.map((d, i) => {
      const r = g.length > 1 ? Math.max(0.085, 0.085 / Math.sin(Math.PI / g.length)) : 0;
      const a = (2 * Math.PI * i) / g.length - Math.PI / 2;
      return { value: [d._ease + r * Math.cos(a), d._attract + r * Math.sin(a)], deal: d, itemStyle: { color: stageColor(t, stages, d._stage) } };
    }));
    const axis = (name, gap) => ({
      type: "value", min: 1, max: 5, interval: 1, name, nameLocation: "middle", nameGap: gap,
      nameTextStyle: { color: t.txt2, fontSize: 12 }, axisLine: { show: false }, axisTick: { show: false },
      axisLabel: { color: t.txt3, fontSize: 11 }, splitLine: { lineStyle: { color: t.grid } },
    });
    return {
      grid: { left: 52, right: 18, top: 14, bottom: 48 },
      tooltip: {
        ...tooltipBase(t),
        formatter: (p) => (p.data?.deal ? tipHtml(p.data.deal.name, [
          ["단계", stages.find((s) => s.id === p.data.deal._stage)?.name], ["매력도", fx(p.data.deal._attract, 2)], ["실행 용이성", fx(p.data.deal._ease, 2)],
          ["분류", catName(meta, p.data.deal.category)], ["담당자", p.data.deal._owner],
        ]) : ""),
      },
      xAxis: axis("실행 용이성 →", 28),
      yAxis: axis("매력도 →", 30),
      series: [{
        type: "scatter", data, symbolSize: 12, cursor: "pointer", clip: false,
        itemStyle: { borderColor: t.panel, borderWidth: 1.5 },
        emphasis: { scale: 1.5, itemStyle: { borderColor: t.txt, borderWidth: 1.5 } },
        markLine: { silent: true, symbol: "none", animation: false, label: { show: false }, lineStyle: { color: t.axis, type: "solid", width: 1 }, data: [{ xAxis: 3 }, { yAxis: 3 }] },
        markArea: {
          silent: true, itemStyle: { color: t.panel2, opacity: 0.7 },
          label: { position: "insideTopRight", color: t.txt3, fontSize: 11.5, fontWeight: 600 },
          data: [[{ name: "매력 · 실행 모두 높음", coord: [3, 3] }, { coord: [5, 5] }]],
        },
      }],
    };
  };
  return (
    <ChartCard
      title="우선순위 매트릭스" hint="6대 지표를 셋씩 묶은 평균 · 색 = 단계"
      legend={<StageLegend stages={stages} />}
      table={{ columns: ["사업", "단계", "매력도", "실행 용이성"], rows: [...pts].sort((a, b) => b._attract + b._ease - a._attract - a._ease).map((d) => [d.name, stages.find((s) => s.id === d._stage)?.name, fx(d._attract, 2), fx(d._ease, 2)]) }}
    >
      {pts.length ? <EChart height={360} option={option} deps={[list]} onClick={(p) => p.data?.deal && onDeal(p.data.deal.id)} label="매력도와 실행 용이성으로 본 사업 분포" />
        : <Empty title="표시할 건이 없습니다">필터를 바꿔 보세요</Empty>}
      <p className="bi-note">매력도 = 기대수익·고객매력도·그룹 시너지 평균 · 실행 용이성 = 안정성·유동성·실행가능성 평균. 같은 값인 건은 조금 벌려 놓았습니다.</p>
      {missing > 0 && <p className="bi-note">6대 지표가 비어 있는 {missing}건은 표시되지 않습니다.</p>}
    </ChartCard>
  );
}

/* ---------- 분류 드릴다운: 대분류 → 소분류 → 개별 건 ---------- */
function Drilldown({ list, meta, onDeal }) {
  const score = (ds) => avg(ds.map((d) => d._score).filter((v) => v != null));
  const node = (key, name, ds, extra) => ({ key, name, value: ds.length, score: score(ds), deals: ds, ...extra });
  const cats = meta.categories.map((c) => {
    const inCat = list.filter((d) => d.category === c.id);
    if (!inCat.length) return null;
    const subIds = [...new Set(inCat.map((d) => d.subcategory || ""))];
    return node(c.id, c.name, inCat, {
      children: subIds.map((sid) => {
        const inSub = inCat.filter((d) => (d.subcategory || "") === sid);
        return node(sid || "-", sid ? catName(meta, c.id, sid) : "소분류 없음", inSub, { children: inSub.map((d) => node(`d${d.id}`, d.name, [d], { dealId: d.id })) });
      }),
    });
  }).filter(Boolean);
  // 대분류가 하나뿐이면(대분류 필터) 소분류부터 보여 준다
  const root = cats.length === 1 ? { name: cats[0].name, children: cats[0].children } : { name: "전체", children: cats };
  const subs = [...new Set(list.map((d) => `${d.category}|${d.subcategory || ""}`))];
  return (
    <ChartCard
      title="분류 드릴다운" hint="면적 = 건수 · 색 = 종합 점수 평균"
      table={{
        columns: ["대분류 · 소분류", "건수", "종합 점수 평균"],
        rows: subs.map((k) => { const [c, s] = k.split("|"); const ds = list.filter((d) => d.category === c && (d.subcategory || "") === s); return [`${catName(meta, c)} · ${s ? catName(meta, c, s) : "-"}`, ds.length, fx(avg(ds.map((d) => d._score).filter((v) => v != null)), 2)]; }),
      }}
    >
      <p className="bi-note" style={{ margin: "0 0 10px" }}>타일을 누르면 대분류 → 소분류 → 개별 건으로 들어가고, 아래 경로를 눌러 되돌아갑니다. 건수가 적은 타일도 이름이 보이도록 최소 크기를 줍니다.</p>
      {list.length ? (
        <DrillMap root={root} height={340} label="대분류와 소분류별 사업 구성" onLeaf={(n) => onDeal(n.dealId)}
          tipRows={(n) => [["건수", `${n.value}건`], ["종합 점수 평균", fx(n.score, 2)], n.dealId ? ["담당자", n.deals[0]._owner] : null].filter(Boolean)} />
      ) : <Empty title="표시할 건이 없습니다">필터를 바꿔 보세요</Empty>}
    </ChartCard>
  );
}

/* ---------- 6대 지표 닷 플롯: 지표마다 한 칸, 행은 대분류(평균 + 범위) 또는 개별 건 ---------- */
function MetricDots({ list, meta, f, onDeal, onCat }) {
  const [pick, setPick] = useState(null);                 // null = 자동(대분류를 고르면 건별)
  const mode = pick || (f.cat ? "deal" : "cat");
  const metrics = meta.metrics;
  const rows = mode === "cat"
    ? meta.categories.map((c) => ({ key: c.id, label: c.name, deals: list.filter((d) => d.category === c.id) })).filter((r) => r.deals.length)
    : [...list].sort((a, b) => (b._score ?? 0) - (a._score ?? 0)).map((d) => ({ key: d.id, label: d.name, deals: [d] }));
  const stat = (r, m) => { const v = r.deals.map((d) => d.metrics?.[m.id]).filter((x) => x != null); return v.length ? { avg: avg(v), min: Math.min(...v), max: Math.max(...v), n: v.length } : null; };
  const RH = mode === "cat" ? 30 : 26, TOP = 34, BOTTOM = 26, L = 158, R = 18, GAP = 26;
  const height = TOP + rows.length * RH + BOTTOM;

  const option = (t, width) => {
    const fw = (width - L - R - GAP * (metrics.length - 1)) / metrics.length;
    const hidden = { show: false };
    const series = [];
    metrics.forEach((m, i) => {
      const stats = rows.map((r) => stat(r, m));
      series.push({
        type: "custom", xAxisIndex: i, yAxisIndex: i, silent: true, tooltip: { show: false }, clip: false,
        data: rows.map((_, ri) => [ri, stats[ri]?.min ?? 0, stats[ri]?.max ?? 0]), encode: { x: [1, 2], y: 0 },
        renderItem: (_p, a) => {
          const ri = a.value(0), y = a.coord([1, ri])[1];
          const guide = { type: "line", shape: { x1: a.coord([1, ri])[0], y1: y, x2: a.coord([5, ri])[0], y2: y }, style: { stroke: t.grid, lineWidth: 1 } };
          if (mode !== "cat" || a.value(2) <= a.value(1)) return guide;
          return { type: "group", children: [guide, { type: "line", shape: { x1: a.coord([a.value(1), ri])[0], y1: y, x2: a.coord([a.value(2), ri])[0], y2: y }, style: { stroke: t.lineStrong, lineWidth: 5, lineCap: "round" } }] };
        },
      });
      series.push({
        type: "scatter", xAxisIndex: i, yAxisIndex: i, symbolSize: 12, cursor: "pointer", clip: false, z: 3,
        itemStyle: { color: t.s1, borderColor: t.panel, borderWidth: 2 },
        emphasis: { scale: 1.4, itemStyle: { borderColor: t.txt, borderWidth: 1.5 } },
        data: rows.map((r, ri) => (stats[ri] ? { value: [stats[ri].avg, ri], row: r, stat: stats[ri], metric: m } : null)).filter(Boolean),
      });
    });
    return {
      tooltip: {
        ...tooltipBase(t),
        formatter: (p) => {
          const d = p.data;
          if (!d?.row) return "";
          return mode === "cat"
            ? tipHtml(`${d.row.label} · ${d.metric.name}`, [["평균", fx(d.stat.avg, 2)], ["범위", `${d.stat.min} ~ ${d.stat.max}`], ["건수", `${d.stat.n}건`]])
            : tipHtml(d.row.label, [[d.metric.name, `${d.stat.avg} / 5`], ["종합 점수", fx(d.row.deals[0]._score, 2)]]);
        },
      },
      title: metrics.map((m, i) => ({ text: m.name, left: L + i * (fw + GAP) + fw / 2, top: 4, textAlign: "center", textStyle: { color: t.txt2, fontSize: 12.5, fontWeight: 700, fontFamily: t.font } })),
      grid: metrics.map((_, i) => ({ left: L + i * (fw + GAP), width: fw, top: TOP, height: rows.length * RH })),
      xAxis: metrics.map((_, i) => ({
        gridIndex: i, type: "value", min: 1, max: 5, interval: 1, axisLine: hidden, axisTick: hidden,
        axisLabel: { color: t.txt3, fontSize: 10.5, margin: 6 }, splitLine: { show: false },
      })),
      yAxis: metrics.map((_, i) => ({
        gridIndex: i, type: "category", inverse: true, data: rows.map((r) => r.label), axisLine: hidden, axisTick: hidden, splitLine: hidden,
        axisLabel: { show: i === 0, interval: 0, color: t.txt2, fontSize: 12.5, margin: 18, width: L - 26, overflow: "truncate" },
      })),
      series,
    };
  };

  return (
    <ChartCard
      title="6대 지표 닷 플롯" hint={mode === "cat" ? "점 = 대분류 평균(1~5) · 굵은 선 = 그 분류 안 건들의 최저~최고. 점을 누르면 그 분류의 건별 보기로" : "점 = 개별 건의 지표 값(1~5) · 종합 점수 높은 순. 점을 누르면 세부"}
      right={(
        <div className="seg sm" role="group" aria-label="행 단위">
          <button className={mode === "cat" ? "on" : ""} aria-pressed={mode === "cat"} onClick={() => setPick("cat")}>분류별</button>
          <button className={mode === "deal" ? "on" : ""} aria-pressed={mode === "deal"} onClick={() => setPick("deal")}>건별</button>
        </div>
      )}
      table={{ columns: [mode === "cat" ? "대분류" : "사업", ...metrics.map((m) => m.name)], rows: rows.map((r) => [r.label, ...metrics.map((m) => { const s = stat(r, m); return s ? fx(s.avg, mode === "cat" ? 1 : 0) : "-"; })]) }}
    >
      {rows.length ? (
        <EChart height={height} option={option} deps={[list, mode]} label="6대 지표 닷 플롯"
          onClick={(p) => { const r = p.data?.row; if (!r) return; if (mode === "cat") { setPick(null); onCat(r.key); } else onDeal(r.key); }} />
      ) : <Empty title="표시할 건이 없습니다">필터를 바꿔 보세요</Empty>}
    </ChartCard>
  );
}

/* ---------- 담당자별 단계 현황 ---------- */
function OwnerStages({ list, stages, onPick }) {
  const owners = Object.entries(list.reduce((m, d) => { (m[d._owner] ||= []).push(d); return m; }, {})).sort((a, b) => b[1].length - a[1].length);
  const n = (ds, s) => ds.filter((d) => d._stage === s.id).length;
  const option = (t) => ({
    grid: { left: 78, right: 44, top: 4, bottom: 4 },
    tooltip: { ...tooltipBase(t), formatter: (p) => (p.seriesName ? tipHtml(`${p.name} · ${p.seriesName}`, [["건수", `${p.value}건`], ["담당 전체", `${owners[p.dataIndex][1].length}건`]]) : "") },
    xAxis: { type: "value", show: false, max: Math.max(...owners.map((o) => o[1].length)) },
    yAxis: { type: "category", inverse: true, data: owners.map((o) => o[0]), axisLine: { show: false }, axisTick: { show: false }, axisLabel: { color: t.txt2, fontSize: 12.5, margin: 12 } },
    series: [
      ...stages.map((s) => ({
        type: "bar", stack: "s", name: s.name, stageId: s.id, barWidth: 14, cursor: "pointer", data: owners.map((o) => n(o[1], s) || null),
        itemStyle: { color: stageColor(t, stages, s.id), borderColor: t.panel, borderWidth: 1, borderRadius: 3 },
      })),
      { type: "bar", stack: "s", silent: true, tooltip: { show: false }, data: owners.map(() => 0), label: { show: true, position: "right", distance: 8, color: t.txt, fontSize: 12.5, fontWeight: 700, formatter: (p) => `${owners[p.dataIndex][1].length}건` } },
    ],
  });
  return (
    <ChartCard title="담당자별 단계" hint="막대를 누르면 그 담당자·단계로 좁힘" legend={<StageLegend stages={stages} />}
      table={{ columns: ["담당자", ...stages.map((s) => s.name), "합계"], rows: owners.map(([name, ds]) => [name, ...stages.map((s) => n(ds, s)), ds.length]) }}>
      {owners.length ? (
        <EChart height={owners.length * 34 + 8} option={option} deps={[list]} label="담당자별 단계 건수"
          onClick={(p) => { const s = stages.find((x) => x.name === p.seriesName); if (s) onPick(p.name, s.id); }} />
      ) : <Empty title="표시할 건이 없습니다">필터를 바꿔 보세요</Empty>}
    </ChartCard>
  );
}

/* ---------- 개별 건 목록 ---------- */
const COLS = [
  { key: "stage", label: "단계" }, { key: "name", label: "사업" }, { key: "cat", label: "분류" }, { key: "owner", label: "담당자" },
  { key: "score", label: "종합 점수", num: true }, { key: "grade", label: "합의 등급" }, { key: "open", label: "미답변", num: true },
];
function DealTable({ list, meta, stages, onDeal }) {
  const [sort, setSort] = useState({ key: "stage", dir: -1 });
  const order = (id) => stages.findIndex((s) => s.id === id);
  const val = {
    stage: (d) => (stages.find((s) => s.id === d._stage)?.off ? -1 : order(d._stage)), name: (d) => d.name, cat: (d) => catName(meta, d.category), owner: (d) => d._owner,
    score: (d) => d._score ?? -1, grade: (d) => d.avg_score ?? -1, open: (d) => d.open_questions,
  };
  const rows = [...list].sort((a, b) => {
    const x = val[sort.key](a), y = val[sort.key](b);
    const c = typeof x === "string" ? x.localeCompare(y, "ko") : x - y;
    return c * sort.dir || (b._score ?? 0) - (a._score ?? 0);
  });
  return (
    <section className="card">
      <div className="card-head"><h3>개별 건</h3><span className="hint">{list.length}건 · 행을 누르면 세부 · 제목을 누르면 정렬</span></div>
      <div className="card-body">
        {rows.length === 0 ? <Empty title="조건에 맞는 건이 없습니다">필터를 바꿔 보세요</Empty> : (
          <div className="table-wrap bi-table">
            <table className="dtable">
              <thead><tr>{COLS.map((c) => (
                <th key={c.key} className={c.num ? "num" : ""} aria-sort={sort.key === c.key ? (sort.dir > 0 ? "ascending" : "descending") : undefined}
                  onClick={() => setSort((s) => ({ key: c.key, dir: s.key === c.key ? -s.dir : c.key === "name" || c.key === "cat" || c.key === "owner" ? 1 : -1 }))}>
                  {c.label}{sort.key === c.key ? (sort.dir > 0 ? " ↑" : " ↓") : ""}
                </th>
              ))}</tr></thead>
              <tbody>{rows.map((d) => (
                <tr key={d.id} tabIndex={0} onClick={() => onDeal(d.id)} onKeyDown={(e) => e.key === "Enter" && onDeal(d.id)}>
                  <td><StagePill stages={stages} id={d._stage} /></td>
                  <td><div className="name">{d.name}</div></td>
                  <td><div>{catName(meta, d.category)}</div><div className="muted">{catName(meta, d.category, d.subcategory)}</div></td>
                  <td style={{ whiteSpace: "nowrap" }}>{d._owner}</td>
                  <td className="num"><span className="bi-score"><span className="track"><i style={{ width: `${d._score == null ? 0 : ((d._score - 1) / 4) * 100}%` }} /></span>{fx(d._score, 2)}</span></td>
                  <td><Grade g={consensus(d)} /></td>
                  <td className="num">{d.open_questions || "-"}</td>
                </tr>
              ))}</tbody>
            </table>
          </div>
        )}
      </div>
    </section>
  );
}

/* ---------- 개별 건 세부 패널 ---------- */
function DealPanel({ deal, meta, stageName, onClose, onPrev, onNext, nearIds = [] }) {
  const { run, reloadDeals } = useApp();
  const stages = meta.stages;
  useEffect(() => {
    const h = (e) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", h);
    return () => window.removeEventListener("keydown", h);
  }, [onClose]);
  const auto = stageOf({ ...deal, stage: null });
  /* 단계별 주요 사항 — 딜 목록에는 실려 오지 않아 따로 받는다. { id, list }: list 가 null 이면 불러오는 중, false 면 실패.
     좌우 키로 넘길 때 깜빡이지 않게: 받아 둔 것이 있으면 바로 쓰고, 없으면 도착할 때까지 이전 내용을 자리만 남겨 둔다(보이지는 않게).
     앞뒤 딜의 기록은 미리 받아 두고, 늦게 도착한 응답은 버린다. */
  const [noteState, setNoteState] = useState(() => ({ id: deal.id, list: peek("notes", deal.id) }));
  const wantNotes = useRef(deal.id);
  wantNotes.current = deal.id;
  useEffect(() => {
    const id = deal.id, cached = peek("notes", id);
    if (cached) setNoteState({ id, list: cached });
    load("notes", id, { fresh: true })
      .then((list) => { if (wantNotes.current === id) setNoteState({ id, list }); })
      .catch(() => { if (wantNotes.current === id && !cached) setNoteState({ id, list: false }); });
  }, [deal.id]);
  useEffect(() => { warm("notes", nearIds); }, [deal.id]); // eslint-disable-line react-hooks/exhaustive-deps
  const notes = noteState.id === deal.id ? noteState.list : null;      // 지금 딜의 기록(아직이면 null)
  const heldNotes = !notes && noteState.id !== deal.id && Array.isArray(noteState.list) ? noteState.list : null; // 자리만 지키는 이전 딜의 기록
  const setStage = async (id) => {
    if ((deal.stage || "") === id) return;
    if (await run(() => api.updateDeal(deal.id, { stage: id || null }), id ? `단계를 '${stageName(id)}'(으)로 바꿨습니다` : "단계 지정을 풀었습니다")) await reloadDeals();
  };
  const facts = [["비히클", deal.vehicle], ["기대수익률", deal.target_return], ["투자기간", deal.horizon], ["유동성 조건", deal.liquidity_terms], ["최소 투자금액", deal.min_ticket], ["지역", deal.region]].filter(([, v]) => v);
  const path = stages.filter((s) => !s.off);
  const at = path.findIndex((s) => s.id === deal._stage);
  return (
    <>
      <div className="bi-drawer-back" onClick={onClose} />
      <aside className="bi-drawer" role="dialog" aria-label={`${deal.name} 세부`}>
        <div className="row" style={{ alignItems: "flex-start", gap: 12 }}>
          <div style={{ minWidth: 0, flex: 1 }}>
            <div className="muted" style={{ fontSize: 12.5 }}>{catName(meta, deal.category)} · {catName(meta, deal.category, deal.subcategory)}</div>
            <h2>{deal.name}</h2>
            <div className="muted" style={{ fontSize: 12.5 }}>{deal._owner} · 등록 {fmtDate(deal.created_at)}</div>
          </div>
          <button type="button" className="btn ghost sm" disabled={!onPrev} onClick={onPrev || undefined} title="이전 딜 (←)" aria-label="이전 딜"><Icon name="back" width={14} /></button>
          <button type="button" className="btn ghost sm" disabled={!onNext} onClick={onNext || undefined} title="다음 딜 (→)" aria-label="다음 딜"><Icon name="chevron" width={14} /></button>
          <button type="button" className="btn ghost sm" onClick={onClose} aria-label="닫기"><Icon name="close" /></button>
        </div>

        <div>
          <h6>진행 단계</h6>
          <ol className="bi-steps">
            {path.map((s, i) => <li key={s.id} className={at < 0 ? "" : i < at ? "done" : i === at ? "now" : ""}><i />{s.name}</li>)}
          </ol>
          {at < 0 && <p className="bi-note" style={{ marginTop: 6 }}>현재 <b>{stageName(deal._stage)}</b> 상태입니다.</p>}
          <div className="bi-setstage" role="group" aria-label="단계 지정">
            <button type="button" className={`btn sm ${!deal.stage ? "on" : ""}`} aria-pressed={!deal.stage} onClick={() => setStage("")}>자동 ({stageName(auto)})</button>
            {stages.filter((s) => s.manual).map((s) => (
              <button type="button" key={s.id} className={`btn sm ${deal.stage === s.id ? "on" : ""}`} aria-pressed={deal.stage === s.id} onClick={() => setStage(s.id)}>{s.name}</button>
            ))}
          </div>
          <p className="bi-note">'자동'은 담당자 등급이 A 이고 다른 담당자 투표가 3건 이상이면 심사, 그 밖에는 아이디어입니다. 선정 이후 단계는 여기서 지정합니다.</p>
        </div>

        <div>
          <h6>단계별 주요 사항 {notes ? <span className="muted">{notes.length}건</span> : null}</h6>
          {notes ? <StageNoteList stages={stages} current={deal._stage} notes={notes} limit={3} />
            : heldNotes ? <div style={{ visibility: "hidden" }} aria-hidden="true"><StageNoteList stages={stages} current={deal._stage} notes={heldNotes} limit={3} /></div>
            : <p className="bi-note">{notes === false ? "기록을 불러오지 못했습니다." : "불러오는 중…"}</p>}
          <Link to={`/deals/${deal.id}#stage-log`} className="sn-more">딜 상세에서 기록·관리 →</Link>
        </div>

        <div>
          <h6>6대 지표 <span className="muted">종합 {fx(deal._score, 2)} / 5{deal.metrics_estimated ? " · 초기 추정치" : ""}</span></h6>
          <div className="bi-metrics">
            {meta.metrics.map((m) => {
              const v = deal.metrics?.[m.id];
              return (
                <div key={m.id} title={m.hint}>
                  <span>{m.name}</span>
                  <span className="dots" role="img" aria-label={v ? `${v}점` : "없음"}>{[1, 2, 3, 4, 5].map((k) => <i key={k} className={v >= k ? "on" : ""} />)}</span>
                  <b>{v ?? "-"}</b>
                </div>
              );
            })}
          </div>
        </div>

        <div className="bi-facts">
          <div><span>합의 등급</span><b><Grade g={consensus(deal)} /> <span className="muted">{deal.vote_count}표</span></b></div>
          <div><span>질문</span><b>{deal.question_count}건{deal.open_questions ? ` (미답변 ${deal.open_questions})` : ""}</b></div>
          {facts.map(([k, v]) => <div key={k}><span>{k}</span><b>{v}</b></div>)}
        </div>

        {deal.summary && <div><h6>상품 설명</h6><p className="bi-text">{deal.summary}</p></div>}
        {deal.next_action && <div><h6>검토 필요 사항</h6><p className="bi-text">{deal.next_action}</p></div>}
        {deal.risks && <div><h6>리스크</h6><p className="bi-text">{deal.risks}</p></div>}

        <Link to={`/deals/${deal.id}`} className="btn dark" style={{ alignSelf: "flex-start" }}>딜 상세 열기 →</Link>
      </aside>
    </>
  );
}
