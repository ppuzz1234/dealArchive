/* 경영진 이슈의 공용 조각 — 작성 양식(IssueForm) · 경영진 피드백(IssueFeedback) · 이슈 한 건(IssueItem) · 딜 상세의 이슈 카드(DealIssues).
   이슈는 딜에 달린다: 선정 이후(선정 · 구조화 · 출시) 딜의 담당자(또는 관리자)가 그 딜을 기준으로 쓴다.
   이슈 보고 화면(screens/Issues.jsx) · 딜 상세(screens/DealDetail.jsx) · Executive BI(screens/ExecBI.jsx)가 같이 쓴다.
   피드백(체크 "챙기겠습니다" · 코멘트)은 경영진으로 지정된 사람(me.is_exec)에게만 누르는 것이 나오고, 다른 담당자에게는 결과만 보인다(서버도 같은 기준으로 막는다). */
import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { useApp } from "../context.jsx";
import { api } from "../api.js";
import { ddayOf, fmtAgo, fmtDate, fmtDday, fmtMD, stageOf } from "../lib.js";
import Select from "./Select.jsx";
import { Avatar, Icon, Modal } from "./ui.jsx";

export const issueCatName = (meta, id) => meta?.issue_categories?.find((c) => c.id === id)?.name || id;
/* 기한 표시 — "12.9 (수) · D-7" */
export const dueText = (ymd) => (ymd ? `${fmtMD(ymd)} · ${fmtDday(ddayOf(ymd))}` : "");

/* 이슈를 올리는 딜 — 선정 이후 단계 */
export const ISSUE_STAGES = ["selected", "structuring", "launched"];
export const issueDeal = (d) => ISSUE_STAGES.includes(stageOf(d));
export const canWriteIssue = (d, me) => !!me && (d.owner_id === me.id || !!me.is_admin);

const EMPTY = { category: "", title: "", body: "", ask: "", due_on: "", deal_id: "", status: "open" };

/* 작성 · 수정 창. issue 가 있으면 수정, deal 을 주면 그 딜의 이슈로 고정(딜 상세 · 딜 묶음의 '이슈 작성').
   딜을 고르는 경우에는 내가 담당하는 선정 이후 딜만 나온다(관리자는 전부) */
export function IssueForm({ issue, deal, onClose, onSaved }) {
  const { meta, deals, me, run } = useApp();
  const [f, setF] = useState(() => (issue ? { ...EMPTY, ...issue, ask: issue.ask || "", due_on: issue.due_on || "", deal_id: issue.deal_id || "" } : { ...EMPTY, deal_id: deal?.id || "" }));
  const fixed = deal || (issue && (deals || []).find((d) => d.id === issue.deal_id)) || null;
  const choices = (deals || []).filter((d) => issueDeal(d) && canWriteIssue(d, me));
  const [busy, setBusy] = useState(false);
  const set = (k) => (e) => setF((x) => ({ ...x, [k]: e.target.value }));
  const ok = f.deal_id && f.category && f.title.trim() && f.body.trim();
  const save = async () => {
    if (!ok || busy) return;
    setBusy(true);
    const data = { category: f.category, title: f.title, body: f.body, ask: f.ask, due_on: f.due_on || null, deal_id: f.deal_id ? Number(f.deal_id) : null, status: f.status };
    const done = await run(() => (issue ? api.updateIssue(issue.id, data) : api.addIssue(data)), issue ? "이슈를 고쳤습니다" : "이슈를 올렸습니다");
    setBusy(false);
    if (done) onSaved();
  };
  return (
    <Modal title={issue ? "이슈 고치기" : "경영진 이슈 작성"} onClose={onClose}
      footer={<><button type="button" className="btn ghost" onClick={onClose}>취소</button><button type="button" className="btn dark" disabled={!ok || busy} onClick={save}>{issue ? "저장" : "올리기"}</button></>}>
      <div className="field">
        <label>딜<span className="req">*</span></label>
        {fixed ? <div className="isu-deal">{fixed.name}</div> : (
          <Select value={String(f.deal_id || "")} onChange={set("deal_id")} aria-label="딜">
            <option value="">어느 딜의 이슈인지 고르세요</option>
            {choices.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
          </Select>
        )}
        {!fixed && choices.length === 0 && <span className="help">내가 담당하는 선정 이후 단계의 딜이 없습니다. 이슈는 선정된 딜에만 올립니다.</span>}
      </div>
      <div className="field">
        <label>주제<span className="req">*</span></label>
        <div className="isu-cats" role="radiogroup" aria-label="주제">
          {(meta?.issue_categories || []).map((c) => (
            <button key={c.id} type="button" role="radio" aria-checked={f.category === c.id} className={f.category === c.id ? "on" : ""} onClick={() => setF((x) => ({ ...x, category: c.id }))}>{c.name}</button>
          ))}
        </div>
      </div>
      <div className="field">
        <label htmlFor="isu-title">제목<span className="req">*</span></label>
        <input id="isu-title" value={f.title} onChange={set("title")} maxLength={120} placeholder="경영진이 한 줄로 알아볼 수 있게" />
      </div>
      <div className="field">
        <label htmlFor="isu-body">세부 내용<span className="req">*</span></label>
        <textarea id="isu-body" rows={5} value={f.body} onChange={set("body")} maxLength={4000} placeholder="지금 상황, 걸려 있는 점, 그동안 한 일" />
      </div>
      <div className="field">
        <label htmlFor="isu-ask">경영진께 요청드리는 것</label>
        <textarea id="isu-ask" rows={2} value={f.ask} onChange={set("ask")} maxLength={1000} placeholder="결정 · 지원 · 조율이 필요한 것(선택)" />
      </div>
      <div className="field">
        <label htmlFor="isu-due">기한 · 예정일</label>
        <input id="isu-due" type="date" value={f.due_on} onChange={set("due_on")} style={{ maxWidth: 200 }} />
      </div>
    </Modal>
  );
}

/* 경영진 피드백 — 경영진이면 체크 버튼과 코멘트 입력, 아니면 결과만. onChange: 바뀐 뒤 목록을 다시 받게 한다 */
export function IssueFeedback({ issue, onChange, large = false }) {
  const { me, run } = useApp();
  const canAct = !!me?.is_exec;
  const checks = issue.feedback.filter((x) => x.kind === "check"), comments = issue.feedback.filter((x) => x.kind === "comment");
  const on = !!me && checks.some((x) => x.user_id === me.id);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const act = async (fn) => { if (await run(fn)) await onChange?.(); };
  const submit = async (e) => {
    e.preventDefault();
    if (!text.trim() || busy) return;
    setBusy(true);
    if (await run(() => api.issueComment(issue.id, text.trim()))) { setText(""); await onChange?.(); }
    setBusy(false);
  };
  return (
    <div className={`xfb ${large ? "lg" : ""}`}>
      {canAct ? (
        <div className="xfb-row">
          <button type="button" className={`xfb-check lg ${on ? "on" : ""}`} aria-pressed={on} onClick={() => act(() => api.issueCheck(issue.id, !on))}>
            <Icon name="check" width={18} weight="bold" />챙기겠습니다
          </button>
          {checks.length > 0 && <span className="who">{checks.map((x) => x.user_name).join(" · ")}</span>}
        </div>
      ) : checks.length > 0 ? (
        <div className="xfb-row"><span className="xfb-state"><Icon name="check" width={16} weight="bold" />챙기겠습니다</span><span className="who">{checks.map((x) => x.user_name).join(" · ")}</span></div>
      ) : comments.length === 0 ? <p className="bi-note" style={{ margin: 0 }}>아직 경영진 피드백이 없습니다</p> : null}
      {comments.length > 0 && (
        <ul className="xfb-list">
          {comments.map((c) => (
            <li key={c.id}>
              <Avatar name={c.user_name} />
              <div><div className="by"><b>{c.user_name}</b><span>{fmtAgo(c.created_at)}</span></div><p>{c.body}</p></div>
              {me && (c.user_id === me.id || me.is_admin) && <button type="button" className="btn ghost sm" onClick={() => act(() => api.deleteIssueFeedback(c.id))} aria-label="코멘트 지우기" title="지우기"><Icon name="trash" width={15} /></button>}
            </li>
          ))}
        </ul>
      )}
      {canAct && (
        <form className="xfb-form" onSubmit={submit}>
          <input value={text} onChange={(e) => setText(e.target.value)} maxLength={1000} placeholder="코멘트 남기기" aria-label="코멘트" />
          <button type="submit" className="btn dark" disabled={!text.trim() || busy}>등록</button>
        </form>
      )}
    </div>
  );
}

/* 이슈 한 건(작성 · 관리 쪽 표시) — 주제 · 제목 · 내용 · 요청 · 피드백. 쓴 사람과 관리자에게는 완료 처리 · 고치기 · 지우기 */
export function IssueItem({ issue: i, onChange, onEdit }) {
  const { meta, me, run } = useApp();
  const mine = !!me && (i.user_id === me.id || me.is_admin);
  const late = i.due_on && i.status !== "done" && ddayOf(i.due_on) <= 1;
  const setStatus = async (status) => { if (await run(() => api.updateIssue(i.id, { ...i, status }), status === "done" ? "완료로 바꿨습니다" : "다시 진행 중으로 바꿨습니다")) onChange(); };
  const remove = async () => { if (window.confirm(`'${i.title}' 이슈를 지울까요? 경영진 피드백도 함께 지워집니다.`) && await run(() => api.deleteIssue(i.id), "이슈를 지웠습니다")) onChange(); };
  return (
    <article className={`isu ${i.status === "done" ? "done" : ""}`}>
      <header>
        <span className="isu-cat">{issueCatName(meta, i.category)}</span>
        <h4>{i.title}</h4>
        {i.status === "done" && <span className="chip">완료</span>}
        {i.due_on && <span className={`chip ${late ? "accent" : ""}`}>{dueText(i.due_on)}</span>}
        {mine && (
          <span className="isu-acts">
            <button type="button" className="btn ghost sm" onClick={() => setStatus(i.status === "done" ? "open" : "done")}>{i.status === "done" ? "다시 진행" : "완료 처리"}</button>
            <button type="button" className="btn ghost sm" onClick={() => onEdit(i)} aria-label="고치기" title="고치기"><Icon name="edit" width={15} /></button>
            <button type="button" className="btn ghost sm" onClick={remove} aria-label="지우기" title="지우기"><Icon name="trash" width={15} /></button>
          </span>
        )}
      </header>
      <p className="isu-body">{i.body}</p>
      {i.ask && <div className="isu-ask"><b>요청</b><p>{i.ask}</p></div>}
      <div className="isu-meta">{i.user_name} · {fmtDate(i.created_at)}</div>
      <div className="isu-fb"><h6>경영진 피드백</h6><IssueFeedback issue={i} onChange={onChange} /></div>
    </article>
  );
}

/* 딜 상세의 '경영진 이슈' 카드 — 선정 이후 딜(또는 이미 이슈가 있는 딜)에만 나온다. 담당자 · 관리자는 여기서 바로 쓴다 */
export function DealIssues({ deal }) {
  const { me } = useApp();
  const [issues, setIssues] = useState(null);
  const reload = useCallback(() => api.issues().then((l) => setIssues(l.filter((i) => i.deal_id === deal.id))).catch(() => setIssues((x) => x || [])), [deal.id]);
  useEffect(() => { setIssues(null); reload(); }, [reload]);
  const [form, setForm] = useState(null);
  const eligible = issueDeal(deal);
  if (!issues || (!eligible && issues.length === 0)) return null;
  return (
    <section className="card" id="exec-issues">
      <div className="card-head">
        <h3>경영진 이슈</h3><span className="hint">이 딜에서 경영진께 올리는 보고 · Executive BI 에 나옵니다</span>
        {eligible && canWriteIssue(deal, me) && <div className="right row"><button type="button" className="btn sm" onClick={() => setForm({})}>+ 이슈 작성</button></div>}
      </div>
      <div className="card-body">
        {issues.length === 0 ? <p className="bi-note" style={{ margin: 0 }}>아직 올린 이슈가 없습니다{canWriteIssue(deal, me) ? "" : " · 이 딜의 담당자가 올릴 수 있습니다"}</p>
          : <div className="isu-list">{issues.map((i) => <IssueItem key={i.id} issue={i} onChange={reload} onEdit={(x) => setForm({ issue: x })} />)}</div>}
        <Link to="/issues" className="sn-more">이슈 보고에서 모두 보기 →</Link>
      </div>
      {form && <IssueForm issue={form.issue} deal={deal} onClose={() => setForm(null)} onSaved={() => { setForm(null); reload(); }} />}
    </section>
  );
}
