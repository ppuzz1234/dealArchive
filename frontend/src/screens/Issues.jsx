/* 이슈 보고 — 선정 이후(선정 · 구조화 · 출시) 딜마다, 그 딜의 담당자가 경영진에게 올릴 이슈를 쓰고 관리한다.
   딜 묶음 안에 그 딜의 이슈가 주제(내부업무 · 대관 · 예산 · 계열사 · 인사조직 · 규제)와 함께 놓인다. 같은 일을 딜 상세에서도 할 수 있다.
   여기서 쓴 이슈가 Executive BI 의 '이슈 · 일정' 뷰에 딜별로 나온다. 경영진의 판단(진행 · 재검토 + 코멘트)은 여기서는 보기만 하고, 담당자는 답글을 단다. */
import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { useApp } from "../context.jsx";
import { api } from "../api.js";
import { stageOf } from "../lib.js";
import { IssueForm, IssueItem, canWriteIssue, issueDeal } from "../components/Issues.jsx";
import { Empty, Loading } from "../components/ui.jsx";

export default function Issues() {
  const { meta, deals, me, userId } = useApp();
  const [issues, setIssues] = useState(null); // null 불러오는 중 · false 실패
  const reload = useCallback(() => api.issues().then(setIssues).catch(() => setIssues((x) => x || false)), []);
  useEffect(() => { reload(); }, [reload]);
  const [cat, setCat] = useState("");
  const [mine, setMine] = useState(false);
  const [showDone, setShowDone] = useState(false);
  const [form, setForm] = useState(null); // { issue?, deal? }

  if (!meta || !deals || issues === null) return <Loading />;
  const cats = meta.issue_categories || [];
  const shown = (issues || []).filter((i) => showDone || i.status !== "done");
  // 딜 묶음 — 선정 이후 딜 전부 + (단계가 바뀌었더라도) 이슈가 남아 있는 딜. '내 딜만'이면 내가 담당하는 딜만
  const scope = deals.filter((d) => issueDeal(d) || shown.some((i) => i.deal_id === d.id)).filter((d) => !mine || d.owner_id === userId)
    .map((d) => ({ d, all: shown.filter((i) => i.deal_id === d.id) }));
  // 주제 단추의 건수는 주제를 고르기 전 범위(scope)에서 센다 — 고른 주제로 걸러 낸 묶음에서 세면 다른 주제의 숫자가 줄거나 사라진다
  const inGroups = scope.flatMap((g) => g.all);
  const groups = scope.map((g) => ({ ...g, list: g.all.filter((i) => !cat || i.category === cat) }))
    .filter((g) => !cat || g.list.length).sort((a, b) => b.all.length - a.all.length);
  const orphans = shown.filter((i) => !i.deal_id && (!cat || i.category === cat)); // 딜이 지워져 남은 이슈
  const stageName = (d) => meta.stages?.find((s) => s.id === stageOf(d))?.name || "";
  const edit = (issue) => setForm({ issue });

  return (
    <>
      <div className="page-head">
        <div>
          <h1>이슈 보고</h1>
          <p className="sub">선정된 딜마다 경영진께 올릴 이슈를 적습니다. 그 딜의 담당자가 쓰고, Executive BI 의 '이슈 · 일정'에 딜별로 나옵니다. 경영진의 판단(진행 · 재검토)과 코멘트가 이슈마다 쌓이고, 담당자는 답글을 답니다.</p>
        </div>
      </div>

      <div className="filters isu-filters">
        <div className="seg" role="tablist" aria-label="주제">
          <button type="button" role="tab" aria-selected={!cat} className={!cat ? "on" : ""} onClick={() => setCat("")}>전체 {inGroups.length}</button>
          {cats.map((c) => { const n = inGroups.filter((i) => i.category === c.id).length; return <button key={c.id} type="button" role="tab" aria-selected={cat === c.id} className={cat === c.id ? "on" : ""} onClick={() => setCat(c.id)}>{c.name}{n ? ` ${n}` : ""}</button>; })}
        </div>
        <label className="isu-opt"><input type="checkbox" checked={mine} onChange={(e) => setMine(e.target.checked)} />내 딜만</label>
        <label className="isu-opt"><input type="checkbox" checked={showDone} onChange={(e) => setShowDone(e.target.checked)} />완료 포함</label>
      </div>

      {issues === false ? <div className="card"><Empty title="이슈를 불러오지 못했습니다">API 서버를 최신 버전으로 다시 시작해 주세요</Empty></div>
        : groups.length === 0 && orphans.length === 0 ? <div className="card"><Empty title={cat ? "이 주제의 이슈가 없습니다" : mine ? "내가 담당하는 선정된 딜이 없습니다" : "선정된 딜이 없습니다"}>이슈는 선정 이후 단계의 딜에 올립니다. 단계는 대시보드 딜 맵(가치관점)에서 딜을 누르면 열리는 세부 패널에서 지정합니다.</Empty></div> : (
          <div className="isu-groups">
            {groups.map(({ d, list }) => (
              <section key={d.id} className="card isu-group">
                <header>
                  <span className="chip">{stageName(d)}</span>
                  <h3><Link to={`/deals/${d.id}`}>{d.name}</Link></h3>
                  <span className="muted">담당 {d.owner_name || "미지정"} · 이슈 {list.length}건</span>
                  {issueDeal(d) && canWriteIssue(d, me) && <button type="button" className="btn dark sm" onClick={() => setForm({ deal: d })}>+ 이슈 작성</button>}
                </header>
                {list.length === 0 ? <p className="bi-note">아직 올린 이슈가 없습니다{canWriteIssue(d, me) ? "" : " · 이 딜의 담당자가 올릴 수 있습니다"}</p>
                  : <div className="isu-list">{list.map((i) => <IssueItem key={i.id} issue={i} onChange={reload} onEdit={edit} />)}</div>}
              </section>
            ))}
            {orphans.length > 0 && (
              <section className="card isu-group">
                <header><h3>딜이 지워진 이슈</h3><span className="muted">{orphans.length}건</span></header>
                <div className="isu-list">{orphans.map((i) => <IssueItem key={i.id} issue={i} onChange={reload} onEdit={edit} />)}</div>
              </section>
            )}
          </div>
        )}

      {form && <IssueForm issue={form.issue} deal={form.deal} onClose={() => setForm(null)} onSaved={() => { setForm(null); reload(); }} />}
    </>
  );
}
