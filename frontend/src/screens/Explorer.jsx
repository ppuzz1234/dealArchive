/* 아카이브 탐색기 — 대분류 › 소분류 › 개별 딜 드릴다운.
   왼쪽 고정 패널: 분류 맵(타일을 눌러 하위로) + 현재 범위의 6대 지표 평균 / 오른쪽: 가로형 딜 목록.
   상태는 URL 쿼리(cat, sub, q, grade, region, owner, status, route, need, view, sort)에 두어 공유·뒤로가기가 그대로 동작한다.
   보기 방식: 중요도(기본 — 중요도 순위대로, 줄 왼쪽 손잡이를 끌어 순위를 바꾼다) · 카드 · 표. */
import { useEffect, useMemo, useRef, useState } from "react";
import { useLocation, useNavigate, useSearchParams } from "react-router-dom";
import { useApp } from "../context.jsx";
import { GRADE_IDS, TOP_PRIORITY, matchesRoute, matchesSearch, metricAverages, topPriorityIds } from "../lib.js";
import { MIX_KEYS, MixLegend, Radar, TT, Treemap } from "../components/charts.jsx";
import { DealRow, Empty, Icon, Loading } from "../components/ui.jsx";
import Select from "../components/Select.jsx";
import { NEED_NONE, needsOf } from "../needs.js";
import SheetTable from "../components/SheetTable.jsx";
import { api } from "../api.js";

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
const matchesNeed = (d, need, defs, nsub) => !need || ((needsOf(d, defs || [])[0] || NEED_NONE.id) === need && (!nsub || d.need_sub === nsub));

export default function Explorer() {
  const { meta, deals, users, userId, reloadDeals, toast } = useApp();
  // 방금 끌어다 놓은 순위 — 서버에 저장하고 목록을 다시 받을 때까지 화면이 먼저 따라간다 { [딜 id]: 순위 }
  const [moved, setMoved] = useState(null);
  const [sp, setSp] = useSearchParams();
  // 대시보드의 타일 · 막대를 눌러 들어왔으면 제목 앞에 '대시보드' 단추를 둔다(218번). 필터를 바꿔도 유지되게 주소를 바꿀 때 함께 넘긴다
  const loc = useLocation(), nav = useNavigate();
  const fromDash = loc.state?.from === "dash";
  const p = Object.fromEntries(sp.entries());
  const set = (patch) => {
    const next = { ...p, ...patch };
    for (const k of Object.keys(next)) if (!next[k]) delete next[k];
    setSp(next, { replace: false, state: loc.state });
  };
  const view = ["cards", "table"].includes(p.view) ? p.view : "priority"; // 처음은 중요도 보기(191번)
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
    matchesNeed(d, p.need, meta?.needs, p.nsub)
  ), [deals, meta, p.q, p.grade, p.region, p.owner, p.status, p.route, p.need, p.nsub]);

  if (!meta || !deals) return <Loading />;

  const cat = meta.categories.find((c) => c.id === p.cat);
  const sub = cat?.subs.find((s) => s.id === p.sub);
  const inScope = filtered.filter((d) => (!cat || d.category === cat.id) && (!sub || d.subcategory === sub.id));
  const byPriority = view === "priority";
  // 중요도 5위 이내(필터와 관계없이 전체 딜 기준) — 줄에 주황 테두리. 방금 끌어다 놓은 순위도 바로 반영
  const topIds = topPriorityIds(deals.map((d) => (moved?.[d.id] != null ? { ...d, priority: moved[d.id] } : d)));
  const prio = (d) => moved?.[d.id] ?? d.priority ?? 1e9;
  const list = [...inScope].sort(byPriority ? (a, b) => prio(a) - prio(b) || a.id - b.id : SORTS[sort].fn);
  /* 줄을 옮김 — ids 는 지금 보이는 딜의 새 순서. 그 딜들이 차지하던 순위 번호를 새 순서대로 다시 나눈다(서버도 같은 계산) */
  const reorder = async (ids) => {
    const slots = list.map(prio).sort((a, b) => a - b);
    setMoved({ ...(moved || {}), ...Object.fromEntries(ids.map((id, i) => [id, slots[i]])) });
    try { await api.setPriority(ids); await reloadDeals(); }
    catch (e) { toast(e.message || "순위를 저장하지 못했습니다", "error"); await reloadDeals().catch(() => {}); }
    setMoved(null);
  };
  const activeFilters = ["q", "grade", "region", "owner", "status", "route", "need", "nsub"].filter((k) => p[k]);
  const needDef = meta.needs?.find((n) => n.id === p.need);

  return (
    <>
      <div className="page-head ex-head">
        <div className="ex-title">
          {fromDash && <button type="button" className="btn sm back-dash" onClick={() => nav("/")} title="대시보드로 돌아가기"><Icon name="back" width={14} />대시보드</button>}
          <h1>Products Archive</h1>
          <div className="crumbs" aria-label="분류 경로">
            <button onClick={() => set({ cat: "", sub: "" })} className={!cat ? "cur" : ""}>전체 {filtered.length}</button>
            {cat && <><Icon name="chevron" width={12} /><button onClick={() => set({ sub: "" })} className={!sub ? "cur" : ""}>{cat.name}</button></>}
            {sub && <><Icon name="chevron" width={12} /><span className="cur">{sub.name}</span></>}
          </div>
        </div>
        <div className="actions">
          <div className="seg" role="group" aria-label="보기 방식">
            <button className={byPriority ? "on" : ""} onClick={() => set({ view: "" })} title="중요한 순서대로 보고, 줄을 끌어 순위를 바꿉니다">중요도</button>
            <button className={view === "cards" ? "on" : ""} onClick={() => set({ view: "cards" })}>카드</button>
            <button className={view === "table" ? "on" : ""} onClick={() => set({ view: "table" })}>표</button>
          </div>
        </div>
      </div>

      {/* 표 보기: 왼쪽 패널을 접고 전체 폭으로 시트형 리스트를 펼친다 (분류는 필터의 드롭다운으로) */}
      <div className={`explorer ${wide ? "wide wide-page" : ""}`}>
        {!wide && <SidePanel meta={meta} all={filtered} cat={cat} sub={sub} topIds={topIds} prio={prio} onPick={(c, s) => set({ cat: c, sub: s })} />}

        <div className="grid" style={{ gap: 16, minWidth: 0 }}>
          <div className="filters">
            {wide && (
              <Select value={p.cat || ""} onChange={(e) => set({ cat: e.target.value, sub: "" })} aria-label="대분류">
                <option value="">분류 전체</option>
                {meta.categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
              </Select>
            )}
            <input type="search" placeholder="검색" value={p.q || ""} onChange={(e) => set({ q: e.target.value })} aria-label="검색" />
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
              <Select value={p.need || ""} onChange={(e) => set({ need: e.target.value, nsub: "" })} aria-label="고객 니즈">
                <option value="">고객 니즈 전체</option>
                {meta.needs.map((n) => <option key={n.id} value={n.id}>{n.name}</option>)}
                <option value={NEED_NONE.id}>{NEED_NONE.name}</option>
              </Select>
            )}
            {/* 니즈를 고르면 그 아래 키워드로 한 번 더 좁힌다 */}
            {needDef?.subs?.length > 0 && (
              <Select value={p.nsub || ""} onChange={(e) => set({ nsub: e.target.value })} aria-label="키워드">
                <option value="">키워드 전체</option>
                {needDef.subs.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
              </Select>
            )}
            {/* 중요도 보기는 순위대로만 보여 준다 — 정렬 고르기를 숨긴다 */}
            {!byPriority && (
              <Select value={sort} onChange={(e) => set({ sort: e.target.value === "score" ? "" : e.target.value })} aria-label="정렬">
                {Object.entries(SORTS).map(([k, s]) => <option key={k} value={k}>{s.name}</option>)}
              </Select>
            )}
            {activeFilters.length > 0 && (
              <button className="btn ghost sm" onClick={() => set(Object.fromEntries(activeFilters.map((k) => [k, ""])))}>필터 초기화</button>
            )}
          </div>

          {list.length === 0 ? (
            <div className="card"><Empty title="조건에 맞는 딜이 없습니다">필터를 줄이거나 다른 분류를 선택해 보세요</Empty></div>
          ) : byPriority ? (
            <PriorityList list={list} canMove={!!userId} onMove={reorder} topIds={topIds} />
          ) : view === "cards" ? (
            <div className="deal-rows">{list.map((d) => <DealRow key={d.id} deal={d} top={topIds.has(d.id)} />)}</div>
          ) : (
            <SheetTable deals={list} />
          )}
        </div>
      </div>
    </>
  );
}

/* 중요도 보기 — 가장 중요한 딜부터. 줄 맨 왼쪽 손잡이를 잡고 위아래로 끌어 놓으면 그 자리의 순위가 된다(놓는 순간 저장).
   끄는 동안: 잡은 줄은 손을 따라오고, 지나친 줄들은 한 칸씩 비켜 준다. 화면 위아래 끝에 가까이 가면 저절로 스크롤된다.
   손잡이에 초점을 두고 ↑ · ↓ 를 누르면 한 칸씩 옮긴다. 사용자를 고르지 않았으면 손잡이가 나오지 않는다 */
const EDGE = 90; // 화면 끝에서 이 안쪽으로 들어오면 스크롤(px)
function PriorityList({ list, canMove, onMove, topIds }) {
  const box = useRef(null);
  const g = useRef(null);            // 끄는 중의 값 { from, startY, startScroll, y, mids[], tops[], bottoms[], step }
  const [drag, setDrag] = useState(null); // { from, to, dy }
  const ids = list.map((d) => d.id);

  const update = () => {
    const s = g.current; if (!s) return;
    const dy = s.y - s.startY + (window.scrollY - s.startScroll);
    /* 놓일 자리 — 위 · 아래 방향에 같은 기준: 잡은 줄의 '나아가는 쪽 가장자리'가 이웃 줄의 가운데를 넘으면 자리를 바꾼다.
       (아래로 끌 때는 잡은 줄의 아랫변, 위로 끌 때는 윗변. 이웃 줄을 절반 덮으면 바뀌는 셈이라 줄 높이가 달라도 양쪽이 같다) */
    const top = s.tops[s.from] + dy, bottom = s.bottoms[s.from] + dy;
    let to = 0; s.mids.forEach((m, i) => { if (i < s.from ? m <= top : i > s.from && m < bottom) to += 1; });
    setDrag({ from: s.from, to, dy });
  };
  // 끄는 동안 화면 끝에서 스크롤
  useEffect(() => {
    if (!drag) return undefined;
    const t = setInterval(() => {
      const s = g.current; if (!s) return;
      const v = s.y < EDGE ? -Math.ceil((EDGE - s.y) / 6) : s.y > window.innerHeight - EDGE ? Math.ceil((s.y - (window.innerHeight - EDGE)) / 6) : 0;
      if (v) { window.scrollBy(0, v); update(); }
    }, 16);
    return () => clearInterval(t);
  }, [!!drag]); // eslint-disable-line react-hooks/exhaustive-deps

  const down = (e, i) => {
    if (e.button != null && e.button !== 0) return;
    const rows = [...box.current.children];
    const rects = rows.map((r) => r.getBoundingClientRect());
    g.current = { from: i, startY: e.clientY, y: e.clientY, startScroll: window.scrollY, mids: rects.map((r) => r.top + r.height / 2), tops: rects.map((r) => r.top), bottoms: rects.map((r) => r.bottom),
      // 비켜 주는 거리 = 잡은 줄의 높이 + 줄 사이 간격(줄마다 높이가 달라도 빈 자리가 꼭 맞게)
      step: rects[i].height + (rects.length > 1 ? rects[1].top - rects[0].bottom : 0) };
    e.currentTarget.setPointerCapture(e.pointerId);
    setDrag({ from: i, to: i, dy: 0 });
  };
  const move = (e) => { if (g.current) { g.current.y = e.clientY; update(); } };
  const up = (cancel) => {
    const d = drag; g.current = null; setDrag(null);
    if (!d || cancel || d.to === d.from) return;
    const next = [...ids]; next.splice(d.to, 0, next.splice(d.from, 1)[0]);
    onMove(next);
  };
  const key = (e, i) => {
    const to = e.key === "ArrowUp" ? i - 1 : e.key === "ArrowDown" ? i + 1 : null;
    if (to == null || to < 0 || to >= ids.length) return;
    e.preventDefault();
    const next = [...ids]; next.splice(to, 0, next.splice(i, 1)[0]);
    onMove(next);
    // 옮긴 줄의 손잡이에 초점을 다시 둔다(줄이 key 로 유지되어 대개 그대로지만, 다시 그려진 뒤 확실히)
    const id = ids[i]; requestAnimationFrame(() => box.current?.querySelector(`[data-grip="${id}"]`)?.focus());
  };
  const shift = (i) => {
    if (!drag) return undefined;
    if (i === drag.from) return { transform: `translateY(${drag.dy}px)`, zIndex: 5, position: "relative" };
    const step = g.current?.step || 0;
    const y = drag.from < i && i <= drag.to ? -step : drag.to <= i && i < drag.from ? step : 0;
    return { transform: `translateY(${y}px)` };
  };

  return (
    <div className={`deal-rows prio-rows ${drag ? "dragging" : ""}`} ref={box}>
      {list.map((d, i) => (
        <div key={d.id} className={`prio-item ${drag?.from === i ? "lifted" : ""}`} style={shift(i)}>
          <DealRow deal={d} top={topIds?.has(d.id)} grip={canMove ? (
            <button type="button" className="prio-grip" data-grip={d.id} aria-label={`${d.name} — 순위 옮기기(끌거나 위 · 아래 화살표)`} title="끌어서 순위 바꾸기"
              onClick={(e) => { e.preventDefault(); e.stopPropagation(); }}
              onPointerDown={(e) => down(e, i)} onPointerMove={move} onPointerUp={() => up(false)} onPointerCancel={() => up(true)}
              onKeyDown={(e) => key(e, i)}>
              <Icon name="grip" width={20} weight="bold" />
            </button>
          ) : null} />
        </div>
      ))}
    </div>
  );
}

/* 왼쪽 고정 패널 — 위: 분류 맵(전체 → 대분류 → 소분류로 타일을 눌러 이동, '상위'로 되돌아감) / 아래: 현재 범위의 6대 지표 평균 */
const SIDE_REST = 623; // 창 높이에서 분류 맵 차트를 뺀 나머지(px) — 패널 위쪽 영역 + 맵 타일 머리 + 지표 타일 + 여백

/* 분류 맵은 대시보드 딜 맵과 같은 모양(208번) — 무채색 타일, 중요도 상위 딜이 든 타일은 주황 테두리 + 딜 이름 칩, 오른쪽 아래에 담당자 등급 구성 막대.
   막대는 지금 필터에 걸린 딜을 화면이 받은 담당자 등급으로 센다. 아직 공개되지 않은 등급은 값을 받지 못하므로 미평가 쪽에 들어간다(툴팁에 비공개 건수를 따로 적는다) */
function SidePanel({ meta, all, cat, sub, onPick, topIds, prio }) {
  const tile = (key, label, list, onSel, action) => {
    const mix = Object.fromEntries(MIX_KEYS.map((k) => [k, 0]));
    for (const d of list) mix[d.owner_grade in mix ? d.owner_grade : "none"] += 1;
    const hidden = list.filter((d) => d.self_hidden).length;
    const hot = list.filter((d) => topIds.has(d.id)).sort((a, b) => prio(a) - prio(b));
    const mixText = MIX_KEYS.filter((k) => mix[k]).map((k) => `${k === "none" ? "미평가" : k} ${mix[k]}`).join(" · ") || "-";
    // 면적은 딜 수의 제곱근 비율 — 딜이 많은 분류가 자리를 독차지하지 않아 작은 분류도 이름 전체가 들어간다
    return {
      key, label, value: list.length, weight: Math.sqrt(list.length), onSel, mix, tops: hot.map((d) => d.name),
      tooltip: <TT title={label} rows={[["딜 수", `${list.length}건`], ["등급 구성", mixText], ...(hidden ? [["그중 비공개", `${hidden}건`]] : []),
        ...(hot.length ? [[`중요도 ${TOP_PRIORITY}위 이내`, hot.map((d) => d.name).join(", ")]] : []), ["클릭", action]]} />,
    };
  };

  // 분류 맵 높이 — 두 타일이 화면 높이에 딱 들어가도록 창 높이에서 나머지(상단 바·지표 타일·여백)를 뺀다. FHD에서 약 400px
  const [vh, setVh] = useState(() => window.innerHeight);
  useEffect(() => {
    const on = () => setVh(window.innerHeight);
    window.addEventListener("resize", on);
    return () => window.removeEventListener("resize", on);
  }, []);
  const mapH = Math.max(180, Math.min(440, vh - SIDE_REST)); // 범례가 두 줄이 되어(208번) 그만큼 뺀다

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
          <div className="legend"><span className="tm-hot-key"><i />중요도 {TOP_PRIORITY}위 이내</span><MixLegend /></div>
          {items.some((i) => i.value > 0)
            ? <Treemap plain height={mapH} items={items} active={sub?.id ?? null} onSelect={(t) => t.onSel()} />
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
