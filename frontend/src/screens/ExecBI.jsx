/* Executive BI — 최고경영진이 태블릿으로 넘겨 보는 화면. 화면 한 판이 고정된다(페이지 스크롤 없음 · FHD 기준).
   뷰 3개를 좌우로 넘긴다(터치 스와이프 · ← → 키 · 위쪽 탭):
     1 진척 현황 — 필터 · 단계별 건수 · 전략적 접근(리본). 리본이 길면 그 카드 안에서만 위아래로 움직인다
     2 우선순위 · 분류 — 우선순위 매트릭스 · 분류 드릴다운이 화면을 반씩 채운다
     3 이슈 · 일정 — 다가오는 일정(전체 일정 + 이슈의 목표일) · 주제별 건수 · 선정 이후 딜마다 한 타일, 그 안에 그 딜의 경영진 이슈
       (이슈는 그 딜의 담당자가 이슈 보고 화면 screens/Issues.jsx 나 딜 상세에서 쓴다)
   이슈를 누르면 오른쪽에서 전체 내용이 열리고, 경영진으로 지정된 사람은 판단(진행 · 재검토 + 코멘트)을 남기고 담당자는 답글을 단다(이슈마다 thread) — backend routes/exec.js.
   딜을 누르면 딜 요약 패널이 열린다(진척 · 검토 필요 사항 · 리스크 · 이 딜의 경영진 이슈).
   프레임 고정: 바깥은 touch-action none(브라우저가 끌거나 확대하지 않음), 안쪽 스크롤 영역(.xbi-scroll · 리본)만 pan-y.
   그래서 세로로 밀면 그 영역이 움직이고, 가로로 밀면 이 화면이 받아 뷰를 넘긴다. */
import { useLayoutEffect, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useLocation, Link, useNavigate } from "react-router-dom";
import { useApp } from "../context.jsx";
import { api } from "../api.js";
import { ATTRACT_IDS, EASE_IDS, SCHEDULE_KINDS, avg, needPath, catName, consensus, ddayOf, fmtDate, fmtDday, fmtMD, groupScore, routeText, scoreOf, stageOf } from "../lib.js";
import { DealDiffs } from "../components/Diffs.jsx";
import { InternalOpinions, PartnerOpinions } from "../components/Opinions.jsx";
import { ISSUE_STAGES, IssueState, IssueThread, dueText, issueCatName, issueState, needsExec } from "../components/Issues.jsx";
import NeedsFlow from "../components/NeedsFlow.jsx";
import { Radar } from "../components/charts.jsx";
import { UserPicker } from "../components/Shell.jsx";
import { load, peek } from "../dealCache.js";
import Select from "../components/Select.jsx";
import { Empty, Grade, Icon, Loading } from "../components/ui.jsx";
import { Drilldown, PriorityMatrix, stageVar } from "./BI.jsx";

const VIEWS = ["진척 현황", "우선순위 · 분류", "이슈 · 일정"];
const FILTER_KEYS = ["cat", "stage", "owner", "region"];
const fx = (v, n = 1) => (v == null ? "-" : v.toFixed(n));
const typing = (t) => t instanceof HTMLElement && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName) || !!t.closest('[role="listbox"], [role="menu"]'));

export default function ExecBI() {
  const { meta, deals, schedule, me, run } = useApp();
  const nav = useNavigate();
  const [v, setV] = useState(0);
  const [f, setF] = useState({ cat: "", stage: "", owner: "", region: "" });
  const set = (patch) => setF((x) => ({ ...x, ...patch }));
  const [dealId, setDealId] = useState(null);
  const [issueId, setIssueId] = useState(null);
  const [backDeal, setBackDeal] = useState(null); // 딜 시트에서 이슈로 넘어왔을 때 돌아갈 딜
  const [dir, setDir] = useState(0);              // 딜 시트에서 옆 딜로 넘긴 방향(1 다음 · -1 이전 · 0 새로 엶) — 내용이 그쪽에서 밀려 들어온다
  const openDeal = (id) => { setDir(0); setIssueId(null); setBackDeal(null); setDealId(id); };
  /* 딜 시트가 떠 있을 때 같은 단계의 옆 딜로 넘기기(← → 키 · 시트 여백 좌우 쓸기 · 머리의 ‹ ›). 끝에서는 움직이지 않는다 */
  const sibs = useRef({ ids: [], i: -1 });
  sibs.current = { ids: [], i: -1 };
  const stepDeal = (d) => {
    const { ids, i } = sibs.current, id = ids[i + d];
    if (i < 0 || id == null) return false;
    setDir(d); setDealId(id);
    return true;
  };
  const stepRef = useRef(stepDeal);
  stepRef.current = stepDeal;
  const openIssue = (id, fromDeal = null) => { setDealId(null); setBackDeal(fromDeal); setIssueId(id); };
  const closePanel = () => { setDealId(null); setIssueId(null); setBackDeal(null); };
  const sheetClose = useRef(null);   // 떠 있는 시트를 미끄러뜨려 닫는 함수(Esc 에서 쓴다)
  const wasOpen = useRef(false);     // 직전에 시트가 떠 있었는지 — 내용만 바뀔 때는 다시 올라오지 않게
  useEffect(() => { wasOpen.current = dealId != null || issueId != null; });
  /* 뒤로 가기 — 마우스의 뒤로 단추(브라우저 뒤로) · 키보드 Backspace.
     딜 시트에서 넘어온 보고 안건 화면이면 그 딜 시트로 돌아가고, 그 밖의 시트는 닫는다.
     브라우저 뒤로가 화면을 떠나지 않게, 시트가 열린 깊이(0 닫힘 · 1 시트 · 2 딜에서 넘어온 안건)만큼 방문 기록을 쌓아 둔다 */
  const loc = useLocation();
  const sheetState = useRef({});
  sheetState.current = { open: dealId != null || issueId != null, back: issueId != null ? backDeal : null };
  const goBack = () => {
    const { open, back } = sheetState.current;
    if (!open) return;
    if (back != null) openDeal(back);
    else if (sheetClose.current) sheetClose.current(); else closePanel();
  };
  const depth = issueId != null && backDeal != null ? 2 : dealId != null || issueId != null ? 1 : 0;
  const pushed = useRef(0), skipPop = useRef(0);
  useEffect(() => {
    if (depth > pushed.current) { for (let k = pushed.current + 1; k <= depth; k++) nav(loc.pathname + loc.search, { state: { xsheet: k } }); }
    else if (depth < pushed.current) { skipPop.current += 1; nav(depth - pushed.current); } // 화면에서 닫았으면 쌓아 둔 기록도 걷는다
    pushed.current = depth;
  }, [depth]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    const h = () => {
      if (skipPop.current > 0) { skipPop.current -= 1; return; }
      if (pushed.current === 0) return;
      pushed.current -= 1; // 브라우저가 이미 한 칸 돌아갔다
      goBack();
    };
    window.addEventListener("popstate", h);
    return () => window.removeEventListener("popstate", h);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // 경영진 이슈 — 전체를 한 번에 받는다(피드백 포함). 피드백을 남기거나 지운 뒤 다시 받는다
  const [issues, setIssues] = useState([]);
  const reloadIssues = useCallback(() => api.issues().then(setIssues).catch(() => {}), []);
  useEffect(() => { reloadIssues(); }, [reloadIssues]);

  // 화면을 덮는 동안 바탕 페이지가 움직이지 않게 잠근다
  useEffect(() => {
    document.documentElement.classList.add("xbi-on");
    return () => { document.documentElement.classList.remove("xbi-on"); if (document.fullscreenElement) document.exitFullscreen?.().catch(() => {}); };
  }, []);
  const [full, setFull] = useState(false);
  useEffect(() => {
    const h = () => setFull(!!document.fullscreenElement);
    document.addEventListener("fullscreenchange", h);
    return () => document.removeEventListener("fullscreenchange", h);
  }, []);
  const toggleFull = () => (document.fullscreenElement ? document.exitFullscreen?.() : document.documentElement.requestFullscreen?.())?.catch?.(() => {});

  const view = useMemo(() => {
    if (!meta?.stages || !deals) return null;
    const all = deals.map((d) => ({
      ...d, _stage: stageOf(d), _score: scoreOf(d, meta), _attract: groupScore(d, ATTRACT_IDS), _ease: groupScore(d, EASE_IDS), _owner: d.owner_name || "미지정",
    }));
    const list = all.filter((d) => (!f.cat || d.category === f.cat) && (!f.stage || d._stage === f.stage) && (!f.owner || d._owner === f.owner) && (!f.region || d.region === f.region));
    return {
      all, list,
      stageCount: Object.fromEntries(meta.stages.map((s) => [s.id, all.filter((d) => d._stage === s.id).length])),
      owners: [...new Set(all.map((d) => d._owner))],
      regions: meta.regions.filter((r) => all.some((d) => d.region === r)),
      cats: meta.categories.filter((c) => all.some((d) => d.category === c.id)),
    };
  }, [meta, deals, f]);

  const pager = usePager(VIEWS.length, v, setV, dealId != null || issueId != null);
  // 키 — ← → 로 뷰 넘기기(딜 시트가 떠 있으면 같은 단계의 옆 딜로), Esc 로 시트 닫기, Backspace 로 뒤로(안건 → 딜 시트, 그 밖에는 닫기)
  const keyState = useRef({});
  const goBackRef = useRef(goBack);
  goBackRef.current = goBack;
  keyState.current = { v, open: dealId != null || issueId != null };
  useEffect(() => {
    const h = (e) => {
      if (e.altKey || e.ctrlKey || e.metaKey || e.shiftKey || e.isComposing) return;
      const { v: cur, open } = keyState.current;
      if (e.key === "Escape" && open && !document.querySelector(".modal-back")) { if (sheetClose.current) sheetClose.current(); else closePanel(); return; }
      if (e.key === "Backspace" && open && !typing(e.target) && !document.querySelector(".modal-back")) { e.preventDefault(); goBackRef.current(); return; }
      if (typing(e.target)) return;
      if (open) { // 딜 시트: ← → 로 같은 단계의 옆 딜
        if ((e.key === "ArrowRight" || e.key === "ArrowLeft") && !document.querySelector(".modal-back") && stepRef.current(e.key === "ArrowRight" ? 1 : -1)) e.preventDefault();
        return;
      }
      if (e.key === "ArrowRight" && cur < VIEWS.length - 1) { e.preventDefault(); setV(cur + 1); }
      if (e.key === "ArrowLeft" && cur > 0) { e.preventDefault(); setV(cur - 1); }
    };
    window.addEventListener("keydown", h);
    return () => window.removeEventListener("keydown", h);
  }, []);

  let body;
  if (!meta || !deals) body = <Loading />;
  else if (!view) body = <div className="card"><Empty title="단계 정보를 불러오지 못했습니다">API 서버를 최신 버전으로 다시 시작해 주세요</Empty></div>;
  else {
    const { all, list } = view;
    const stages = meta.stages;
    const active = FILTER_KEYS.filter((k) => f[k]);
    const deal = dealId != null ? all.find((d) => d.id === dealId) : null;
    const issue = issueId != null ? issues.find((i) => i.id === issueId) : null;
    // 같은 단계의 딜 — 필터가 걸려 있고 이 딜이 그 안에 있으면 필터된 목록 안에서만 넘긴다
    const pool = deal ? (list.some((d) => d.id === deal.id) ? list : all).filter((d) => d._stage === deal._stage) : [];
    const at = deal ? pool.findIndex((d) => d.id === deal.id) : -1;
    sibs.current = { ids: pool.map((d) => d.id), i: at };
    const next = Object.keys(SCHEDULE_KINDS).map((kind) => (schedule || []).find((e) => e.kind === kind && ddayOf(e.date) >= 0)).filter(Boolean).sort((a, b) => a.date.localeCompare(b.date));
    body = (
      <>
        <header className="xbi-head">
          {/* 넓은 화면에서는 왼쪽의 접힌 메뉴로 나간다. 메뉴가 서랍으로 바뀌는 좁은 화면에서만 이 단추를 보인다(styles.css) */}
          <button type="button" className="btn ghost xbi-exit" onClick={() => nav("/")} title="대시보드로 돌아가기"><Icon name="back" width={16} />나가기</button>
          <div className="xbi-title"><b>Executive BI</b><span>사업 포트폴리오 {all.length}건</span></div>
          <div className="xbi-tabs" role="tablist" aria-label="화면">
            {VIEWS.map((name, i) => (
              <button key={name} type="button" role="tab" aria-selected={v === i} className={v === i ? "on" : ""} onClick={() => setV(i)}><i>{i + 1}</i>{name}</button>
            ))}
          </div>
          <div className="xbi-head-right">
            {active.length > 0 && <button type="button" className="xbi-chip warn" onClick={() => setF({ cat: "", stage: "", owner: "", region: "" })} title="필터 초기화">필터 {list.length} / {all.length}건 ✕</button>}
            {next.map((e) => { const n = ddayOf(e.date); return <span key={e.kind} className={`xbi-chip ${n <= 1 ? "hot" : ""}`}>{SCHEDULE_KINDS[e.kind]} <b>{fmtDday(n)}</b></span>; })}
            {me?.is_exec && <span className="xbi-chip exec">경영진</span>}
            <UserPicker />
            {document.documentElement.requestFullscreen && (
              <button type="button" className="btn ghost sm" onClick={toggleFull} title={full ? "전체 화면 끝내기" : "전체 화면"} aria-label={full ? "전체 화면 끝내기" : "전체 화면"}><Icon name={full ? "shrink" : "expand"} /></button>
            )}
          </div>
        </header>

        <div className="xbi-stage" ref={pager.stage} {...pager.handlers}>
          <div className="xbi-track" ref={pager.track}>
            <Pane on={v === 0} label={VIEWS[0]} className="xbi-v1">
              <div className="filters xbi-filters">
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
                {active.length > 0 && <button type="button" className="btn ghost sm" onClick={() => setF({ cat: "", stage: "", owner: "", region: "" })}>필터 초기화</button>}
                <span className="bi-count">{active.length ? <><b>{list.length}</b> / {all.length}건</> : <>전체 <b>{all.length}</b>건</>}</span>
              </div>
              <div className="card bi-top">
                <div className="bi-hero">
                  <div className="label">전체 사업</div>
                  <div className="value">{all.length}<small>건</small></div>
                  <div className="meta">추진 중(선정·구조화) <b>{view.stageCount.selected + view.stageCount.structuring}</b>건 · 출시 <b>{view.stageCount.launched}</b>건</div>
                  <div className="meta">종합 점수 평균 <b>{fx(avg(all.map((d) => d._score).filter((x) => x != null)), 2)}</b> / 5</div>
                </div>
                <div className="bi-stages" role="group" aria-label="단계별 건수">
                  {stages.map((s, i) => {
                    const n = view.stageCount[s.id];
                    return (
                      <button key={s.id} type="button" className={`bi-stage ${f.stage === s.id ? "on" : ""} ${s.off ? "off" : ""}`} aria-pressed={f.stage === s.id}
                        title={s.desc} onClick={() => set({ stage: f.stage === s.id ? "" : s.id })}>
                        <span className="nm"><i style={{ background: stageVar(stages, s.id) }} />{s.off ? "" : `${i + 1}. `}{s.name}</span>
                        <span className={`v ${n ? "" : "zero"}`}>{n}</span>
                        <span className="bar"><i style={{ width: `${all.length ? (n / all.length) * 100 : 0}%`, background: stageVar(stages, s.id) }} /></span>
                        <span className="ds">{s.desc}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
              <NeedsFlow className="xbi-flow" collapsible guides focusKey={f.stage} list={list} stages={stages} needs={meta.needs} selected={dealId} onDeal={openDeal} />
            </Pane>

            <Pane on={v === 1} label={VIEWS[1]} className="xbi-v2">
              <PriorityMatrix fill list={list} stages={stages} onDeal={openDeal} />
              <Drilldown fill list={list} meta={meta} onDeal={openDeal} />
            </Pane>

            <Pane on={v === 2} label={VIEWS[2]} className="xbi-v3">
              <IssueView issues={issues} all={all} meta={meta} schedule={schedule} onIssue={openIssue} onDeal={openDeal} />
            </Pane>
          </div>
        </div>

        <div className="xbi-dots" aria-hidden="true">{VIEWS.map((n, i) => <i key={n} className={v === i ? "on" : ""} />)}</div>
        {deal && <ExecPanel deal={deal} meta={meta} issues={issues.filter((i) => i.deal_id === deal.id)} onIssue={(id) => openIssue(id, deal.id)} pos={{ i: at, n: pool.length }} dir={dir} onStep={stepDeal} onClose={closePanel} closeRef={sheetClose} instant={wasOpen.current} />}
        {issue && <IssuePanel issue={issue} meta={meta} onDeal={all.some((d) => d.id === issue.deal_id) ? openDeal : null} onBack={backDeal != null && all.some((d) => d.id === backDeal) ? () => openDeal(backDeal) : null} onChange={reloadIssues} onClose={closePanel} closeRef={sheetClose} instant={wasOpen.current} />}
      </>
    );
  }
  return createPortal(<div className="xbi" role="region" aria-label="Executive BI">{body}</div>, document.body);
}

/* 뷰 한 판 — 보이지 않는 판은 초점 · 읽기에서 뺀다 */
function Pane({ on, label, className, children }) {
  return <section className={`xbi-view ${className} ${on ? "on" : ""}`} aria-label={label} aria-hidden={!on || undefined} inert={on ? undefined : ""}>{children}</section>;
}

/* 좌우로 넘기기 — 터치 · 펜으로 가로로 밀면 판이 손가락을 따라오고, 화면 폭의 16% 넘게 또는 빠르게 밀면 다음 판으로 넘어간다.
   세로로 밀기 시작하면 놓아 준다(안쪽 스크롤 영역이 받는다). 마우스는 탭 · 키보드로 넘긴다. */
function usePager(count, v, setV, locked) {
  const stage = useRef(null), track = useRef(null), drag = useRef(null), swallow = useRef(false);
  const st = useRef({});
  st.current = { v, locked };
  const place = (i, dx = 0) => { if (track.current) track.current.style.transform = `translate3d(calc(${-i * 100}% + ${dx}px), 0, 0)`; };
  useEffect(() => { place(v); }, [v]);
  const end = (commit) => {
    const d = drag.current;
    drag.current = null;
    if (!d?.on) return;
    track.current?.classList.remove("dragging");
    const cur = st.current.v;
    let to = cur;
    if (commit) {
      const fast = Math.abs(d.dx) / Math.max(1, d.t1 - d.t0) > 0.55 && Math.abs(d.dx) > 36;
      if (Math.abs(d.dx) > d.w * 0.16 || fast) to = Math.min(count - 1, Math.max(0, cur + (d.dx < 0 ? 1 : -1)));
    }
    swallow.current = true; // 밀고 난 끝의 눌림이 딜을 열지 않게
    setTimeout(() => { swallow.current = false; }, 0);
    place(to);
    if (to !== cur) setV(to);
  };
  const handlers = {
    onPointerDown: (e) => {
      if (!e.isPrimary) { end(false); return; } // 두 손가락(확대 시도 등)은 넘기기로 보지 않는다
      if (e.pointerType === "mouse" || st.current.locked || typing(e.target) || e.target.closest?.(".sel")) return;
      drag.current = { id: e.pointerId, x: e.clientX, y: e.clientY, t0: e.timeStamp, t1: e.timeStamp, dx: 0, on: false, w: stage.current.clientWidth };
    },
    onPointerMove: (e) => {
      const d = drag.current;
      if (!d || d.id !== e.pointerId) return;
      const dx = e.clientX - d.x, dy = e.clientY - d.y;
      if (!d.on) {
        if (Math.abs(dy) > 14 && Math.abs(dy) > Math.abs(dx)) { drag.current = null; return; }
        if (Math.abs(dx) < 12 || Math.abs(dx) < Math.abs(dy) * 1.3) return;
        d.on = true;
        track.current.classList.add("dragging");
        try { stage.current.setPointerCapture(e.pointerId); } catch { /* 이미 끝난 포인터 */ }
      }
      const cur = st.current.v;
      const edge = (cur === 0 && dx > 0) || (cur === count - 1 && dx < 0); // 맨 끝에서는 조금만 따라온다
      d.dx = edge ? dx * 0.22 : dx;
      d.t1 = e.timeStamp;
      place(cur, d.dx);
    },
    onPointerUp: () => end(true),
    onPointerCancel: () => end(false),
    onClickCapture: (e) => { if (swallow.current) { e.stopPropagation(); e.preventDefault(); } },
  };
  return { stage, track, handlers };
}

/* ---------- 뷰 3: 이슈 · 일정 — 선정 이후 딜마다 한 타일, 그 안에 그 딜에서 올라온 경영진 이슈 ---------- */
const STAGE_RANK = { launched: 3, structuring: 2, selected: 1 };

function IssueView({ issues, all, meta, schedule, onIssue, onDeal }) {
  const cats = meta.issue_categories || [];
  const stages = meta.stages;
  const [cat, setCat] = useState("");
  const [scope, setScope] = useState("open"); // open 진행 중 · wait 판단 필요(판단 대기 · 답변 도착) · done 완료
  const tied = issues.filter((i) => all.some((d) => d.id === i.deal_id)); // 딜에 달린 이슈만(딜이 지워진 것은 뺀다)
  const open = tied.filter((i) => i.status !== "done");
  const inScope = (i) => (scope === "done" ? i.status === "done" : scope === "wait" ? needsExec(i) : i.status !== "done");
  const scoped = tied.filter(inScope);
  const narrowed = !!cat || scope !== "open"; // 좁혀 보는 중이면 해당 이슈가 없는 딜은 숨긴다
  // 딜 타일 — 선정 이후 딜 + 이슈가 걸린 딜. 경영진이 볼 차례인 이슈(판단 대기 · 답변 도착)가 많은 딜 먼저
  const tiles = all.filter((d) => ISSUE_STAGES.includes(d._stage) || scoped.some((i) => i.deal_id === d.id))
    .map((d) => {
      const mine = scoped.filter((i) => i.deal_id === d.id);
      const rows = mine.filter((i) => !cat || i.category === cat).sort((a, b) => (a.due_on || "9999").localeCompare(b.due_on || "9999"));
      return { d, rows, wait: mine.filter(needsExec).length };
    })
    .filter((t) => t.rows.length || !narrowed)
    .sort((a, b) => b.wait - a.wait || b.rows.length - a.rows.length || (STAGE_RANK[b.d._stage] || 0) - (STAGE_RANK[a.d._stage] || 0));
  const count = (st) => open.filter((i) => issueState(i) === st).length;
  const SCOPES = [["open", "진행 중"], ["wait", "판단 필요"], ["done", "완료"]];
  return (
    <>
      <div className="xbi-side">
        <section className="card xbi-card grow">
          <div className="card-head"><h3>주제별</h3><span className="hint">{SCOPES.find(([id]) => id === scope)[1]} {scoped.length}건</span></div>
          <div className="card-body xbi-scroll xbi-cats">
            <button type="button" className={!cat ? "on" : ""} aria-pressed={!cat} onClick={() => setCat("")}><b>전체</b><span>{scoped.length}</span></button>
            {cats.map((c) => {
              const n = scoped.filter((i) => i.category === c.id).length;
              return <button type="button" key={c.id} className={`${cat === c.id ? "on" : ""} ${n ? "" : "zero"}`} aria-pressed={cat === c.id} onClick={() => setCat(cat === c.id ? "" : c.id)}><b>{c.name}</b><span>{n}</span></button>;
            })}
          </div>
        </section>
        <section className="card xbi-card">
          <div className="card-head"><h3>경영진 판단</h3></div>
          <div className="card-body xbi-fbsum"><div className="wait"><b>{open.filter(needsExec).length}</b><span>판단 필요</span></div><div><b>{count("go")}</b><span>진행</span></div><div><b>{count("hold")}</b><span>재검토</span></div></div>
        </section>
      </div>

      <section className="card xbi-card grow">
        <div className="card-head">
          <h3>딜별 이슈{cat ? ` · ${issueCatName(meta, cat)}` : ""}</h3>
          <span className="hint">선정된 딜마다 담당자가 올린 이슈입니다. 이슈를 누르면 전체 내용과 판단 기록, 딜 이름을 누르면 딜 요약이 열립니다</span>
          <div className="right row">
            <div className="seg" role="tablist" aria-label="범위">
              {SCOPES.map(([id, name]) => <button key={id} type="button" role="tab" aria-selected={scope === id} className={scope === id ? "on" : ""} onClick={() => setScope(id)}>{name}</button>)}
            </div>
          </div>
        </div>
        <div className="card-body xbi-scroll xbi-issues">
          {tiles.length === 0 ? <Empty title={narrowed ? "해당하는 이슈가 없습니다" : "선정된 딜이 없습니다"}>{narrowed ? "주제나 범위를 바꿔 보세요" : "딜이 선정 단계에 오르면 여기에 나옵니다"}</Empty> : tiles.map(({ d, rows, wait }) => (
            <article key={d.id} className={`xd ${rows.length ? "" : "none"}`}>
              <header role="button" tabIndex={0} onClick={() => onDeal(d.id)} onKeyDown={(e) => { if (e.key === "Enter") onDeal(d.id); }}>
                <span className="bi-pill"><i style={{ background: stageVar(stages, d._stage) }} />{stages.find((s) => s.id === d._stage)?.name}</span>
                <h4>{d.name}</h4>
                <span className="who">{d._owner}</span>
                <span className={`xd-sum ${wait ? "wait" : ""}`}>{rows.length === 0 ? "이슈 없음" : wait ? `판단 필요 ${wait}` : `이슈 ${rows.length}`}</span>
              </header>
              {rows.map((i) => {
                const cm = i.feedback.length;
                const n = i.due_on ? ddayOf(i.due_on) : null;
                return (
                  <div key={i.id} className={`xd-row ${i.status === "done" ? "done" : ""}`} role="button" tabIndex={0} onClick={() => onIssue(i.id)} onKeyDown={(e) => { if (e.key === "Enter" && e.target === e.currentTarget) onIssue(i.id); }}>
                    <span className="xd-cat">{issueCatName(meta, i.category)}</span>
                    <span className="xd-main"><b>{i.title}</b>{i.ask && <span className="ask">요청 · {i.ask}</span>}</span>
                    <span className="xd-end">
                      {n != null && i.status !== "done" && <span className={`xd-due ${n <= 1 ? "hot" : ""}`} title={`목표일 ${dueText(i.due_on)}`}>{fmtDday(n)}</span>}
                      {cm > 0 && <span className="cm"><Icon name="msg" width={15} />{cm}</span>}
                      <IssueState issue={i} />
                    </span>
                  </div>
                );
              })}
            </article>
          ))}
        </div>
      </section>
    </>
  );
}

/* ---------- 아래에서 올라오는 시트 — 딜 요약 · 이슈 내용을 가로로 펼쳐 보인다 ----------
   높이: 진척 현황 뷰의 '전체 사업 · 단계별 건수' 타일 바로 아래까지 올라온다(그 타일은 가리지 않는다).
   닫기: 머리 부분을 아래로 쓸어내리기 · 시트 바깥을 누르기 · ✕ · Esc. 올라올 때와 내려갈 때 모두 미끄러진다.
   instant: 이미 시트가 떠 있는 상태에서 내용만 바뀔 때(딜 ↔ 이슈)는 다시 올라오지 않는다 */
function Sheet({ label, head, children, onClose, closeRef, instant, className = "" }) {
  const el = useRef(null), back = useRef(null), drag = useRef(null), gone = useRef(false);
  const [top, setTop] = useState(null);
  // 올라오는 애니메이션을 쓸지는 처음 뜰 때 한 번만 정한다 — 떠 있는 동안 instant 가 바뀌어 애니메이션이 중간에 끊기지 않게
  const [still] = useState(!!instant);
  useLayoutEffect(() => {
    const measure = () => {
      const root = el.current?.closest(".xbi"), tile = root?.querySelector(".xbi-v1 .bi-top");
      if (!root || !tile) return;
      const y = tile.getBoundingClientRect().bottom - root.getBoundingClientRect().top + 10;
      setTop(Math.max(120, Math.min(y, root.clientHeight - 320))); // 화면이 낮아도 시트가 320px 은 되게
    };
    measure();
    window.addEventListener("resize", measure);
    return () => window.removeEventListener("resize", measure);
  }, []);
  const slideOut = () => {
    if (gone.current) return;
    gone.current = true;
    const node = el.current;
    if (node) { node.style.animation = "none"; node.style.transition = "transform 0.34s cubic-bezier(0.4, 0, 0.8, 0.4)"; node.style.transform = "translate3d(0, 100%, 0)"; }
    back.current?.classList.add("out");
    setTimeout(onClose, window.matchMedia("(prefers-reduced-motion: reduce)").matches ? 0 : 330);
  };
  useEffect(() => { if (closeRef) closeRef.current = slideOut; return () => { if (closeRef) closeRef.current = null; }; });
  // 머리 부분을 아래로 쓸어내리면 손가락을 따라 내려가고, 110px 넘게 또는 빠르게 내리면 닫힌다
  const move = (dy) => { el.current.style.transform = `translate3d(0, ${dy}px, 0)`; if (back.current) back.current.style.opacity = String(Math.max(0.25, 1 - dy / 500)); };
  const finish = (commit) => {
    const d = drag.current; drag.current = null;
    if (!d?.on) return;
    const node = el.current;
    const fast = d.dy / Math.max(1, d.t1 - d.t0) > 0.6 && d.dy > 40;
    if (commit && (d.dy > 110 || fast)) { if (back.current) back.current.style.opacity = ""; slideOut(); return; }
    node.style.transition = "transform 0.36s cubic-bezier(0.32, 0.72, 0, 1)"; node.style.transform = "";
    if (back.current) back.current.style.opacity = "";
  };
  const grab = {
    onPointerDown: (e) => { if (!e.isPrimary || gone.current || e.target.closest("button, a, input, textarea")) return; drag.current = { id: e.pointerId, y: e.clientY, dy: 0, t0: e.timeStamp, t1: e.timeStamp, on: false }; },
    onPointerMove: (e) => {
      const d = drag.current;
      if (!d || d.id !== e.pointerId) return;
      const dy = e.clientY - d.y;
      if (!d.on) { if (dy < 8) return; d.on = true; el.current.style.animation = "none"; el.current.style.transition = "none"; try { e.currentTarget.setPointerCapture(e.pointerId); } catch { /* 이미 끝난 포인터 */ } }
      d.dy = Math.max(0, dy); d.t1 = e.timeStamp;
      move(d.dy);
    },
    onPointerUp: () => finish(true),
    onPointerCancel: () => finish(false),
  };
  return (
    <>
      <div className={`xbi-back ${still ? "instant" : ""}`} ref={back} onClick={slideOut} />
      <aside ref={el} className={`xbi-sheet ${still ? "instant" : ""} ${className}`} role="dialog" aria-label={label} style={top == null ? undefined : { top }}>
        <div className="xsh-head" {...grab}>
          <i className="xsh-grab" aria-hidden="true" />
          {head}
          <button type="button" className="btn ghost xbi-close" onClick={slideOut} aria-label="닫기"><Icon name="close" width={20} /></button>
        </div>
        {children}
      </aside>
    </>
  );
}

/* ---------- 이슈 시트 — 왼쪽: 세부 내용 · 요청 / 오른쪽: thread(경영진 판단 · 담당자 답글). 경영진의 판단 입력은 여기에만 있다 ---------- */
function IssuePanel({ issue, meta, onDeal, onBack, onChange, ...sheet }) {
  const head = (
    <>
      {onBack && <button type="button" className="btn ghost xsh-backbtn" onClick={onBack} aria-label="딜 요약으로 돌아가기" title="딜 요약으로 돌아가기"><Icon name="back" width={20} /></button>}
      <div className="xsh-title">
        <div className="xi-cat">{issue.deal_name ? `${issue.deal_name} · ` : ""}{issueCatName(meta, issue.category)}</div>
        <h2>{issue.title}</h2>
      </div>
      <div className="xsh-meta">
        <IssueState issue={issue} />
        <span className="muted">{issue.user_name} · {fmtDate(issue.created_at)}</span>
      </div>
      <div className="xsh-facts">
        {issue.due_on && <div><span>목표일</span><b>{dueText(issue.due_on)}</b></div>}
        {issue.deal_id && <div><span>관련 딜</span>{onDeal ? <button type="button" className="xi-link" onClick={() => onDeal(issue.deal_id)}>{issue.deal_name} →</button> : <b>{issue.deal_name}</b>}</div>}
      </div>
    </>
  );
  return (
    <Sheet label={`${issue.title} 이슈`} head={head} className="issue" {...sheet}>
      <div className="xsh-body two">
        <div className="xsh-col xbi-scroll">
          <section className="xbi-sec"><h5>세부 내용</h5><p className="xbi-text">{issue.body}</p></section>
          {issue.ask && <section className="xbi-sec issue"><h5>경영진께 요청드리는 것</h5><p className="xbi-text">{issue.ask}</p></section>}
        </div>
        <div className="xsh-col thread">
          <h5 className="xsh-h">Thread <span className="muted">{issue.feedback.length}건</span></h5>
          <IssueThread issue={issue} onChange={onChange} verdict />
        </div>
      </div>
    </Sheet>
  );
}

/* ---------- 딜 요약 시트 ----------
   머리: 이름 | 단계별 진행(단계마다 최근 기록 2건까지) | 딜 상세 열기
   세 칸: 6대 지표 맵 · 딜 주요 사항 | 차별성 · 경영진 보고 안건(타일) | 담당자 노트(내부 · 외부 파트너) */
const ymdDots = (x) => (x || "").replaceAll("-", ".");
function ExecPanel({ deal, meta, issues, onIssue, pos, dir, onStep, ...sheet }) {
  // 시트 여백을 좌우로 쓸면 같은 단계의 옆 딜로 — 단추·링크 위에서 시작한 것과, 마우스로 글자를 긁어 선택한 것은 빼고
  const sw = useRef(null);
  const swipe = {
    onPointerDown: (e) => { sw.current = !e.isPrimary || e.target.closest("button, a, input, textarea, select") ? null : { id: e.pointerId, x: e.clientX, y: e.clientY, mouse: e.pointerType === "mouse" }; },
    onPointerUp: (e) => {
      const s = sw.current; sw.current = null;
      if (!s || s.id !== e.pointerId) return;
      const dx = e.clientX - s.x, dy = e.clientY - s.y;
      if (Math.abs(dx) < 70 || Math.abs(dx) < Math.abs(dy) * 1.5) return;
      if (s.mouse && String(window.getSelection?.() || "").trim()) return;
      onStep(dx < 0 ? 1 : -1);
    },
    onPointerCancel: () => { sw.current = null; },
  };
  const stages = meta.stages;
  const path = stages.filter((s) => !s.off);
  const at = path.findIndex((s) => s.id === deal._stage);
  const [notes, setNotes] = useState(() => peek("notes", deal.id));
  useEffect(() => {
    let live = true;
    setNotes(peek("notes", deal.id));
    load("notes", deal.id, { fresh: true }).then((l) => live && setNotes(l)).catch(() => live && setNotes((x) => x || false));
    return () => { live = false; };
  }, [deal.id]);
  // 내부 심사 의견 — 딜 상세 응답의 투표 목록(가려진 담당자 등급은 서버가 뺀다)
  const [votes, setVotes] = useState(() => peek("deal", deal.id)?.votes ?? null);
  useEffect(() => {
    let live = true;
    setVotes(peek("deal", deal.id)?.votes ?? null);
    load("deal", deal.id, { fresh: true }).then((d) => live && setVotes(d.votes || [])).catch(() => live && setVotes((x) => x || false));
    return () => { live = false; };
  }, [deal.id]);
  const info = [["지역", deal.region], ["비히클", deal.vehicle], ["추진 방식", routeText(meta, deal)], ["기대수익률", deal.target_return], ["투자기간", deal.horizon], ["유동성 · 환매", deal.liquidity_terms], ["최소 투자금액", deal.min_ticket]].filter(([, x]) => x);
  const waiting = issues.filter(needsExec).length;
  const byStage = (id) => (Array.isArray(notes) ? notes.filter((n) => n.stage === id).sort((a, b) => (b.kind === "decision") - (a.kind === "decision") || (b.noted_on || "").localeCompare(a.noted_on || "")) : []);
  const head = (
    <>
      <div className="xsh-title">
        <div className="muted">{catName(meta, deal.category)} · {catName(meta, deal.category, deal.subcategory)}{needPath(meta, deal) ? ` | ${needPath(meta, deal).text}` : ""} · 담당 {deal._owner}</div>
        <h2>{deal.name}</h2>
        {at < 0 && <p className="bi-note">현재 <b>{stages.find((s) => s.id === deal._stage)?.name}</b> 상태입니다.</p>}
        {pos.n > 1 && (
          <div className="xsh-nav" aria-label="같은 단계의 딜 넘기기">
            <button type="button" onClick={() => onStep(-1)} disabled={pos.i <= 0} aria-label="이전 딜" title="이전 딜 (←)">‹</button>
            <span><b>{stages.find((s) => s.id === deal._stage)?.name}</b> {pos.i + 1} / {pos.n}</span>
            <button type="button" onClick={() => onStep(1)} disabled={pos.i >= pos.n - 1} aria-label="다음 딜" title="다음 딜 (→)">›</button>
          </div>
        )}
      </div>
      <ol className="xsh-track" aria-label="단계별 진행">
        {path.map((s, i) => {
          const list = byStage(s.id), state = at < 0 ? "" : i < at ? "done" : i === at ? "now" : "";
          return (
            <li key={s.id} className={state}>
              <div className="st"><i /><b>{s.name}</b>{state === "now" && <span>지금</span>}</div>
              {list.slice(0, 2).map((n) => <p key={n.id} className={n.kind}><time>{ymdDots(n.noted_on).slice(5)}</time>{n.kind === "decision" && <em>의사결정</em>}{n.body}</p>)}
              {list.length > 2 && <p className="more">외 {list.length - 2}건</p>}
              {list.length === 0 && state && <p className="more">{notes == null ? "…" : "기록 없음"}</p>}
            </li>
          );
        })}
      </ol>
      <Link to={`/deals/${deal.id}`} className="btn">딜 상세 열기 →</Link>
    </>
  );
  return (
    <Sheet label={`${deal.name} 요약`} head={head} className="deal" {...sheet}>
      <div key={deal.id} className={`xsh-body three ${dir > 0 ? "to-next" : dir < 0 ? "to-prev" : ""}`} {...swipe}>
        <div className="xsh-col xbi-scroll lead">
          <div className="xsh-radar"><Radar metrics={meta.metrics} series={[{ name: deal.name, values: deal.metrics, color: "var(--s1)" }]} size={300} spread /></div>
          <section className="xbi-sec xsh-key">
            <h5>딜 주요 사항</h5>
            {deal.summary ? <p className="xbi-text">{deal.summary}</p> : <p className="bi-note">등록된 설명이 없습니다</p>}
            {deal.structure && <p className="xbi-text sub"><b>구조 · 수익원</b>{deal.structure}</p>}
            {info.length > 0 && <dl className="xsh-terms">{info.map(([k, x]) => <div key={k}><dt>{k}</dt><dd title={x}>{x}</dd></div>)}</dl>}
          </section>
        </div>
        <div className="xsh-col xbi-scroll">
          <section className="xbi-sec">
            <h5 className="xsh-big">차별성 <span>이 딜이 다른 상품과 다른 점 · 담당자 입력</span></h5>
            <DealDiffs deal={deal} readOnly />
          </section>
          <section className="xbi-sec">
            <h5 className="xsh-big">경영진 보고 안건 <span>{issues.length}건{waiting ? ` · 판단 필요 ${waiting}` : ""}</span></h5>
            {issues.length ? (
              <div className="xsh-tiles">
                {issues.map((i) => {
                  const st = issueState(i), n = i.due_on && i.status !== "done" ? ddayOf(i.due_on) : null;
                  const last = [...i.feedback].reverse().find((x) => x.body);
                  return (
                    <button type="button" key={i.id} className={`xsh-tile ${st}`} onClick={() => onIssue(i.id)}>
                      <span className="top"><span className="xd-cat">{issueCatName(meta, i.category)}</span>{n != null && <span className={`xd-due ${n <= 1 ? "hot" : ""}`} title={`목표일 ${dueText(i.due_on)}`}>{fmtDday(n)}</span>}<IssueState issue={i} state={st} /></span>
                      <b>{i.title}</b>
                      <span className="body">{i.body}</span>
                      {i.ask && <span className="ask">요청 · {i.ask}</span>}
                      {last && <span className="last"><em>{last.kind === "reply" ? "담당" : "경영진"} {last.user_name}</em>{last.body}</span>}
                    </button>
                  );
                })}
              </div>
            ) : <p className="bi-note">올라온 보고 안건이 없습니다</p>}
          </section>
        </div>
        <div className="xsh-col xbi-scroll">
          <h5 className="xsh-h">담당자 노트</h5>
          <section className="xbi-sec xsh-note">
            <h6><i className="in" />내부 <span>심사 의견 {Array.isArray(votes) ? `${votes.length}명` : ""}</span></h6>
            <InternalOpinions votes={votes} ownerId={deal.owner_id} />
          </section>
          <section className="xbi-sec xsh-note">
            <h6><i className="out" />외부 파트너 <span>파트너사 의견</span></h6>
            <PartnerOpinions deal={deal} readOnly />
          </section>
        </div>
      </div>
    </Sheet>
  );
}
