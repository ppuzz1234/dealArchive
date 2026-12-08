/* 대시보드 — 아카이브 전체를 한눈에: KPI · 분류 트리맵 · 분류별 등급 분포 · 지표 점 크기 표 · 지역/담당자 · 최근 활동 */
import { Suspense, lazy, useEffect, useMemo, useRef, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { useApp } from "../context.jsx";
import { api } from "../api.js";
import { ATTRACT_IDS, EASE_IDS, groupScore, GRADE_IDS, GRADE_SCORE, ddayOf, fmtAgo, fmtDday, fmtMD, gradeVar, metricAverages, parseYmd, scoreOf, sourcingNudge, canOpen, stageOf, toYmd, upcomingEvent, TOP_PRIORITY, topPriorityIds } from "../lib.js";
import { ChartCard, DotLegend, DotMatrix, GradeLegend, GradeStackBars, HBars, MIX_VAR, MixLegend, TT, Treemap } from "../components/charts.jsx";
import { Avatar, Grade, Loading, Empty } from "../components/ui.jsx";
import NeedsFlow from "../components/NeedsFlow.jsx";
import { NEED_NONE, needsOf } from "../needs.js";
import DealPanel from "../components/DealPanel.jsx";
import { useArrowNav } from "../useArrowNav.js";

// 상품 매트릭스(대시보드2 의 우선순위 매트릭스와 같은 부품) — 차트 라이브러리(ECharts)가 커서 대시보드가 뜬 뒤 따로 내려받는다
const PriorityMatrix = lazy(() => import("./BI.jsx").then((m) => ({ default: m.PriorityMatrix })));
/* 상위 평가 딜 타일 — 지금은 화면에서 숨겨 둔다(삭제 아님, 204번 요청). 다시 보이려면 true 로 */
const SHOW_TOP_DEALS = false;

const VIEW_KEY = "da.dash.view";

export default function Dashboard() {
  const { meta, deals, schedule, userId, me } = useApp();
  const nav = useNavigate();
  const [activity, setActivity] = useState([]);
  useEffect(() => { api.activity(6).then(setActivity).catch(() => {}); }, [deals]);

  // 딜 맵 색 = 대분류별 담당자 등급 평균. 비공개 등급이 섞여 있어 서버가 계산한 결과만 받는다 (null 불러오는 중 · false 실패)
  const [ownerGrades, setOwnerGrades] = useState(null);
  useEffect(() => { api.ownerGrades().then(setOwnerGrades).catch(() => setOwnerGrades((x) => x || false)); }, [deals]);
  // 딜 맵 관점 — product: 상품 분류(대분류) · need: 전략 관점(주 접점 고객 니즈 타일) · value: 가치 관점(BI '전략적 접근'의 리본 흐름, 이때는 옆의 등급 분포 카드를 접는다). 니즈별 등급도 서버 계산값
  // 가치 관점에서 딜을 누르면 BI 화면과 같은 세부 패널이 오른쪽에서 열린다 — 주소의 ?deal= 로 기억(뒤로 가기로 닫힘, 그 주소로 들어오면 가치 관점으로 시작)
  const [sp, setSp] = useSearchParams();
  const dealId = Number(sp.get("deal")) || null;
  const setDeal = (id, replace) => { const n = new URLSearchParams(sp); if (id) n.set("deal", String(id)); else n.delete("deal"); setSp(n, { replace }); };
  const flowOrder = useRef(null); // 리본에 놓인 딜 순서(위 → 아래) — 패널의 이전·다음 딜
  // 처음은 전략관점(175번). 보던 관점은 이 탭에 기억해, 타일을 눌러 아카이브에 갔다가 돌아오면 같은 관점으로 열린다(218번)
  const [mapBy, setMapByState] = useState(() => { if (dealId) return "value"; try { const v = sessionStorage.getItem(VIEW_KEY); return ["need", "product", "value"].includes(v) ? v : "need"; } catch { return "need"; } });
  const setMapBy = (v) => { try { sessionStorage.setItem(VIEW_KEY, v); } catch { /* 저장 불가 환경 */ } setMapByState(v); };

  // 등급별 딜 수(A등급 수 · 등급 분포) = 담당자 등급 기준. 비공개 등급도 건수에는 들어가므로 서버가 센 값만 받는다 (null 불러오는 중 · false 실패)
  const [gradeCounts, setGradeCounts] = useState(null);
  useEffect(() => { api.ownerGradeCounts().then(setGradeCounts).catch(() => setGradeCounts((x) => x || false)); }, [deals]);

  const view = useMemo(() => {
    if (!meta || !deals) return null;
    const byCat = meta.categories.map((c) => {
      const list = deals.filter((d) => d.category === c.id);
      const counts = (gradeCounts && gradeCounts.byCategory[c.id]) || NO_COUNTS;
      return { c, list, counts, metrics: metricAverages(meta, list) };
    }).filter((x) => x.list.length);

    // 주 접점 니즈별 묶음 — 니즈가 없는 딜은 '니즈 미지정'
    const defs = meta.needs || [];
    const byNeed = [...defs, NEED_NONE].map((n) => ({ n, list: deals.filter((d) => (needsOf(d, defs)[0] || NEED_NONE.id) === n.id) })).filter((x) => x.list.length);

    const regions = meta.regions.map((r) => ({ key: r, label: r, value: deals.filter((d) => d.region === r).length })).filter((r) => r.value).sort((a, b) => b.value - a.value);
    const owners = Object.values(deals.reduce((acc, d) => {
      const k = d.owner_name || "미지정";
      acc[k] = acc[k] || { key: k, label: k, value: 0 };
      acc[k].value += 1;
      return acc;
    }, {})).sort((a, b) => b.value - a.value);

    const review = deals.filter((d) => d.status === "review");
    // 상위 평가 딜 — 담당자 등급이 높은 순, 같은 등급 안에서는 투표 평균순. 등급이 아직 비공개인 딜은 값을 받지 못하므로 순위에 넣지 않는다
    const top = [...deals].filter((d) => d.owner_grade)
      .sort((a, b) => GRADE_SCORE[b.owner_grade] - GRADE_SCORE[a.owner_grade] || (b.avg_score ?? 0) - (a.avg_score ?? 0) || b.vote_count - a.vote_count).slice(0, 6);
    return {
      byCat, byNeed, regions, owners, review, top,
      mix: gradeCounts ? gradeCounts.total : NO_COUNTS,
      aCount: gradeCounts ? gradeCounts.total.A : null,
      pending: userId ? review.filter((d) => !d.my_grade).length : null,
      openQ: deals.reduce((s, d) => s + d.open_questions, 0),
      tbd: deals.filter((d) => !d.vote_count).length,
    };
  }, [meta, deals, userId, gradeCounts]);

  const valueOn = mapBy === "value" && !!meta?.needs && !!meta?.stages;
  const stepId = (dir) => {
    const ids = flowOrder.current;
    return valueOn && dealId && ids?.includes(dealId) ? ids[ids.indexOf(dealId) + dir] ?? null : null;
  };
  const stepDeal = (dir) => { const to = stepId(dir); return to != null ? () => setDeal(to, true) : null; };
  const prevDeal = stepDeal(-1), nextDeal = stepDeal(1);
  useArrowNav(prevDeal, nextDeal);

  if (!view) return <Loading />;
  // 경영진처럼 아카이브 · 상품 등록 · 심사 보드를 열 수 없는 사용자에게는 그쪽으로 가는 단추 · 누르기를 없앤다(216번)
  const canDeals = canOpen(me, "/deals"), canNew = canOpen(me, "/new"), canReview = canOpen(me, "/review");
  const goDeals = (query) => { if (canDeals) nav(`/deals?${query}`, { state: { from: "dash" } }); }; // from: 아카이브가 '대시보드로' 단추를 보인다
  const nudge = canNew ? sourcingNudge(schedule, userId) : null;
  const toCat = (id) => goDeals(`cat=${id}`);
  const ownerGrade = (id) => (ownerGrades ? ownerGrades[id] || "미평가" : "-");
  const byNeedView = mapBy === "need" && !!meta.needs;
  // 딜 맵 타일의 등급 구성 막대 = 묶음별 담당자 등급 건수(서버가 센 값 — 비공개 등급도 건수에는 들어간다)
  const mapMix = gradeCounts ? (byNeedView ? gradeCounts.byNeed : gradeCounts.byCategory) || {} : gradeCounts;
  // 관점에 따라 타일 묶음만 바꾼다: [id, 이름, 딜 목록, 누르면 갈 곳, 툴팁 덧붙임]
  const mapGroups = byNeedView
    ? view.byNeed.map((x) => ({ id: x.n.id, name: x.n.name, list: x.list, go: () => goDeals(`need=${x.n.id}`), extra: x.n.id === NEED_NONE.id ? ["니즈", "미지정"] : ["함께 닿는 딜까지", `${deals.filter((d) => needsOf(d, meta.needs).includes(x.n.id)).length}건`],
        // 키워드별 건수(215번) — 키워드를 정하지 않은 딜은 '미지정'
        kw: x.n.subs?.length ? [...x.n.subs.map((s) => [s.name, x.list.filter((d) => d.need_sub === s.id).length]), ["미지정", x.list.filter((d) => !x.n.subs.some((s) => s.id === d.need_sub)).length]].filter((k) => k[1]).map((k) => k.join(" ")).join(" · ") : "" }))
    : view.byCat.map((x) => ({ id: x.c.id, name: x.c.name, list: x.list, go: () => toCat(x.c.id), extra: ["소분류", `${new Set(x.list.map((d) => d.subcategory)).size}개`] }));
  // 중요도 순위 5위 안의 딜이 든 묶음은 타일에 주황 테두리(196번)
  const topIds = topPriorityIds(deals);
  const topIn = (list) => list.filter((d) => topIds.has(d.id));
  // 가치 관점 — BI 화면과 같은 값(단계 · 종합 점수 · 담당자)을 붙여 리본 흐름에 넘긴다. 니즈 연결 바꾸기(끌어다 놓기)는 BI 화면에서만
  const valueView = valueOn;
  // 우선순위 매트릭스도 같은 목록을 쓴다(매력도 · 실행 용이성 = 6대 지표를 셋씩 묶은 평균). 매트릭스의 점을 눌러도 같은 세부 패널이 열린다
  const flowList = meta.stages ? deals.map((d) => ({ ...d, _stage: stageOf(d), _score: scoreOf(d, meta), _attract: groupScore(d, ATTRACT_IDS), _ease: groupScore(d, EASE_IDS), _owner: d.owner_name || "미지정" })) : null;
  const panelDeal = dealId && flowList ? flowList.find((d) => d.id === dealId) : null;
  const stageName = (id) => meta.stages?.find((s) => s.id === id)?.name || id;
  // 관점 버튼 — 세 관점을 늘 모두 보여 주고, 지금 보고 있는 관점을 채워서 표시한다(192번 — 예전에는 지금 관점을 뺀 나머지만 보여 줘 헷갈렸다)
  const VIEWS = [["need", "전략관점", "고객 니즈 기준으로 보기"], ["product", "상품관점", "상품 분류(대분류) 기준으로 보기"], ...(meta.stages ? [["value", "가치관점", "고객 니즈 → 딜 → 단계 → 상품 흐름으로 보기"]] : [])];
  const curView = valueView ? "value" : byNeedView ? "need" : "product";
  const viewBtns = meta.needs && (
    <div className="seg view-seg" role="tablist" aria-label="딜 맵 관점">
      {VIEWS.map(([id, label, title]) => (
        <button key={id} type="button" role="tab" aria-selected={id === curView} className={id === curView ? "on" : ""} onClick={() => { if (id === curView) return; setMapBy(id); if (dealId) setDeal(null, true); }} title={title}>{label}</button>
      ))}
    </div>
  );

  return (
    <>
      <div className="page-head dash-head">
        <div>
          {/* <div className="eyebrow">{todayLabel()}</div> */}
          <h1>Project Beyond Dashboard</h1>
        </div>
        <div className="actions">
          {canNew && <Link to="/new" className="btn dark">+ 상품 등록</Link>}
        </div>
      </div>

      <RoundStrip schedule={schedule} nudge={nudge} userId={userId} />

      <div className="card kpi-panel">
        <div className="kpi hero">
          <div><div className="label">전체 딜</div><div className="value">{deals.length}<small>건</small></div></div>
          <div>
            <div className="mix" role="img" aria-label={MIX_KEYS.map((k) => `${MIX_LABEL(k)} ${view.mix[k]}건`).join(", ")}>
              {MIX_KEYS.filter((k) => view.mix[k]).map((k) => <i key={k} className={k === "none" ? "mix-none" : undefined} style={{ flex: view.mix[k], background: mixColor(k) }} />)}
            </div>
            <div className="legend">
              {MIX_KEYS.map((k) => <span key={k}><i className={k === "none" ? "mix-none" : undefined} style={{ background: mixColor(k) }} />{MIX_LABEL(k)} {view.mix[k]}</span>)}
            </div>
          </div>
        </div>
        <Kpi label="A등급" value={view.aCount} meta="담당자 등급 기준" />
        <Kpi label="심사중" value={view.review.length} meta={canReview ? <Link to="/review">심사 보드 →</Link> : "심사 보드에 올라온 딜"} />
        <Kpi label="내 투표 대기" value={view.pending} meta={!userId ? "담당자 선택 필요" : view.pending ? "심사중 딜 중 미투표" : "모두 투표했습니다"} />
        <Kpi label="미답변 질문" value={view.openQ} meta={view.openQ ? "담당자 답변 대기" : "답변 대기 없음"} />
      </div>

      <div className={`dash-map ${valueView ? "wide" : ""}`}>
        {valueView ? (
          <NeedsFlow className="dash-map-main" title="상품 분류" noTable right={viewBtns} list={flowList} stages={meta.stages} needs={meta.needs} selected={dealId} onOrder={(ids) => { flowOrder.current = ids; }} onDeal={(id) => setDeal(id, false)} />
        ) : (
        <ChartCard
          className="dash-map-main"
          title="상품 분류"
          legend={<><span className="tm-hot-key"><i />중요도 {TOP_PRIORITY}위 이내 딜</span><span className="tm-mix-key">막대 = 등급 구성</span><MixLegend /></>}
          right={viewBtns}
        >
          {mapMix ? (
            <Treemap
              plain bigName
              height={MAP_H}
              onSelect={(t) => mapGroups.find((g) => g.id === t.key)?.go()}
              items={mapGroups.map((x) => {
                const hot = topIn(x.list).sort((a, b) => a.priority - b.priority);
                const mix = mapMix[x.id] || NO_COUNTS;
                const mixText = MIX_KEYS.filter((k) => mix[k]).map((k) => `${k === "none" ? "미평가" : k} ${mix[k]}`).join(" · ") || "-";
                return {
                  key: x.id, label: x.name, value: x.list.length, tops: hot.map((d) => d.name), mix,
                  tooltip: <TT title={x.name} rows={[["딜 수", `${x.list.length}건`], ["등급 구성", mixText], ...(x.kw ? [["키워드", x.kw]] : []), x.extra, ...(hot.length ? [[`중요도 ${TOP_PRIORITY}위 이내`, hot.map((d) => d.name).join(", ")]] : [])]} />,
                };
              })}
            />
          ) : (
            <div style={{ minHeight: MAP_H }}>
              {mapMix === false && <Empty title="딜 맵을 불러오지 못했습니다">잠시 후 새로고침해 주세요</Empty>}
            </div>
          )}
        </ChartCard>
        )}

        {/* 딜 맵 옆 = 우선순위 매트릭스. 가치 관점에서는 옆으로 접혀 사라진다(폭 0 · 숨김) — 상품·전략 관점으로 돌아오면 다시 펼쳐진다 */}
        <div className="dash-map-side" aria-hidden={valueView || undefined}>
        {flowList ? (
          <Suspense fallback={<section className="card"><div className="card-head"><h3>상품 매트릭스</h3></div><div className="card-body" style={{ minHeight: MATRIX_H }}><Loading /></div></section>}>
            <PriorityMatrix title="상품 매트릭스" notes={false} topIds={topIds} list={flowList} stages={meta.stages} height={MATRIX_H} onDeal={(id) => setDeal(id, false)} />
          </Suspense>
        ) : null}
        </div>
      </div>

      <div className="grid g-main mt-16">
        <ChartCard
          title="분류 × 6대 지표" hint="분류 내 딜들의 지표 평균(1~5) · 점이 클수록 높음"
          legend={<DotLegend />}
          table={{ columns: ["대분류", ...meta.metrics.map((m) => m.name)], rows: view.byCat.map((x) => [x.c.name, ...meta.metrics.map((m) => x.metrics[m.id]?.toFixed(1))]) }}
        >
          <DotMatrix cols={meta.metrics} onSelect={(r) => toCat(r.key)}
            rows={view.byCat.map((x) => ({ key: x.c.id, label: x.c.name, values: x.metrics, n: x.list.length }))} />
        </ChartCard>

        {/* 예전에는 이 자리에 상위 평가 딜, 등급 분포는 딜 맵 옆에 있었다(204번에 우선순위 매트릭스가 딜 맵 옆으로 오면서 옮김) */}
        <ChartCard
          title="분류별 등급 분포" hint="딜별 담당자 등급 기준"
          legend={<MixLegend />}
          table={{ columns: ["대분류", "A", "B+", "B", "C", "미평가"], rows: view.byCat.map((x) => [x.c.name, x.counts.A, x.counts["B+"], x.counts.B, x.counts.C, x.counts.none]) }}
        >
          <GradeStackBars rows={view.byCat.map((x) => ({ key: x.c.id, label: x.c.name, counts: x.counts }))} onSelect={(r) => toCat(r.key)} />
        </ChartCard>
        {SHOW_TOP_DEALS && (
        <section className="card">
          <div className="card-head"><h3>상위 평가 딜</h3><span className="hint">담당자 등급순</span></div>
          <div className="card-body activity">
            {view.top.map((d) => (
              <Link key={d.id} to={`/deals/${d.id}`} className="act" style={{ alignItems: "center" }}>
                <Grade g={d.owner_grade} title="담당자 등급" />
                <div style={{ minWidth: 0 }}><div className="ellipsis" style={{ fontWeight: 600 }}>{d.name}</div><div className="muted" style={{ fontSize: 13 }}>{d.owner_name} · {d.vote_count}표</div></div>
                <span className="t" title="투표 평균(4점 만점) — 같은 등급 안에서의 순서">{d.avg_score != null ? d.avg_score.toFixed(2) : "-"}</span>
              </Link>
            ))}
          </div>
        </section>
        )}
      </div>

      <div className="grid g-3 mt-16">
        <ChartCard title="지역별 딜" hint="주요 사례 기준"
          table={{ columns: ["지역", "딜 수"], rows: view.regions.map((r) => [r.label, r.value]) }}>
          <HBars color="var(--bar-neutral)" rows={view.regions} onSelect={(r) => goDeals(`region=${encodeURIComponent(r.key)}`)} />
        </ChartCard>
        <ChartCard title="담당자별 딜"
          table={{ columns: ["담당자", "딜 수"], rows: view.owners.map((r) => [r.label, r.value]) }}>
          <HBars color="var(--bar-neutral)" rows={view.owners} onSelect={(r) => goDeals(`owner=${encodeURIComponent(r.key)}`)} />
        </ChartCard>
        <section className="card">
          <div className="card-head"><h3>최근 활동</h3><span className="hint">등록 · 투표 · 질문 · 답변</span></div>
          <div className="card-body">
            {activity.length === 0 ? <Empty title="아직 활동이 없습니다">딜에 투표하거나 질문을 남기면 여기에 표시됩니다</Empty> : (
              <div className="activity">
                {activity.map((a, i) => (
                  <div className="act" key={i}>
                    <Avatar name={a.user_name} />
                    <div style={{ minWidth: 0 }}>
                      <div className="act-line">
                        <span className="tag">{ACT_KIND[a.kind]}</span>
                        <b>{a.user_name}</b>
                        <Link to={`/deals/${a.deal_id}`} className="ellipsis">{a.deal_name}</Link>
                        {a.kind === "vote" && <Grade g={a.detail} />}
                      </div>
                      {(a.kind === "question" || a.kind === "answer") && <div className="muted ellipsis">“{a.detail}”</div>}
                    </div>
                    <span className="t">{fmtAgo(a.at)}</span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </section>
      </div>

      {panelDeal && <DealPanel ownerGrade deal={panelDeal} meta={meta} stageName={stageName} onClose={() => setDeal(null, true)} onPrev={prevDeal} onNext={nextDeal}
        nearIds={[stepId(1), stepId(2), stepId(-1), stepId(-2)]} />}
    </>
  );
}

const ACT_KIND = { deal: "등록", vote: "투표", question: "질문", answer: "답변" };
const MIX_KEYS = [...GRADE_IDS, "none"];
const MAP_H = 380;    // 대시보드 딜 맵(트리맵) 높이 — 옆의 우선순위 매트릭스 카드와 키를 맞춘다
const MATRIX_H = 384; // 대시보드의 우선순위 매트릭스 차트 높이 — 옆의 딜 맵 카드와 키를 맞춘다

const NO_COUNTS = { A: 0, "B+": 0, B: 0, C: 0, none: 0 }; // 등급별 딜 수를 아직 받지 못했을 때
const MIX_LABEL = (k) => (k === "none" ? "미평가" : k);
const mixColor = (k) => MIX_VAR[k]; // 등급 색 테마를 따른다
const WEEKDAYS = ["일", "월", "화", "수", "목", "금", "토"];
const todayLabel = () => { const d = new Date(); return `${d.getFullYear()}년 ${d.getMonth() + 1}월 ${d.getDate()}일 ${WEEKDAYS[d.getDay()]}요일`; };

/* KPI 한 칸 — 0건은 흐리게 해서 볼 것만 눈에 띄게 */
function Kpi({ label, value, meta }) {
  return (
    <div className="kpi">
      <div className="label">{label}</div>
      <div className={`value ${value === 0 ? "zero" : ""}`}>{value ?? "–"}</div>
      <div className="meta">{meta}</div>
    </div>
  );
}

/* 회차 띠 — 다가오는 딜소싱 마감일 · 심사일을 타임라인으로. 마감 D-1·당일에 미등록이면 등록 독려로 강조 */
function RoundStrip({ schedule, nudge, userId }) {
  const sourcing = upcomingEvent(schedule, "sourcing");
  const review = upcomingEvent(schedule, "review");
  if (!sourcing && !review) return null;
  const events = [sourcing && { label: "딜소싱 마감", date: sourcing.date }, review && { label: "심사일", date: review.date }]
    .filter(Boolean).sort((a, b) => a.date.localeCompare(b.date));
  const next = events[0];
  const steps = [{ label: "오늘", date: toYmd(new Date()) }, ...events];
  const submitted = sourcing && userId && sourcing.submitted?.includes(userId);
  const title = nudge
    ? `딜소싱 마감이 ${nudge.dday === 0 ? "오늘" : "내일"}(${fmtMD(nudge.date)})입니다`
    : `다음 일정은 ${next.label} ${fmtMD(next.date)}입니다`;
  const desc = nudge
    ? `이번 회차에 아직 등록한 딜이 없습니다. 마감 전에 딜을 등록해 주세요.${nudge.note ? ` ${nudge.note}` : ""}`
    : !sourcing ? "지정된 딜소싱 마감일이 없습니다."
      : submitted ? "이번 회차 딜을 등록했습니다."
        : userId ? "이번 회차에 아직 등록한 딜이 없습니다." : "담당자를 선택하면 내 등록 현황이 표시됩니다.";
  return (
    <div className={`round ${nudge ? "urgent" : ""}`} role={nudge ? "alert" : undefined}>
      <div className="round-lead">
        <div className="round-dday">{fmtDday(ddayOf((nudge || next).date))}</div>
        <div><b>{title}</b><p>{desc}</p></div>
      </div>
      <ol className="round-steps" aria-label="이번 회차 일정">
        {steps.map((s, i) => {
          const d = parseYmd(s.date);
          return (
            <li key={i} className={i > 0 && s.date === next.date && s.label === next.label ? "now" : ""}>
              <i /><b>{s.label}</b><span>{d.getMonth() + 1}.{d.getDate()} {WEEKDAYS[d.getDay()]}</span>
            </li>
          );
        })}
      </ol>
      {nudge && <Link to="/new" className="btn primary">지금 상품 등록</Link>}
    </div>
  );
}
