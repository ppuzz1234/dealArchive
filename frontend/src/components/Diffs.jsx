/* 딜의 차별성 — 담당자가 딜마다 적는 차별점 · 근거 · 근거 링크. 번호가 붙은 목록으로 보인다.
   readOnly 면 목록만(Executive BI 딜 시트). 아니면 그 딜의 담당자 · 관리자에게 추가 · 고치기 · 지우기가 나온다(딜 상세). 서버: routes/diffs.js */
import { useCallback, useEffect, useState } from "react";
import { useApp } from "../context.jsx";
import { api } from "../api.js";
import { LinkChip, toUrl } from "./Issues.jsx";
import { Icon } from "./ui.jsx";

const EMPTY = { point: "", basis: "", url: "" };

export function DealDiffs({ deal, readOnly = false }) {
  const { me, userId, run, toast } = useApp();
  const [list, setList] = useState(null);
  const reload = useCallback(() => api.diffs(deal.id).then(setList).catch(() => setList((x) => x || false)), [deal.id]);
  useEffect(() => { setList(null); reload(); }, [reload]);
  const [form, setForm] = useState(null); // null 닫힘 · { id?, point, basis, url }
  const [busy, setBusy] = useState(false);
  useEffect(() => { setForm(null); }, [deal.id]);
  const can = !readOnly && !!me && (deal.owner_id === userId || !!me.is_admin);
  const set = (k) => (e) => setForm((x) => ({ ...x, [k]: e.target.value }));
  const save = async (e) => {
    e.preventDefault();
    if (!form.point.trim() || busy) return;
    const url = form.url.trim() ? toUrl(form.url) : "";
    if (url === null) { toast("근거 링크 주소를 확인해 주세요", "error"); return; }
    setBusy(true);
    const data = { point: form.point.trim(), basis: form.basis.trim(), url };
    if (await run(() => (form.id ? api.updateDiff(form.id, data) : api.addDiff(deal.id, data)), form.id ? "고쳤습니다" : "차별성을 적었습니다")) { setForm(null); await reload(); }
    setBusy(false);
  };
  const remove = async (d) => { if (window.confirm(`'${d.point}' 항목을 지울까요?`) && await run(() => api.deleteDiff(d.id), "지웠습니다")) reload(); };
  return (
    <div className="df">
      {list === null ? <p className="bi-note">불러오는 중…</p> : list === false ? <p className="bi-note">차별성을 불러오지 못했습니다. API 서버를 최신 버전으로 다시 시작해 주세요.</p>
        : list.length === 0 ? <p className="bi-note">{readOnly ? "담당자가 아직 차별성을 적지 않았습니다 · 딜 상세에서 입력합니다" : "아직 적은 차별성이 없습니다"}</p> : (
          <ol className="df-list">
            {list.map((d, i) => (
              <li key={d.id}>
                <i>{i + 1}</i>
                <div>
                  <b>{d.point}</b>
                  {d.basis && <p>{d.basis}</p>}
                  {d.url && <div className="df-src"><span>근거</span><LinkChip url={d.url} /></div>}
                </div>
                {can && (
                  <span className="df-acts">
                    <button type="button" className="btn ghost sm" onClick={() => setForm({ id: d.id, point: d.point, basis: d.basis || "", url: d.url || "" })} aria-label="고치기" title="고치기"><Icon name="edit" width={15} /></button>
                    <button type="button" className="btn ghost sm" onClick={() => remove(d)} aria-label="지우기" title="지우기"><Icon name="trash" width={15} /></button>
                  </span>
                )}
              </li>
            ))}
          </ol>
        )}
      {can && !form && <button type="button" className="btn sm" onClick={() => setForm({ ...EMPTY })}>+ 차별성 추가</button>}
      {can && form && (
        <form className="op-form" onSubmit={save}>
          <div className="op-row"><input autoFocus value={form.point} onChange={set("point")} maxLength={120} placeholder="차별점 — 한 줄로 (예: 국내 최초 버퍼형 구조)" aria-label="차별점" /></div>
          <textarea rows={2} value={form.basis} onChange={set("basis")} maxLength={1000} placeholder="근거 — 왜 그런지, 비교 대상 · 수치 (선택)" aria-label="근거" />
          <div className="op-row"><input value={form.url} onChange={set("url")} placeholder="근거 링크 https:// (선택)" aria-label="근거 링크" inputMode="url" /></div>
          <div className="op-acts"><button type="button" className="btn ghost" onClick={() => setForm(null)}>취소</button><button type="submit" className="btn dark" disabled={!form.point.trim() || busy}>{form.id ? "저장" : "등록"}</button></div>
        </form>
      )}
    </div>
  );
}
