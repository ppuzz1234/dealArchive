/* 딜에 대한 의견 — 내부 심사 의견(담당자들의 등급 투표와 코멘트)과 외부 파트너 의견.
   InternalOpinions: 읽기 전용. 딜 상세 응답의 votes 를 그대로 쓴다(가려진 담당자 등급은 서버가 이미 뺐다).
   PartnerOpinions: 목록 + 입력(readOnly 면 목록만 — Executive BI 에서는 보기만 한다). 파트너에게 계정이 없어 지금 고른 담당자가 파트너사 이름과 함께 적는다.
     심사 단계로 넘어간 딜(심사 · 선정 · 구조화 · 출시)에만 입력이 나온다 — 서버(routes/partners.js)도 같은 기준으로 막는다.
   Executive BI 의 딜 시트와 딜 상세가 같이 쓴다. */
import { useCallback, useEffect, useState } from "react";
import { useApp } from "../context.jsx";
import { api } from "../api.js";
import { fmtAgo, stageOf } from "../lib.js";
import { Avatar, Grade, Icon } from "./ui.jsx";

export const PARTNER_STAGES = ["review", "selected", "structuring", "launched"];
export const partnerOpen = (deal) => PARTNER_STAGES.includes(deal._stage || stageOf(deal));
const STANCES = [["positive", "긍정"], ["neutral", "중립"], ["negative", "부정"]];
const stanceName = (id) => STANCES.find(([k]) => k === id)?.[1] || id;

/* 내부 심사 의견 — 담당자 표가 맨 위, 나머지는 최근 순. votes 가 null 이면 불러오는 중 */
export function InternalOpinions({ votes, ownerId }) {
  if (votes == null) return <p className="bi-note">불러오는 중…</p>;
  if (votes === false) return <p className="bi-note">의견을 불러오지 못했습니다.</p>;
  if (!votes.length) return <p className="bi-note">아직 심사 의견이 없습니다</p>;
  const list = [...votes.filter((v) => v.user_id === ownerId), ...votes.filter((v) => v.user_id !== ownerId)];
  return (
    <ul className="op-list">
      {list.map((v) => (
        <li key={v.id}>
          <Avatar name={v.user_name} />
          <div>
            <div className="by"><b>{v.user_name}</b>{v.user_id === ownerId && <span className="role">담당자</span>}<Grade g={v.grade} /><span>{fmtAgo(v.updated_at)}</span></div>
            {v.comment ? <p>{v.comment}</p> : <p className="none">코멘트 없음</p>}
          </div>
        </li>
      ))}
    </ul>
  );
}

export function PartnerOpinions({ deal, readOnly = false }) {
  const { me, userId, run } = useApp();
  const [list, setList] = useState(null);
  const reload = useCallback(() => api.partnerOpinions(deal.id).then(setList).catch(() => setList((x) => x || false)), [deal.id]);
  useEffect(() => { setList(null); reload(); }, [reload]);
  const [open, setOpen] = useState(false);
  const [f, setF] = useState({ partner: "", stance: "", body: "" });
  const [busy, setBusy] = useState(false);
  useEffect(() => { setOpen(false); setF({ partner: "", stance: "", body: "" }); }, [deal.id]);
  const can = !readOnly && partnerOpen(deal);
  const ok = f.partner.trim() && f.stance && f.body.trim();
  const save = async (e) => {
    e.preventDefault();
    if (!ok || busy) return;
    setBusy(true);
    if (await run(() => api.addPartnerOpinion(deal.id, { partner: f.partner.trim(), stance: f.stance, body: f.body.trim() }), "파트너 의견을 적었습니다")) { setF({ partner: "", stance: "", body: "" }); setOpen(false); await reload(); }
    setBusy(false);
  };
  const remove = async (o) => { if (window.confirm(`${o.partner}의 의견을 지울까요?`) && await run(() => api.deletePartnerOpinion(o.id), "지웠습니다")) reload(); };
  return (
    <div className="op-partner">
      {list === null ? <p className="bi-note">불러오는 중…</p> : list === false ? <p className="bi-note">파트너 의견을 불러오지 못했습니다. API 서버를 최신 버전으로 다시 시작해 주세요.</p>
        : list.length === 0 ? <p className="bi-note">{partnerOpen(deal) ? "아직 받은 파트너 의견이 없습니다" : "파트너 의견은 심사 단계(최종 등급 A)로 넘어간 딜부터 받습니다"}</p> : (
          <ul className="op-list">
            {list.map((o) => (
              <li key={o.id}>
                <span className="op-mark" aria-hidden="true">{o.partner.slice(0, 1)}</span>
                <div>
                  <div className="by"><b>{o.partner}</b><span className="role">파트너</span><span className={`op-stance ${o.stance}`}>{stanceName(o.stance)}</span><span>{fmtAgo(o.created_at)}{o.user_name ? ` · ${o.user_name} 입력` : ""}</span></div>
                  <p>{o.body}</p>
                </div>
                {!readOnly && me && (o.user_id === userId || deal.owner_id === userId || me.is_admin) && <button type="button" className="btn ghost sm" onClick={() => remove(o)} aria-label="지우기" title="지우기"><Icon name="trash" width={15} /></button>}
              </li>
            ))}
          </ul>
        )}
      {can && !open && <button type="button" className="btn sm op-add" onClick={() => setOpen(true)}>+ 파트너 의견 입력</button>}
      {can && open && (
        <form className="op-form" onSubmit={save}>
          <div className="op-row">
            <input value={f.partner} onChange={(e) => setF((x) => ({ ...x, partner: e.target.value }))} maxLength={60} placeholder="파트너사 이름 (운용사 · 증권사 · 판매사 등)" aria-label="파트너사 이름" />
            <div className="seg" role="radiogroup" aria-label="의견">
              {STANCES.map(([id, name]) => <button key={id} type="button" role="radio" aria-checked={f.stance === id} className={f.stance === id ? "on" : ""} onClick={() => setF((x) => ({ ...x, stance: id }))}>{name}</button>)}
            </div>
          </div>
          <textarea rows={3} value={f.body} onChange={(e) => setF((x) => ({ ...x, body: e.target.value }))} maxLength={2000} placeholder="파트너가 준 의견 · 코멘트" aria-label="코멘트" />
          <div className="op-acts"><button type="button" className="btn ghost" onClick={() => setOpen(false)}>취소</button><button type="submit" className="btn dark" disabled={!ok || busy}>등록</button></div>
        </form>
      )}
    </div>
  );
}
