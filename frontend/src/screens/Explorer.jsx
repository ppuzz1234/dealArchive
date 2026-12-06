/* 딜 아카이브 탐색기 — 대분류 › 소분류 › 개별 딜 드릴다운.
   왼쪽 고정 패널: 분류 맵(타일을 눌러 하위로) + 현재 범위의 6대 지표 평균 / 오른쪽: 가로형 딜 목록.
   상태는 URL 쿼리(cat, sub, q, grade, region, owner, status, route, need, view, sort)에 두어 공유·뒤로가기가 그대로 동작한다. */
import { useEffect, useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { useApp } from "../context.jsx";
import { GRADE_IDS, matchesRoute, matchesSearch, metricAverages, scoreToGrade, avg } from "../lib.js";
import { GradeLegend, Radar, TT, Treemap } from "../components/charts.jsx";
import { DealRow, Empty, Icon, Loading } from "../components/ui.jsx";
import Select from "../components/Select.jsx";
import { NEED_NONE, needsOf } from "../needs.js";
import SheetTable from "../components/SheetTable.jsx";

const SORTS = {
  score: { name: "평가순", fn: (a, b) => (b.avg_score ?? -1) - (a.avg_score ?? -1) || b.vote_count - a.vote_count },
  recent: { name: "최근 등록순", fn: (a, b) => new Date(b.created_at) - new Date(a.created_at) },
  name: { name: "이름순", fn: (a, b) => a.name.localeCompare(b.name, "ko") },
  no: { name: "번호순", fn: (a, b) => (a.no ?? 1e9) - (b.no ?? 1e9) || a.id - b.id },
};

/* 등급 필터 = 담당자 등급 기준. 아직 공개되지 않은 등급은 값을 받지 못하므로 어느 등급에도 걸리지 않고 '비공개'로만 찾는다 */
const matchesGrade = (d, g) => !g
  || (g === "hidden" ? d.self_hidden : g === "none" ? !d.owner_grade && !d.self_hidden : d.owner_grade === g);

/* 고객 니즈 필터 = 주 접점 니즈(첫 번째) 기준 — 대시보드 전략관점 딜 맵의 타일과 같은 묶음. 'none' 은 니즈 미지정 */
const matchesNeed = (d, need, defs) => !need || (needsOf(d, defs || [])[0] || NEED_NONE.id) === need;

export default function Explorer() {
  const { meta, deals, users } = useApp();
  const [sp, setSp] = useSearchParams();
  const p = Object.fromEntries(sp.entries());
  const set = (patch) => {
    const next = { ...p, ...patch };
    for (const k of Object.keys(next)) if (!next[k]) delete next[k];
    setSp(next, { replace: false });
  };
  const view = p.view || "cards";
  const wide = view === "table";
  const sort = SORTS[p.sort] ? p.sort : "score";

  // 분류 외 필터를 먼저 적용 → 트리·차트 카운트도 필터를 반영
  const filtered = useMemo(() => (deals || []).filter((d) =>
    matchesSearch(d, p.q) &&
    matchesGrade(d, p.grade) &&
    (!p.region || d.region === p.region) &&
    (!p.owner || d.owner_name === p.owner) &&
    (!p.status || d.status === p.status) &&
    matchesRoute(d, p.route) &&
    matchesNeed(d, p.need, meta?.needs)
  ), [deals, meta, p.q, p.grade, p.region, p.owner, p.status, p.route, p.need]);

  if (!meta || !deals) return <Loading />;

  const cat = meta.categories.find((c) => c.id === p.cat);
  const sub = cat?.subs.find((s) => s.id === p.sub);
  const inScope = filtered.filter((d) => (!cat || d.category === cat.id) && (!sub || d.subcategory === sub.id));
  const list = [...inScope].sort(SORTS[sort].fn);
  const activeFilters = ["q", "grade", "region", "owner", "status", "route", "need"].filter((k) => p[k]);

  return (
    <>
      <div className="page-head ex-head">
        <div className="ex-title">
          <h1>딜 아카이브</h1>
          <div className="crumbs" aria-label="분류 경로">
            <button onClick={() => set({ cat: "", sub: "" })} className={!cat ? "cur" : ""}>전체 {filtered.length}</button>
            {cat && <><Icon name="chevron" width={12} /><button onClick={() => set({ sub: "" })} className={!sub ? "cur" : ""}>{cat.name}</button></>}
            {sub && <><Icon name="chevron" width={12} /><span className="cur">{sub.name}</span></>}
          </div>
        </div>
        <div className="actions">
          <div className="seg" role="group" aria-label="보기 방식">
            <button className={view === "cards" ? "on" : ""} onClick={() => set({ view: "" })}>카드</button>
            <button className={view === "table" ? "on" : ""} onClick={() => set({ view: "table" })}>표</button>
          </div>
        </div>
      </div>

      {/* 표 보기: 왼쪽 패널을 접고 전체 폭으로 시트형 리스트를 펼친다 (분류는 필터의 드롭다운으로) */}
      <div className={`explorer ${wide ? "wide wide-page" : ""}`}>
        {!wide && <SidePanel meta={meta} all={filtered} cat={cat} sub={sub} onPick={(c, s) => set({ cat: c, sub: s })} />}

        <div className="grid" style={{ gap: 16, minWidth: 0 }}>
          <div className="filters">
            {wide && (
              <Select value={p.cat || ""} onChange={(e) => set({ cat: e.target.value, sub: "" })} aria-label="대분류">
                <option value="">분류 전체</option>
                {meta.categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
              </Select>
            )}
            <input type="search" placeholder="검색" value={p.q || ""} onChange={(e) => set({ q: e.target.value })} aria-label="검색" style={{ width: 200 }} />
            <Select value={p.grade || ""} onChange={(e) => set({ grade: e.target.value })} aria-label="담당자 등급">
              <option value="">담당자 등급 전체</option>
              {GRADE_IDS.map((g) => <option key={g} value={g}>{g}</option>)}
              <option value="none">미평가</option>
              <option value="hidden">비공개(?)</option>
            </Select>
            <Select value={p.region || ""} onChange={(e) => set({ region: e.target.value })} aria-label="지역">
              <option value="">지역 전체</option>
              {meta.regions.map((r) => <option key={r}>{r}</option>)}
            </Select>
            <Select value={p.owner || ""} onChange={(e) => set({ owner: e.target.value })} aria-label="담당자">
              <option value="">담당자 전체</option>
              {users.map((u) => <option key={u.id}>{u.name}</option>)}
            </Select>
            <Select value={p.status || ""} onChange={(e) => set({ status: e.target.value })} aria-label="상태">
              <option value="">상태 전체</option>
              {meta.statuses.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
            </Select>
            <Select value={p.route || ""} onChange={(e) => set({ route: e.target.value })} aria-label="추진 방식">
              <option value="">추진 방식 전체</option>
              {(meta.routes || []).map((r) => <option key={r.id} value={r.id}>{r.name} 가능</option>)}
              <option value="decided">방식 확정</option>
              <option value="undecided">방식 미확정</option>
            </Select>
            {meta.needs && (
              <Select value={p.need || ""} onChange={(e) => set({ need: e.target.value })} aria-label="고객 니즈">
                <option value="">고객 니즈 전체</option>
                {meta.needs.map((n) => <option key={n.id} value={n.id}>{n.name}</option>)}
                <option value={NEED_NONE.id}>{NEED_NONE.name}</option>
              </Select>
            )}
            <Select value={sort} onChange={(e) => set({ sort: e.target.value === "score" ? "" : e.target.value })} aria-label="정렬">
              {Object.entries(SORTS).map(([k, s]) => <option key={k} value={k}>{s.name}</option>)}
            </Select>
            {activeFilters.length > 0 && (
              <button className="btn ghost sm" onClick={() => set(Object.fromEntries(activeFilters.map((k) => [k, ""])))}>필터 초기화</button>
            )}
          </div>

          {list.length === 0 ? (
            <div className="card"><Empty title="조건에 맞는 딜이 없습니다">필터를 줄이거나 다른 분류를 선택해 보세요</Empty></div>
          ) : view === "cards" ? (
            <div className="deal-rows">{list.map((d) => <DealRow key={d.id} deal={d} />)}</div>
          ) : (
            <SheetTable deals={list} />
          )}
        </div>
      </div>
    </>
  );
}

/* 왼쪽 고정 패널 — 위: 분류 맵(전체 → 대분류 → 소분류로 타일을 눌러 이동, '상위'로 되돌아감) / 아래: 현재 범위의 6대 지표 평균 */
const SIDE_REST = 602; // 창 높이에서 분류 맵 차트를 뺀 나머지(px) — 패널 위쪽 영역 + 맵 타일 머리 + 지표 타일 + 여백

function SidePanel({ meta, all, cat, sub, onPick }) {
  const tile = (key, label, list, onSel, action) => {
    const s = avg(list.map((d) => d.avg_score).filter((v) => v != null));
    // 면적은 딜 수의 제곱근 비율 — 딜이 많은 분류가 자리를 독차지하지 않아 작은 분류도 이름 전체가 들어간다
    return {
      key, label, value: list.length, weight: Math.sqrt(list.length), grade: scoreToGrade(s), onSel,
      tooltip: <TT title={label} rows={[["딜 수", `${list.length}건`], ["평균 점수", s ? `${s.toFixed(2)} / 4` : "-"], ["클릭", action]]} />,
    };
  };

  // 분류 맵 높이 — 두 타일이 화면 높이에 딱 들어가도록 창 높이에서 나머지(상단 바·지표 타일·여백)를 뺀다. FHD에서 약 400px
  const [vh, setVh] = useState(() => window.innerHeight);
  useEffect(() => {
    const on = () => setVh(window.innerHeight);
    window.addEventListener("resize", on);
    return () => window.removeEventListener("resize", on);
  }, []);
  const mapH = Math.max(200, Math.min(440, vh - SIDE_REST));

  const catDeals = cat ? all.filter((d) => d.category === cat.id) : all;
  const scope = sub ? catDeals.filter((d) => d.subcategory === sub.id) : catDeals;
  // 전체: 대분류 타일 / 대분류 안: 소분류 타일(선택한 소분류는 강조, 다시 누르면 선택 해제)
  const items = cat
    ? cat.subs.map((s) => tile(s.id, s.name, catDeals.filter((d) => d.subcategory === s.id),
        () => onPick(cat.id, sub?.id === s.id ? "" : s.id), sub?.id === s.id ? "선택 해제" : "이 소분류만 보기"))
    : meta.categories.map((c) => tile(c.id, c.name, all.filter((d) => d.category === c.id), () => onPick(c.id, ""), "소분류로 이동"));

  // 비교 기준인 평균은 항상 기본색(파랑), 선택한 분류는 강조색(주황·빨강 계열). 둘이 함께 나올 때 평균은 가늘고 흐리게(soft)
  const series = cat ? [
    { name: sub ? sub.name : cat.name, values: metricAverages(meta, scope), color: "var(--s2)" },
    { name: sub ? `${cat.name} 평균` : "전체 평균", values: metricAverages(meta, sub ? catDeals : all), color: "var(--s1)", soft: true },
  ] : [{ name: "전체 평균", values: metricAverages(meta, all), color: "var(--s1)" }];

  return (
    <aside className="ex-side" aria-label="분류 맵과 지표 평균">
      <section className="card">
        <div className="card-head">
          <h3 className="ellipsis">{cat ? cat.name : "분류 맵"}</h3>
          <span className="hint">{cat ? "소분류" : "대분류"}</span>
          {/* 전체 화면에서도 자리를 차지하게 두어(숨김) 단계가 바뀌어도 타일 크기가 변하지 않는다 */}
          <button className="btn ghost sm right" style={{ visibility: cat ? "visible" : "hidden" }} tabIndex={cat ? 0 : -1} aria-hidden={!cat}
            onClick={() => cat && (sub ? onPick(cat.id, "") : onPick("", ""))}>
            <Icon name="back" width={13} /> 뒤로
          </button>
        </div>
        <div className="card-body">
          <div className="legend"><GradeLegend /></div>
          {items.some((i) => i.value > 0)
            ? <Treemap dense wrap height={mapH} items={items} active={sub?.id ?? null} onSelect={(t) => t.onSel()} />
            : <Empty title="딜 없음">필터를 줄여 보세요</Empty>}
        </div>
      </section>

      <section className="card">
        <div className="card-head"><h3>6대 지표 평균</h3><span className="hint">{scope.length}건 기준</span></div>
        <div className="card-body">
          <div className="legend">{series.map((s) => <span key={s.name}><i className="line" style={{ background: s.color, opacity: s.soft ? 0.5 : 1, height: s.soft ? 1.5 : undefined }} />{s.name}</span>)}</div>
          <div className="radar-fit"><Radar metrics={meta.metrics} series={series} size={224} spread /></div>
        </div>
      </section>
    </aside>
  );
}
