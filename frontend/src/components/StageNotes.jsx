/* 단계별 추진 기록 — 딜이 상품으로 출시될 때까지 단계마다 남기는 의사결정·주요 사항.
   StageNoteList: 읽기 전용 묶음 표시(BI 세부 패널) · StageLog: 딜 상세의 관리 카드(담당자가 추가·수정·삭제).
   기록은 서버의 stage_notes 표(딜 상세 응답의 stage_notes, 또는 GET /deals/:id/stage-notes)에서 온다. */
import DateInput from "./DateInput.jsx";
import { useState } from "react";
import { useApp } from "../context.jsx";
import { api } from "../api.js";
import { stageOf, toYmd } from "../lib.js";
import Select from "./Select.jsx";
import { Icon } from "./ui.jsx";

const KINDS = [{ id: "decision", name: "의사결정" }, { id: "note", name: "주요 사항" }];
const ymdDots = (s) => (s || "").replaceAll("-", ".");

/* 단계별로 묶기 — 지나온 단계와 지금 단계는 기록이 없어도 보여 주고, 아직 가지 않은 단계·보류는 기록이 있을 때만(all 이면 모두) */
function groupByStage(stages, current, notes, all) {
  const flow = stages.filter((s) => !s.off);
  const at = flow.findIndex((s) => s.id === current);
  return stages.map((s) => {
    const i = flow.findIndex((x) => x.id === s.id);
    const state = s.id === current ? "now" : i >= 0 && at >= 0 && i < at ? "done" : "todo";
    return { ...s, state, notes: notes.filter((n) => n.stage === s.id) };
  }).filter((g) => all || g.state !== "todo" || g.notes.length);
}
const STATE_LABEL = { done: "지나옴", now: "지금 단계", todo: "예정" };

function NoteRow({ n, actions }) {
  return (
    <li className={`sn-note ${n.kind}`}>
      <span className="sn-date">{ymdDots(n.noted_on)}</span>
      <div className="sn-body">
        {n.kind === "decision" && <span className="chip accent sn-kind">의사결정</span>}
        <span className="sn-text">{n.body}</span>
        {n.user_name && <span className="sn-by">{n.user_name}</span>}
      </div>
      {actions}
    </li>
  );
}

/* 읽기 전용 — limit 을 주면 단계마다 그만큼만(의사결정 먼저) 보이고 나머지는 '외 n건'.
   all: 아직 가지 않은 단계 · 보류까지 모두 보인다. action(단계): 단계 이름 줄 오른쪽에 놓을 것(세부 패널의 단계 지정 단추).
   ghost: 기록 자리는 지키되 보이지 않게(다른 딜의 기록을 받아 오는 동안 높이가 출렁이지 않도록) */
export function StageNoteList({ stages, current, notes, limit, all = false, action, ghost = false }) {
  const groups = groupByStage(stages, current, notes, all);
  const hide = ghost ? { visibility: "hidden" } : undefined;
  return (
    <ol className={`sn-list ${action ? "pick" : ""}`}>
      {groups.map((g) => {
        const ordered = limit ? [...g.notes].sort((a, b) => (b.kind === "decision") - (a.kind === "decision")) : g.notes;
        const shown = limit ? ordered.slice(0, limit) : ordered;
        return (
          <li key={g.id} className={`sn-stage ${g.state} ${g.off ? "off" : ""}`}>
            <div className="sn-head"><i /><b>{g.name}</b><span>{g.off ? (g.state === "now" ? "지금 상태" : "") : all && g.state === "todo" ? "" : STATE_LABEL[g.state]}</span>{action && <span className="sn-act">{action(g)}</span>}</div>
            {shown.length ? <ul style={hide}>{shown.map((n) => <NoteRow key={n.id} n={n} />)}</ul> : !(all && g.state === "todo") && <p className="sn-empty" style={hide}>기록 없음</p>}
            {ordered.length > shown.length && <p className="sn-empty" style={hide}>외 {ordered.length - shown.length}건</p>}
          </li>
        );
      })}
    </ol>
  );
}

function NoteForm({ stages, initial, onSave, onCancel, busy }) {
  const [f, setF] = useState(initial);
  const set = (k) => (e) => setF((x) => ({ ...x, [k]: e.target.value }));
  return (
    <form className="sn-form" onSubmit={(e) => { e.preventDefault(); if (f.body.trim()) onSave(f); }}>
      <div className="sn-form-row">
        <Select value={f.stage} onChange={set("stage")} aria-label="단계">{stages.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</Select>
        <Select value={f.kind} onChange={set("kind")} aria-label="기록 종류">{KINDS.map((k) => <option key={k.id} value={k.id}>{k.name}</option>)}</Select>
        <DateInput value={f.noted_on} onChange={set("noted_on")} aria-label="날짜" required />
      </div>
      <textarea rows={3} value={f.body} onChange={set("body")} maxLength={2000} required aria-label="내용"
        placeholder="이 단계에서 결정된 것, 핵심이 된 내용, 다음에 할 일을 적습니다" />
      <div className="row" style={{ justifyContent: "flex-end" }}>
        {onCancel && <button type="button" className="btn ghost sm" onClick={onCancel}>취소</button>}
        <button type="submit" className="btn dark sm" disabled={busy || !f.body.trim()}>{initial.id ? "저장" : "기록 추가"}</button>
      </div>
    </form>
  );
}

/* 딜 상세의 관리 카드 — 담당자(담당자가 없는 딜은 담당자를 선택한 누구나)가 기록을 추가·수정·삭제한다 */
export function StageLog({ deal, stages, onChange }) {
  const { userId, me, run } = useApp();
  const current = stageOf(deal);
  const notes = deal.stage_notes || [];
  const canWrite = !!userId && (deal.owner_id == null || deal.owner_id === userId || !!me?.is_admin);
  const [editing, setEditing] = useState(null); // 수정 중인 기록 id
  const [busy, setBusy] = useState(false);
  const [formKey, setFormKey] = useState(0);    // 추가한 뒤 입력란을 비우려고 바꾼다
  const groups = groupByStage(stages, current, notes, true);

  const save = async (fn, msg) => {
    setBusy(true);
    const ok = await run(fn, msg);
    setBusy(false);
    if (ok) { setEditing(null); setFormKey((k) => k + 1); await onChange(); }
  };
  const payload = (f) => ({ stage: f.stage, kind: f.kind, body: f.body.trim(), noted_on: f.noted_on });
  const remove = (n) => { if (window.confirm("이 기록을 삭제할까요?")) save(() => api.deleteStageNote(deal.id, n.id), "기록을 삭제했습니다"); };

  return (
    <section className="card" id="stage-log">
      <div className="card-head">
        <h3>추진 기록</h3>
        <span className="hint">단계별 의사결정·주요 사항 · {notes.length}건</span>
      </div>
      <div className="card-body">
        <p className="sn-hint">지금 단계는 <b>{stages.find((s) => s.id === current)?.name}</b>입니다. 단계는 대시보드 딜 맵(가치관점)에서 딜을 누르면 열리는 세부 패널에서 바꿉니다.</p>

        <ol className="sn-list full">
          {groups.map((g) => (
            <li key={g.id} className={`sn-stage ${g.state}`}>
              <div className="sn-head"><i /><b>{g.name}</b><span>{g.off ? "" : STATE_LABEL[g.state]}</span></div>
              {g.notes.length ? (
                <ul>
                  {g.notes.map((n) => (editing === n.id ? (
                    <li key={n.id}><NoteForm stages={stages} busy={busy} initial={{ id: n.id, stage: n.stage, kind: n.kind, noted_on: n.noted_on, body: n.body }}
                      onCancel={() => setEditing(null)} onSave={(f) => save(() => api.updateStageNote(deal.id, n.id, payload(f)), "기록을 고쳤습니다")} /></li>
                  ) : (
                    <NoteRow key={n.id} n={n} actions={canWrite && (
                      <span className="sn-actions">
                        <button type="button" className="btn ghost sm" onClick={() => setEditing(n.id)} aria-label="수정"><Icon name="edit" /></button>
                        <button type="button" className="btn ghost sm" onClick={() => remove(n)} aria-label="삭제"><Icon name="trash" /></button>
                      </span>
                    )} />
                  )))}
                </ul>
              ) : <p className="sn-empty">기록 없음</p>}
            </li>
          ))}
        </ol>

        {canWrite ? (
          <div className="sn-add">
            <h4>기록 추가</h4>
            <NoteForm key={formKey} stages={stages} busy={busy} initial={{ stage: current, kind: "note", noted_on: toYmd(new Date()), body: "" }}
              onSave={(f) => save(() => api.addStageNote(deal.id, payload(f)), "기록을 추가했습니다")} />
          </div>
        ) : (
          <p className="sn-hint">{userId ? "추진 기록은 딜 담당자와 관리자만 쓸 수 있습니다." : "기록을 쓰려면 오른쪽 위에서 담당자를 선택하세요(딜 담당자만 쓸 수 있습니다)."}</p>
        )}
      </div>
    </section>
  );
}
