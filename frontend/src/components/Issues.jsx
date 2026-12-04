/* 경영진 이슈의 공용 조각 — 작성 양식(IssueForm) · thread(IssueThread) · 상태(issueState) · 이슈 한 건(IssueItem) · 딜 상세의 이슈 카드(DealIssues).
   이슈는 딜에 달린다: 선정 이후(선정 · 구조화 · 출시) 딜의 담당자(또는 관리자)가 그 딜을 기준으로 쓴다.
   이슈 보고 화면(screens/Issues.jsx) · 딜 상세(screens/DealDetail.jsx) · Executive BI(screens/ExecBI.jsx)가 같이 쓴다.
   이슈마다 thread 하나: 경영진 판단(진행 · 재검토 + 코멘트)은 Executive BI 에서 경영진(me.is_exec)만, 답글은 그 딜의 담당자만 남긴다(서버도 같은 기준으로 막는다). */
import DateInput from "./DateInput.jsx";
import { useCallback, useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { useApp } from "../context.jsx";
import { api } from "../api.js";
import { ddayOf, fmtAgo, fmtDate, fmtDday, fmtMD, fmtSize, stageOf } from "../lib.js";
import Select from "./Select.jsx";
import { Avatar, Icon, Modal } from "./ui.jsx";

export const issueCatName = (meta, id) => meta?.issue_categories?.find((c) => c.id === id)?.name || id;
/* 목표일 표시 — "12.9 (수) · D-7" */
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
        <label htmlFor="isu-due">목표일</label>
        <DateInput id="isu-due" value={f.due_on} onChange={set("due_on")} style={{ width: 200 }} />
      </div>
    </Modal>
  );
}

/* 이슈의 지금 상태 — thread(feedback, 시간순)에서 읽는다.
   wait 판단 대기(경영진 판단이 아직 없음) · go 진행 · hold 재검토(가장 최근 판단) · replied 답변 도착(경영진의 마지막 글 뒤에 담당자 답글이 있음) · done 완료 */
export const ISSUE_STATES = { wait: "판단 대기", go: "진행", hold: "재검토", replied: "답변 도착", done: "완료" };
export const VERDICT_NAMES = { go: "진행", hold: "재검토" };
export function issueState(i) {
  if (i.status === "done") return "done";
  const fb = i.feedback || [];
  let lastExec = -1, verdict = null;
  fb.forEach((x, n) => { if (x.kind !== "reply") lastExec = n; if (x.kind === "go" || x.kind === "hold") verdict = x.kind; });
  if (lastExec >= 0 && fb.slice(lastExec + 1).some((x) => x.kind === "reply")) return "replied";
  return verdict || "wait";
}
/* 경영진이 볼 차례인 이슈 — 판단 대기 · 답변 도착 */
export const needsExec = (i) => ["wait", "replied"].includes(issueState(i));
export function IssueState({ issue, state = issueState(issue) }) {
  return <span className={`xst ${state}`}>{ISSUE_STATES[state]}</span>;
}

/* ---------- 첨부(파일 · 링크) ----------
   파일은 확장자에 따라 색이 다른 종류 딱지(PDF · XLS · PPT · DOC · IMG · ZIP · FILE)와 파일명 · 크기로,
   링크는 상자 없이 사이트 이름(또는 주소의 호스트)을 강조하고 나머지 경로를 흐리게 보인다 */
const FILE_TYPES = [["pdf", "PDF", /^pdf$/], ["xls", "XLS", /^(xlsx?|xlsm|csv)$/], ["ppt", "PPT", /^pptx?$/], ["doc", "DOC", /^(docx?|hwpx?|txt|md)$/], ["img", "IMG", /^(png|jpe?g|gif|webp|bmp|svg|heic)$/], ["zip", "ZIP", /^(zip|7z|rar|tar|gz)$/]];
export function fileType(name) {
  const ext = (/\.([a-z0-9]+)$/i.exec(name || "")?.[1] || "").toLowerCase();
  const t = FILE_TYPES.find(([, , re]) => re.test(ext));
  return t ? { cls: t[0], label: t[1] } : { cls: "etc", label: ext ? ext.slice(0, 4).toUpperCase() : "FILE" };
}
const SITES = [[/(^|\.)docs\.google\.com$/, "Google Docs"], [/(^|\.)drive\.google\.com$/, "Google Drive"], [/(^|\.)(youtube\.com|youtu\.be)$/, "YouTube"], [/(^|\.)notion\.(so|site)$/, "Notion"], [/(^|\.)dart\.fss\.or\.kr$/, "DART"], [/(^|\.)naver\.com$/, "네이버"]];
export function linkParts(url) {
  try {
    const u = new URL(url), host = u.hostname.replace(/^www\./, "");
    const rest = decodeURI(u.pathname === "/" ? "" : u.pathname) + u.search;
    return { site: SITES.find(([re]) => re.test(host))?.[1] || null, host, rest };
  } catch { return { site: null, host: url, rest: "" }; }
}
/* 주소로 다듬기 — 앞에 http(s) 가 없으면 https 를 붙인다. 주소가 아니면 null */
export function toUrl(v) {
  const t = v.trim();
  if (!t) return null;
  try { const u = new URL(/^https?:\/\//i.test(t) ? t : `https://${t}`); return u.hostname.includes(".") ? u.href : null; } catch { return null; }
}
function FileChip({ name, size, href, onRemove }) {
  const t = fileType(name);
  const inner = <><i className={`ext ${t.cls}`}>{t.label}</i><span className="nm">{name}</span>{size != null && <span className="sz">{fmtSize(size)}</span>}</>;
  return (
    <span className="xat file">
      {href ? <a href={href} download title={`${name} 내려받기`}>{inner}</a> : <span className="in">{inner}</span>}
      {onRemove && <button type="button" onClick={onRemove} aria-label={`${name} 빼기`}><Icon name="close" width={13} /></button>}
    </span>
  );
}
export function LinkChip({ url, onRemove }) {
  const l = linkParts(url);
  return (
    <span className="xat link">
      <a href={url} target="_blank" rel="noopener noreferrer" title={url}><Icon name="link" width={15} />{l.site && <i className="site">{l.site}</i>}<b>{l.host}</b>{l.rest && <span className="rest">{l.rest}</span>}<span className="out" aria-hidden="true">↗</span></a>
      {onRemove && <button type="button" onClick={onRemove} aria-label="링크 빼기"><Icon name="close" width={13} /></button>}
    </span>
  );
}
/* 올라온 글에 붙은 첨부 — 파일 줄과 링크 줄을 따로 */
export function Attachments({ items }) {
  if (!items?.length) return null;
  const files = items.filter((x) => x.kind === "file"), links = items.filter((x) => x.kind === "link");
  return (
    <div className="xat-wrap">
      {files.length > 0 && <div className="xat-list">{files.map((x) => <FileChip key={x.id} name={x.filename} size={x.size} href={api.issueFileUrl(x.id)} />)}</div>}
      {links.length > 0 && <div className="xat-list links">{links.map((x) => <LinkChip key={x.id} url={x.url} />)}</div>}
    </div>
  );
}
const MAX_ATT = 5, MAX_FILE = 15 * 1024 * 1024;
/* 쓰는 중인 글의 첨부 — 고른 파일 · 링크, 붙이기 단추(tools), 고른 것 목록과 링크 입력(tray) */
function useAttach() {
  const { toast } = useApp();
  const [files, setFiles] = useState([]);
  const [links, setLinks] = useState([]);
  const [linking, setLinking] = useState(false);
  const [url, setUrl] = useState("");
  const input = useRef(null);
  const say = (m) => (toast ? toast(m, "error") : window.alert(m));
  const pick = (e) => {
    const list = [...e.target.files]; e.target.value = "";
    if (list.some((f) => f.size > MAX_FILE)) say("파일은 15MB 이하만 붙일 수 있습니다");
    setFiles((cur) => { const next = [...cur, ...list.filter((f) => f.size <= MAX_FILE)]; if (next.length > MAX_ATT) say(`파일은 ${MAX_ATT}개까지 붙일 수 있습니다`); return next.slice(0, MAX_ATT); });
  };
  const addLink = () => {
    const u = toUrl(url);
    if (!u) return say("링크 주소를 확인해 주세요");
    if (links.length >= MAX_ATT) return say(`링크는 ${MAX_ATT}개까지 붙일 수 있습니다`);
    if (!links.includes(u)) setLinks((cur) => [...cur, u]);
    setUrl(""); setLinking(false);
  };
  const clear = () => { setFiles([]); setLinks([]); setUrl(""); setLinking(false); };
  const tools = (
    <span className="xat-tools">
      <input ref={input} type="file" multiple hidden onChange={pick} />
      <button type="button" className="btn ghost" onClick={() => input.current?.click()} aria-label="파일 첨부" title="파일 첨부 (파일당 15MB)"><Icon name="clip" width={18} /></button>
      <button type="button" className={`btn ghost ${linking ? "on" : ""}`} aria-pressed={linking} onClick={() => setLinking((x) => !x)} aria-label="링크 붙이기" title="링크 붙이기"><Icon name="link" width={18} /></button>
    </span>
  );
  const tray = (linking || files.length > 0 || links.length > 0) && (
    <div className="xat-tray">
      {linking && (
        <div className="xat-url">
          <input autoFocus value={url} onChange={(e) => setUrl(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); addLink(); } }} placeholder="https:// 관련 링크 주소" aria-label="링크 주소" inputMode="url" />
          <button type="button" className="btn" onClick={addLink} disabled={!url.trim()}>추가</button>
        </div>
      )}
      {(files.length > 0 || links.length > 0) && (
        <div className="xat-list">
          {files.map((f, n) => <FileChip key={`f${n}`} name={f.name} size={f.size} onRemove={() => setFiles((cur) => cur.filter((_, k) => k !== n))} />)}
          {links.map((u) => <LinkChip key={u} url={u} onRemove={() => setLinks((cur) => cur.filter((x) => x !== u))} />)}
        </div>
      )}
    </div>
  );
  return { att: { files, links }, any: files.length > 0 || links.length > 0, clear, tools, tray };
}

/* 이슈의 thread — 경영진 판단(진행 · 재검토 + 코멘트)과 담당자 글이 시간순으로 쌓인다. 담당자는 글마다 있는 "답글"로 어느 글에 답하는지 골라서 단다(parent_id). onChange: 바뀐 뒤 목록을 다시 받게 한다.
   글마다 파일과 링크를 붙일 수 있다(useAttach · Attachments).
   verdict 를 켠 곳(Executive BI 의 이슈 패널)에서만, 경영진(me.is_exec)에게 판단 입력이 나온다. 다른 화면에서는 판단을 남길 수 없다.
   그 딜의 담당자 · 이슈를 쓴 사람 · 관리자에게는 답글 입력이 나온다. 서버도 같은 기준으로 막는다 */
export function IssueThread({ issue, onChange, verdict = false }) {
  const { me, run } = useApp();
  const canVerdict = verdict && !!me?.is_exec;
  const canReply = !canVerdict && !!me && (issue.user_id === me.id || issue.deal_owner_id === me.id || !!me.is_admin);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [target, setTarget] = useState(null); // 담당자 쪽 입력이 열린 곳 — null 닫힘 · "new" 새 글 · 글 id(그 글에 답글)
  const body = text.trim();
  const at = useAttach();
  const send = async (fn, msg) => {
    if (busy) return;
    setBusy(true);
    if (await run(fn, msg)) { setText(""); at.clear(); setTarget(null); await onChange?.(); }
    setBusy(false);
  };
  const openAt = (t) => { setText(""); at.clear(); setTarget(t); };
  const remove = async (x) => { if (await run(() => api.deleteIssueFeedback(x.id))) await onChange?.(); };
  const list = issue.feedback || [];
  // 맨 위 글(시간순)마다 그 글에 달린 답글을 바로 아래에 들여쓴다. 어느 글에도 달리지 않은 글은 들여쓰지 않는다
  const ids = new Set(list.map((x) => x.id));
  const roots = list.filter((x) => !x.parent_id || !ids.has(x.parent_id));
  const kids = (id) => list.filter((x) => x.parent_id === id);
  const word = canVerdict ? "코멘트" : "답글";
  const replyForm = (parent) => (
    <form className="xth-reply" onSubmit={(e) => { e.preventDefault(); if (body || at.any) send(() => (canVerdict ? api.issueFeedback(issue.id, null, body, at.att, parent?.id) : api.issueReply(issue.id, body, at.att, parent?.id))); }}>
      {parent && <div className="xth-to"><b>{parent.user_name}</b>님 글에 {word}</div>}
      {at.tray}
      <div className="xfb-form">
        <input autoFocus value={text} onChange={(e) => setText(e.target.value)} maxLength={1000} placeholder={parent ? `${word} 내용` : "새 글 내용"} aria-label={parent ? word : "새 글"} />
        {at.tools}
        <button type="button" className="btn ghost" onClick={() => openAt(null)}>취소</button>
        <button type="submit" className="btn dark" disabled={(!body && !at.any) || busy}>{parent ? word : "등록"}</button>
      </div>
    </form>
  );
  const entry = (x, child) => (
    <li key={x.id} className={`${x.kind} ${child ? "child" : ""}`}>
      <Avatar name={x.user_name} />
      <div>
        <div className="by">
          <b>{x.user_name}</b><span className="role">{x.kind === "reply" ? "담당" : "경영진"}</span>
          {VERDICT_NAMES[x.kind] && <span className={`xst ${x.kind}`}>{VERDICT_NAMES[x.kind]}</span>}
          <span>{fmtAgo(x.created_at)}</span>
          {canReply && !child && target !== x.id && <button type="button" className="xth-replybtn" onClick={() => openAt(x.id)}>답글</button>}
          {canVerdict && x.kind === "reply" && target !== (x.parent_id || x.id) && <button type="button" className="xth-replybtn" onClick={() => openAt(x.parent_id || x.id)}>코멘트</button>}
        </div>
        {x.body && <p>{x.body}</p>}
        <Attachments items={x.attachments} />
      </div>
      {me && (x.user_id === me.id || me.is_admin) && <button type="button" className="btn ghost sm" onClick={() => remove(x)} aria-label="지우기" title="지우기"><Icon name="trash" width={15} /></button>}
    </li>
  );
  return (
    <div className="xth">
      {list.length === 0 ? <p className="bi-note" style={{ margin: 0 }}>아직 남긴 글이 없습니다</p> : (
        <ol className="xth-list">
          {roots.map((r) => [entry(r, false), ...kids(r.id).map((k) => entry(k, true)), (canReply || canVerdict) && target === r.id ? <li key={`f${r.id}`} className="child form">{replyForm(r)}</li> : null])}
        </ol>
      )}
      {canVerdict && target === null && (
        <div className="xth-compose">
          <textarea rows={2} value={text} onChange={(e) => setText(e.target.value)} maxLength={1000} placeholder="코멘트 — 재검토는 사유를 적어 주세요" aria-label="코멘트" />
          {at.tray}
          <div className="xth-acts">
            <button type="button" className="xth-btn go" disabled={busy} onClick={() => send(() => api.issueFeedback(issue.id, "go", body, at.att), "진행으로 남겼습니다")}><Icon name="check" width={18} weight="bold" />진행</button>
            <button type="button" className="xth-btn hold" disabled={busy || !body} title={body ? "" : "사유를 적으면 누를 수 있습니다"} onClick={() => send(() => api.issueFeedback(issue.id, "hold", body, at.att), "재검토로 남겼습니다")}><Icon name="close" width={18} weight="bold" />재검토</button>
            {at.tools}
            <button type="button" className="btn ghost" disabled={busy || (!body && !at.any)} onClick={() => send(() => api.issueFeedback(issue.id, null, body, at.att))}>코멘트만</button>
          </div>
        </div>
      )}
      {canReply && target === "new" && <div className="xth-new">{replyForm(null)}</div>}
      {canReply && target === null && <div className="xth-new"><button type="button" className="btn sm" onClick={() => openAt("new")}>+ 새 글 남기기</button><span className="muted">특정 글에 답하려면 그 글의 "답글"을 누르세요</span></div>}
    </div>
  );
}

/* 이슈 한 건(작성 · 관리 쪽 표시) — 주제 · 제목 · 내용 · 요청 · 피드백. 쓴 사람과 관리자에게는 완료 처리 · 고치기 · 지우기 */
export function IssueItem({ issue: i, onChange, onEdit }) {
  const { meta, me, run } = useApp();
  const mine = !!me && (i.user_id === me.id || me.is_admin);
  const late = i.due_on && i.status !== "done" && ddayOf(i.due_on) <= 1;
  const setStatus = async (status) => { if (await run(() => api.updateIssue(i.id, { ...i, status }), status === "done" ? "완료로 바꿨습니다" : "다시 진행 중으로 바꿨습니다")) onChange(); };
  const remove = async () => { if (window.confirm(`'${i.title}' 이슈를 지울까요? 경영진 판단과 답글도 함께 지워집니다.`) && await run(() => api.deleteIssue(i.id), "이슈를 지웠습니다")) onChange(); };
  return (
    <article className={`isu ${i.status === "done" ? "done" : ""}`}>
      <header>
        <span className="isu-cat">{issueCatName(meta, i.category)}</span>
        <h4>{i.title}</h4>
        <IssueState issue={i} />
        {i.due_on && <span className={`chip ${late ? "accent" : ""}`} title="목표일">목표일 {dueText(i.due_on)}</span>}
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
      <div className="isu-fb"><h6>Thread</h6><IssueThread issue={i} onChange={onChange} /></div>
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
