/* Executive BI — 최고경영진이 태블릿으로 넘겨 보는 화면. 화면 한 판이 고정된다(페이지 스크롤 없음 · FHD 기준).
   뷰 3개를 좌우로 넘긴다(터치 스와이프 · ← → 키 · 위쪽 탭):
     1 진척 현황 — 필터 · 단계별 건수 · 전략적 접근(리본). 리본이 길면 그 카드 안에서만 위아래로 움직인다
     2 우선순위 · 분류 — 우선순위 매트릭스 · 분류 드릴다운이 화면을 반씩 채운다
     3 이슈 · 일정 — 다가오는 일정(전체 일정 + 이슈의 기한) · 주제별 건수 · 선정 이후 딜마다 한 타일, 그 안에 그 딜의 경영진 이슈
       (이슈는 그 딜의 담당자가 이슈 보고 화면 screens/Issues.jsx 나 딜 상세에서 쓴다)
   이슈를 누르면 오른쪽에서 전체 내용이 열리고, 경영진으로 지정된 사람은 체크("챙기겠습니다")와 코멘트를 남긴다(다른 담당자는 보기만) — backend routes/exec.js.
   딜을 누르면 딜 요약 패널이 열린다(진척 · 검토 필요 사항 · 리스크 · 이 딜의 경영진 이슈).
   프레임 고정: 바깥은 touch-action none(브라우저가 끌거나 확대하지 않음), 안쪽 스크롤 영역(.xbi-scroll · 리본)만 pan-y.
   그래서 세로로 밀면 그 영역이 움직이고, 가로로 밀면 이 화면이 받아 뷰를 넘긴다. */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Link, useNavigate } from "react-router-dom";
import { useApp } from "../context.jsx";
import { api } from "../api.js";
import { ATTRACT_IDS, EASE_IDS, SCHEDULE_KINDS, avg, catName, consensus, ddayOf, fmtDate, fmtDday, fmtMD, groupScore, scoreOf, stageOf } from "../lib.js";
import { ISSUE_STAGES, IssueFeedback, dueText, issueCatName } from "../components/Issues.jsx";
import NeedsFlow from "../components/NeedsFlow.jsx";
import { StageNoteList } from "../components/StageNotes.jsx";
import { UserPicker } from "../components/Shell.jsx";
import { load, peek } from "../dealCache.js";
import Select from "../components/Select.jsx";
import { Empty, Grade, Icon, Loading } from "../components/ui.jsx";
import { Drilldown, PriorityMatrix, stageVar } from "./BI.jsx";

const VIEWS = ["진척 현황", "우선순위 · 분류", "이슈 · 일정"];
const FILTER_KEYS = ["cat", "stage", "owner", "region"];
const TOPICS = [["issue", "검토 필요 사항", "next_action"], ["risk", "리스크", "risks"]];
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
  const openDeal = (id) => { setIssueId(null); setDealId(id); };
  const openIssue = (id) => { setDealId(null); setIssueId(id); };
  const closePanel = () => { setDealId(null); setIssueId(null); };

  // 경영진 이슈 — 전체를 한 번에 받는다(피드백 포함). 피드백을 남기거나 지운 뒤 다시 받는다
  const [issues, setIssues] = useState([]);
  const reloadIssues = useCallback(() => api.issues().then(setIssues).catch(() => {}), []);
  useEffect(() => { reloadIssues(); }, [reloadIssues]);
  const check = async (issue, on) => { if (await run(() => api.issueCheck(issue.id, on))) await reloadIssues(); };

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
  // 키 — ← → 로 뷰 넘기기, Esc 로 패널 닫기
  const keyState = useRef({});
  keyState.current = { v, open: dealId != null || issueId != null };
  useEffect(() => {
    const h = (e) => {
      if (e.altKey || e.ctrlKey || e.metaKey || e.shiftKey || e.isComposing) return;
      const { v: cur, open } = keyState.current;
      if (e.key === "Escape" && open && !document.querySelector(".modal-back")) { setDealId(null); setIssueId(null); return; }
      if (open || typing(e.target)) return;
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
    const next = Object.keys(SCHEDULE_KINDS).map((kind) => (schedule || []).find((e) => e.kind === kind && ddayOf(e.date) >= 0)).filter(Boolean).sort((a, b) => a.date.localeCompare(b.date));
    body = (
      <>
        <header className="xbi-head">
          <button type="button" className="btn ghost xbi-exit" onClick={() => nav("/bi")} title="대시보드2 로 돌아가기"><Icon name="back" width={16} />나가기</button>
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
              <IssueView issues={issues} all={all} meta={meta} schedule={schedule} me={me} onCheck={check} onIssue={openIssue} onDeal={openDeal} />
            </Pane>
          </div>
        </div>

        <div className="xbi-dots" aria-hidden="true">{VIEWS.map((n, i) => <i key={n} className={v === i ? "on" : ""} />)}</div>
        {deal && <ExecPanel deal={deal} meta={meta} issues={issues.filter((i) => i.deal_id === deal.id)} onIssue={openIssue} onClose={closePanel} />}
        {issue && <IssuePanel issue={issue} meta={meta} onDeal={all.some((d) => d.id === issue.deal_id) ? openDeal : null} onChange={reloadIssues} onClose={closePanel} />}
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

function IssueView({ issues, all, meta, schedule, me, onCheck, onIssue, onDeal }) {
  const cats = meta.issue_categories || [];
  const stages = meta.stages;
  const [cat, setCat] = useState("");
  const [scope, setScope] = useState("open"); // open 진행 중 · wait 피드백 대기 · done 완료
  const tied = issues.filter((i) => all.some((d) => d.id === i.deal_id)); // 딜에 달린 이슈만(딜이 지워진 것은 뺀다)
  const open = tied.filter((i) => i.status !== "done");
  const inScope = (i) => (scope === "done" ? i.status === "done" : scope === "wait" ? i.status !== "done" && i.feedback.length === 0 : i.status !== "done");
  const scoped = tied.filter(inScope);
  const narrowed = !!cat || scope !== "open"; // 좁혀 보는 중이면 해당 이슈가 없는 딜은 숨긴다
  // 딜 타일 — 선정 이후 딜 + 이슈가 걸린 딜. 피드백을 기다리는 이슈가 많은 딜 먼저
  const tiles = all.filter((d) => ISSUE_STAGES.includes(d._stage) || scoped.some((i) => i.deal_id === d.id))
    .map((d) => {
      const mine = scoped.filter((i) => i.deal_id === d.id);
      const rows = mine.filter((i) => !cat || i.category === cat).sort((a, b) => (a.due_on || "9999").localeCompare(b.due_on || "9999"));
      return { d, rows, wait: mine.filter((i) => i.status !== "done" && i.feedback.length === 0).length };
    })
    .filter((t) => t.rows.length || !narrowed)
    .sort((a, b) => b.wait - a.wait || b.rows.length - a.rows.length || (STAGE_RANK[b.d._stage] || 0) - (STAGE_RANK[a.d._stage] || 0));
  // 다가오는 일정 — 전체 일정(딜소싱 마감 · 심사일)과 진행 중인 이슈의 기한을 한 줄로 세운다
  const upcoming = [
    ...(schedule || []).filter((e) => ddayOf(e.date) >= 0).map((e) => ({ key: `s${e.id ?? e.kind + e.date}`, date: e.date, title: SCHEDULE_KINDS[e.kind] || e.kind, note: e.note })),
    ...open.filter((i) => i.due_on && ddayOf(i.due_on) >= 0).map((i) => ({ key: `i${i.id}`, date: i.due_on, title: i.title, note: i.deal_name, issue: i.id })),
  ].sort((a, b) => a.date.localeCompare(b.date)).slice(0, 5);
  const taken = open.filter((i) => i.feedback.some((x) => x.kind === "check")).length;
  const SCOPES = [["open", "진행 중"], ["wait", "피드백 대기"], ["done", "완료"]];
  return (
    <>
      <div className="xbi-side">
        <section className="card xbi-card">
          <div className="card-head"><h3>다가오는 일정</h3></div>
          <div className="card-body xbi-sched">
            {upcoming.length === 0 ? <p className="bi-note">정해진 일정이 없습니다</p> : upcoming.map((e) => {
              const n = ddayOf(e.date);
              const body = <><b className="dd">{fmtDday(n)}</b><div><b>{e.title}</b><span>{fmtMD(e.date)}{e.note ? ` · ${e.note}` : ""}</span></div></>;
              return e.issue ? <button type="button" key={e.key} className={n <= 1 ? "hot" : ""} onClick={() => onIssue(e.issue)}>{body}</button> : <div key={e.key} className={n <= 1 ? "hot" : ""}>{body}</div>;
            })}
          </div>
        </section>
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
          <div className="card-head"><h3>경영진 피드백</h3></div>
          <div className="card-body xbi-fbsum"><div><b>{taken}</b><span>챙기겠습니다</span></div><div><b>{open.filter((i) => i.feedback.length === 0).length}</b><span>피드백 대기</span></div></div>
        </section>
      </div>

      <section className="card xbi-card grow">
        <div className="card-head">
          <h3>딜별 이슈{cat ? ` · ${issueCatName(meta, cat)}` : ""}</h3>
          <span className="hint">선정된 딜마다 담당자가 올린 이슈입니다. 이슈를 누르면 전체 내용과 피드백, 딜 이름을 누르면 딜 요약이 열립니다</span>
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
                <span className={`xd-sum ${wait ? "wait" : ""}`}>{rows.length === 0 ? "이슈 없음" : wait ? `피드백 대기 ${wait}` : `이슈 ${rows.length}`}</span>
              </header>
              {rows.map((i) => {
                const cks = i.feedback.filter((x) => x.kind === "check"), on = !!me && cks.some((x) => x.user_id === me.id);
                const cm = i.feedback.length - cks.length;
                const n = i.due_on ? ddayOf(i.due_on) : null;
                return (
                  <div key={i.id} className={`xd-row ${i.status === "done" ? "done" : ""}`} role="button" tabIndex={0} onClick={() => onIssue(i.id)} onKeyDown={(e) => { if (e.key === "Enter" && e.target === e.currentTarget) onIssue(i.id); }}>
                    <span className="xd-cat">{issueCatName(meta, i.category)}</span>
                    <span className="xd-main"><b>{i.title}</b>{i.ask && <span className="ask">요청 · {i.ask}</span>}</span>
                    <span className="xd-end">
                      {n != null && i.status !== "done" && <span className={`xd-due ${n <= 1 ? "hot" : ""}`}>{fmtDday(n)}</span>}
                      {cm > 0 && <span className="cm"><Icon name="msg" width={15} />{cm}</span>}
                      {me?.is_exec ? (
                        <button type="button" className={`xfb-check ${on ? "on" : ""} ${cks.length ? "any" : ""}`} aria-pressed={on}
                          title={cks.length ? `${cks.map((x) => x.user_name).join(", ")} — 챙기겠습니다` : "챙기겠습니다"}
                          onClick={(e) => { e.stopPropagation(); onCheck(i, !on); }}>
                          <Icon name="check" width={16} weight="bold" />{cks.length > 0 && <span>{cks.length}</span>}
                        </button>
                      ) : cks.length > 0 && <span className="xfb-state" title={`${cks.map((x) => x.user_name).join(", ")} — 챙기겠습니다`}><Icon name="check" width={15} weight="bold" />{cks.map((x) => x.user_name).join(" · ")}</span>}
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

/* ---------- 이슈 패널 — 전체 내용과 경영진 피드백 ---------- */
function IssuePanel({ issue, meta, onDeal, onChange, onClose }) {
  return (
    <>
      <div className="xbi-back" onClick={onClose} />
      <aside className="xbi-panel xbi-scroll" role="dialog" aria-label={`${issue.title} 이슈`}>
        <div className="row" style={{ alignItems: "flex-start", gap: 12 }}>
          <div style={{ minWidth: 0, flex: 1 }}>
            <div className="xi-cat">{issue.deal_name ? `${issue.deal_name} · ` : ""}{issueCatName(meta, issue.category)}{issue.status === "done" ? " · 완료" : ""}</div>
            <h2>{issue.title}</h2>
            <div className="muted">{issue.user_name} · {fmtDate(issue.created_at)}</div>
          </div>
          <button type="button" className="btn ghost xbi-close" onClick={onClose} aria-label="닫기"><Icon name="close" width={20} /></button>
        </div>
        {(issue.due_on || issue.deal_id) && (
          <div className="xbi-facts">
            {issue.due_on && <div><span>기한 · 예정일</span><b>{dueText(issue.due_on)}</b></div>}
            {issue.deal_id && <div className="wide"><span>관련 딜</span>{onDeal ? <button type="button" className="xi-link" onClick={() => onDeal(issue.deal_id)}>{issue.deal_name} →</button> : <b>{issue.deal_name}</b>}</div>}
          </div>
        )}
        <section className="xbi-sec"><h5>세부 내용</h5><p className="xbi-text">{issue.body}</p></section>
        {issue.ask && <section className="xbi-sec issue"><h5>경영진께 요청드리는 것</h5><p className="xbi-text">{issue.ask}</p></section>}
        <section className="xbi-sec fb"><h5>경영진 피드백</h5><IssueFeedback issue={issue} onChange={onChange} large /></section>
      </aside>
    </>
  );
}

/* ---------- 딜 요약 패널 — 경영진용: 진척 · 주요 이슈 · 리스크 · 최근 기록, 그리고 피드백 ---------- */
function ExecPanel({ deal, meta, issues, onIssue, onClose }) {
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
  const facts = [["종합 점수", `${fx(deal._score, 2)} / 5`], ["합의 등급", <><Grade g={consensus(deal)} /> <span className="muted">{deal.vote_count}표</span></>], ["기대수익률", deal.target_return], ["투자기간", deal.horizon]].filter(([, x]) => x);
  return (
    <>
      <div className="xbi-back" onClick={onClose} />
      <aside className="xbi-panel xbi-scroll" role="dialog" aria-label={`${deal.name} 요약`}>
        <div className="row" style={{ alignItems: "flex-start", gap: 12 }}>
          <div style={{ minWidth: 0, flex: 1 }}>
            <div className="muted">{catName(meta, deal.category)} · {catName(meta, deal.category, deal.subcategory)}</div>
            <h2>{deal.name}</h2>
            <div className="muted">담당 {deal._owner}</div>
          </div>
          <button type="button" className="btn ghost xbi-close" onClick={onClose} aria-label="닫기"><Icon name="close" width={20} /></button>
        </div>

        <div>
          <ol className="bi-steps">
            {path.map((s, i) => <li key={s.id} className={at < 0 ? "" : i < at ? "done" : i === at ? "now" : ""}><i />{s.name}</li>)}
          </ol>
          {at < 0 && <p className="bi-note">현재 <b>{stages.find((s) => s.id === deal._stage)?.name}</b> 상태입니다.</p>}
        </div>

        <div className="xbi-facts">{facts.map(([k, x]) => <div key={k}><span>{k}</span><b>{x}</b></div>)}</div>

        {TOPICS.map(([topic, label, key]) => (
          <section key={topic} className={`xbi-sec ${topic}`}>
            <h5>{label}</h5>
            {deal[key] ? <p className="xbi-text">{deal[key]}</p> : <p className="bi-note">등록된 내용이 없습니다</p>}
          </section>
        ))}

        {issues.length > 0 && (
          <section className="xbi-sec">
            <h5>이 딜의 경영진 이슈 <span className="muted">{issues.length}건</span></h5>
            <div className="xbi-rel">
              {issues.map((i) => <button type="button" key={i.id} onClick={() => onIssue(i.id)}><span className="xi-cat">{issueCatName(meta, i.category)}</span><b>{i.title}</b><span className="muted">{i.status === "done" ? "완료" : i.feedback.some((x) => x.kind === "check") ? "챙기겠습니다" : ""}</span></button>)}
            </div>
          </section>
        )}

        <section className="xbi-sec">
          <h5>단계별 주요 사항 {Array.isArray(notes) && <span className="muted">{notes.length}건</span>}</h5>
          {Array.isArray(notes) ? (notes.length ? <StageNoteList stages={stages} current={deal._stage} notes={notes} limit={2} /> : <p className="bi-note">아직 기록이 없습니다</p>)
            : <p className="bi-note">{notes === false ? "기록을 불러오지 못했습니다." : "불러오는 중…"}</p>}
        </section>

        {deal.summary && <section className="xbi-sec"><h5>상품 설명</h5><p className="xbi-text clamp">{deal.summary}</p></section>}
        <Link to={`/deals/${deal.id}`} className="btn" style={{ alignSelf: "flex-start" }}>딜 상세 열기 →</Link>
      </aside>
    </>
  );
}
