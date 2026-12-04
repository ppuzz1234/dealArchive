/* 추진 방식 — 오리지널 · 파트너 · 큐레이션. 모든 딜이 셋을 다 갖고 시작하고, 진행하면서 방식마다 상태를 바꿔 좁혀 간다
   (검토 중 · 유력 · 제외 · 확정). 단계와는 묶지 않는다. 서버: routes/routes.js · 표 deal_routes / deal_route_log.
   RouteMarks: 목록 · 표에 쓰는 작은 표시(세 방식의 상태를 한눈에) · DealRoutes: 딜 상세의 관리 카드. */
import { useCallback, useEffect, useState } from "react";
import { useApp } from "../context.jsx";
import { api } from "../api.js";
import { fmtDate, routeStatus } from "../lib.js";

const statusName = (meta, id) => meta.route_statuses?.find((s) => s.id === id)?.name || id;

export function RouteMarks({ deal }) {
  const { meta } = useApp();
  if (!meta?.routes) return null;
  return (
    <span className="rt-marks">
      {meta.routes.map((r) => { const st = routeStatus(deal, r.id); return <span key={r.id} className={`rt-mark ${st}`} title={`${r.name} · ${statusName(meta, st)}`}>{r.name}</span>; })}
    </span>
  );
}

export function DealRoutes({ deal, onChange }) {
  const { meta, userId, me, run, reloadDeals } = useApp();
  const [data, setData] = useState(null);   // { routes, log } · null 불러오는 중 · false 실패
  const [edit, setEdit] = useState(null);   // { route, status, reason } — 바꾸려고 고른 것
  const [busy, setBusy] = useState(false);
  const reload = useCallback(() => api.routes(deal.id).then(setData).catch(() => setData((x) => x || false)), [deal.id]);
  useEffect(() => { setData(null); setEdit(null); reload(); }, [reload]);
  if (!meta?.routes) return null;
  const canWrite = !!userId && (deal.owner_id === userId || !!me?.is_admin);
  const needReason = (st) => !!meta.route_statuses.find((s) => s.id === st)?.reason;
  const routeName = (id) => meta.routes.find((r) => r.id === id)?.name || id;
  const save = async () => {
    const reason = edit.reason.trim();
    setBusy(true);
    const ok = await run(() => api.setRoute(deal.id, edit.route, { status: edit.status, reason }), `추진 방식을 바꿨습니다 — ${routeName(edit.route)}: ${statusName(meta, edit.status)}`);
    setBusy(false);
    if (ok) { setEdit(null); await reload(); await reloadDeals(); if (onChange) await onChange(); }
  };
  const rows = data ? data.routes : meta.routes.map((r) => ({ route: r.id, status: routeStatus(deal, r.id) }));
  const chosen = rows.find((x) => x.status === "chosen");
  const alive = rows.filter((x) => x.status !== "dropped").length;
  // 예전 글 칸의 값 — 데이터로 옮기지 못한 것(잡화점 · 무역상 등)만 참고로 보여 준다
  const old = (deal.sourcing_model || "").trim();
  const oldMoved = /^(original|오리지널|partner|파트너|curation|큐레이션)$/i.test(old);

  return (
    <section className="card" id="deal-routes">
      <div className="card-head">
        <h3>추진 방식</h3>
        <span className="hint">{chosen ? `${routeName(chosen.route)} 방식으로 확정` : `${alive}가지 방식을 열어 두고 있습니다`} · 단계와 관계없이 언제든 바꿉니다</span>
      </div>
      <div className="card-body">
        <div className="rt-grid">
          {rows.map((x) => {
            const r = meta.routes.find((m) => m.id === x.route), editing = edit?.route === x.route;
            return (
              <div key={x.route} className={`rt-tile ${x.status}`}>
                <div className="rt-top"><b title={r.desc}>{r.name}</b><span className={`rt-state ${x.status}`}>{statusName(meta, x.status)}</span></div>
                {x.reason ? <p className="rt-reason">{x.reason}</p> : <p className="rt-reason none">{x.status === "open" ? "아직 판단하지 않았습니다" : "적어 둔 사유가 없습니다"}</p>}
                {x.updated_at && <div className="rt-by">{x.user_name ? `${x.user_name} · ` : ""}{fmtDate(x.updated_at)}</div>}
                {canWrite && !editing && (
                  <div className="rt-set" role="group" aria-label={`${r.name} 상태 바꾸기`}>
                    {meta.route_statuses.map((s) => (
                      <button type="button" key={s.id} className={x.status === s.id ? "on" : ""} aria-pressed={x.status === s.id}
                        onClick={() => setEdit({ route: x.route, status: s.id, reason: x.status === s.id ? x.reason || "" : "" })}>{s.name}</button>
                    ))}
                  </div>
                )}
                {editing && (
                  <form className="rt-form" onSubmit={(e) => { e.preventDefault(); if (!busy && (!needReason(edit.status) || edit.reason.trim())) save(); }}>
                    <div className="rt-to">→ <b>{statusName(meta, edit.status)}</b></div>
                    <textarea autoFocus rows={2} maxLength={500} value={edit.reason} onChange={(e) => setEdit((v) => ({ ...v, reason: e.target.value }))}
                      placeholder={needReason(edit.status) ? "사유(필수) — 왜 이렇게 판단했는지" : "사유(선택)"} aria-label="사유" />
                    <div className="row" style={{ justifyContent: "flex-end" }}>
                      <button type="button" className="btn ghost sm" onClick={() => setEdit(null)}>취소</button>
                      <button type="submit" className="btn dark sm" disabled={busy || (needReason(edit.status) && !edit.reason.trim())}>저장</button>
                    </div>
                  </form>
                )}
              </div>
            );
          })}
        </div>
        {data === false && <p className="bi-note">추진 방식의 사유 · 이력을 불러오지 못했습니다.</p>}
        {old && !oldMoved && <p className="bi-note">예전 '소싱 모델' 입력: <b>{old}</b> — 어느 방식인지 정해지지 않아 옮기지 않았습니다.</p>}
        {!canWrite && <p className="bi-note">{userId ? "추진 방식은 딜 담당자와 관리자만 바꿀 수 있습니다." : "바꾸려면 오른쪽 위에서 담당자를 선택하세요(딜 담당자만 바꿀 수 있습니다)."}</p>}
        {data?.log?.length > 0 && (
          <details className="rt-log">
            <summary>변경 이력 {data.log.length}건</summary>
            <ul>
              {data.log.map((l) => (
                <li key={l.id}>
                  <time>{fmtDate(l.created_at)}</time>
                  <span><b>{routeName(l.route)}</b> {statusName(meta, l.from_status || "open")} → <b>{statusName(meta, l.to_status)}</b>{l.reason ? ` — ${l.reason}` : ""}{l.user_name ? <i> {l.user_name}</i> : null}</span>
                </li>
              ))}
            </ul>
          </details>
        )}
      </div>
    </section>
  );
}
