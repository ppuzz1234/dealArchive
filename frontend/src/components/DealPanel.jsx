/* 개별 건 세부 패널 — 오른쪽에서 열린다. Business Intelligence 화면과 대시보드 딜 맵(가치관점)이 같이 쓴다.
   deal 에는 화면이 붙인 _stage(단계) · _score(종합 점수) · _owner(담당자 이름)가 있어야 한다.
   (차트 라이브러리를 끌어오지 않도록 BI.jsx 와 따로 둔다 — 대시보드는 ECharts 없이 뜬다.) */
import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { useApp } from "../context.jsx";
import { api } from "../api.js";
import { catName, consensus, fmtDate, stageOf } from "../lib.js";
import { StageNoteList } from "./StageNotes.jsx";
import { load, peek, warm } from "../dealCache.js";
import { Grade, Icon } from "./ui.jsx";

const fx = (v, n = 1) => (v == null ? "-" : v.toFixed(n));

export default function DealPanel({ deal, meta, stageName, onClose, onPrev, onNext, nearIds = [] }) {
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
