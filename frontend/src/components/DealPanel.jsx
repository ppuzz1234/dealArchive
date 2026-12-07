/* 개별 건 세부 패널 — 오른쪽에서 열린다. Business Intelligence 화면과 대시보드 딜 맵(가치관점)이 같이 쓴다.
   deal 에는 화면이 붙인 _stage(단계) · _score(종합 점수) · _owner(담당자 이름)가 있어야 한다.
   (차트 라이브러리를 끌어오지 않도록 BI.jsx 와 따로 둔다 — 대시보드는 ECharts 없이 뜬다.) */
import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { useApp } from "../context.jsx";
import { api } from "../api.js";
import { needPath, catName, consensus, fmtDate, routeText, stageOf } from "../lib.js";
import { StageNoteList } from "./StageNotes.jsx";
import { load, peek, warm } from "../dealCache.js";
import { Grade, Icon } from "./ui.jsx";

const fx = (v, n = 1) => (v == null ? "-" : v.toFixed(n));

/* ownerGrade: 등급 칸에 투표 평균(심사 등급) 대신 담당자 등급을 보여 준다 — 대시보드에서 쓴다(공개 전이면 '?') */
export default function DealPanel({ deal, meta, stageName, onClose, onPrev, onNext, nearIds = [], ownerGrade = false }) {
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
  const facts = [["추진 방식", routeText(meta, deal)], ["비히클", deal.vehicle], ["기대수익률", deal.target_return], ["투자기간", deal.horizon], ["유동성 조건", deal.liquidity_terms], ["최소 투자금액", deal.min_ticket], ["지역", deal.region]].filter(([, v]) => v);
  /* 단계 줄 오른쪽의 지정 단추 — 손으로 지정하는 단계(선정 · 구조화 · 출시 · 보류)는 '이 단계로',
     자동으로 정해지는 단계(아이디어 · 심사)는 지금 손으로 지정된 상태일 때만 자동 판정 결과의 줄에 '자동으로 되돌리기' */
  const stageAction = (s) => {
    if (s.manual) {
      return deal.stage === s.id
        ? <span className="sn-tag on">지정됨</span>
        : <button type="button" className="sn-pick" onClick={() => setStage(s.id)}>{s.off ? "보류로 지정" : "이 단계로"}</button>;
    }
    if (!deal.stage) return <span className="sn-tag">자동</span>;
    return s.id === auto ? <button type="button" className="sn-pick" onClick={() => setStage("")} title="단계 지정을 풀고 자동 판정으로 돌아갑니다">자동으로 되돌리기</button> : <span className="sn-tag">자동</span>;
  };
  return (
    <>
      <div className="bi-drawer-back" onClick={onClose} />
      <aside className="bi-drawer" role="dialog" aria-label={`${deal.name} 세부`}>
        <div className="row" style={{ alignItems: "flex-start", gap: 12 }}>
          <div style={{ minWidth: 0, flex: 1 }}>
            <div className="muted" style={{ fontSize: 13 }}>{catName(meta, deal.category)} · {catName(meta, deal.category, deal.subcategory)}{needPath(meta, deal) ? ` | ${needPath(meta, deal).text}` : ""}</div>
            <h2>{deal.name}</h2>
            <div className="muted" style={{ fontSize: 13 }}>{deal._owner} · 등록 {fmtDate(deal.created_at)}</div>
          </div>
          <button type="button" className="btn ghost sm" disabled={!onPrev} onClick={onPrev || undefined} title="이전 딜 (←)" aria-label="이전 딜"><Icon name="back" width={14} /></button>
          <button type="button" className="btn ghost sm" disabled={!onNext} onClick={onNext || undefined} title="다음 딜 (→)" aria-label="다음 딜"><Icon name="chevron" width={14} /></button>
          <button type="button" className="btn ghost sm" onClick={onClose} aria-label="닫기"><Icon name="close" /></button>
        </div>

        {/* 진행 단계 — 단계 줄 하나가 진행 표시 · 단계 지정 · 그 단계의 주요 사항을 함께 맡는다 */}
        <div>
          <h6>진행 단계 <span className="muted">{notes ? `주요 사항 ${notes.length}건` : notes === false ? "기록을 불러오지 못했습니다" : "기록 불러오는 중…"}</span></h6>
          <StageNoteList stages={stages} current={deal._stage} notes={notes || heldNotes || []} limit={3} all ghost={!notes} action={stageAction} />
          <p className="bi-note">아이디어 · 심사는 자동으로 정해집니다(최종 등급 A + 다른 담당자 투표 3건 이상이면 심사). 선정부터는 그 단계의 단추를 눌러 지정합니다.</p>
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
          {ownerGrade
            ? <div><span>담당자 등급</span><b><Grade g={deal.owner_grade} hidden={deal.self_hidden} /> <span className="muted">{deal.vote_count}표</span></b></div>
            : <div><span>심사 등급</span><b><Grade g={consensus(deal)} /> <span className="muted">{deal.vote_count}표</span></b></div>}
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
