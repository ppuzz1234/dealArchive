/* 심사 보드 — 신규 등록(심사중) 딜의 투표 진행 · 내 투표 대기 · 미답변 질문 */
import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useApp } from "../context.jsx";
import { catName, fmtDate } from "../lib.js";
import { Empty, Grade, Icon, Loading } from "../components/ui.jsx";

export default function Review() {
  const { meta, deals, users, userId } = useApp();
  const nav = useNavigate();
  const [tab, setTab] = useState("all");
  if (!meta || !deals) return <Loading />;

  const review = deals.filter((d) => d.status === "review");
  const tabs = {
    all: { name: "전체", list: review },
    pending: { name: "내 투표 대기", list: review.filter((d) => userId && !d.my_grade) },
    mine: { name: "내가 올린 딜", list: review.filter((d) => d.owner_id === userId) },
    open: { name: "내 딜 미답변 질문", list: deals.filter((d) => d.open_questions > 0 && (d.owner_id === userId || !userId)) },
  };
  const list = [...tabs[tab].list].sort((a, b) => new Date(b.created_at) - new Date(a.created_at));
  const voters = Math.max(1, users.length);

  return (
    <>
      <div className="page-head">
        <div>
          <h1>심사 보드</h1>
          <p className="sub">담당자가 등록한 신규 딜에 A · B+ · B · C로 투표하고, 궁금한 점은 Q&amp;A로 남깁니다</p>
        </div>
        <div className="actions"><Link to="/new" className="btn primary">+ 상품 등록</Link></div>
      </div>

      <div className="seg mb-16" role="tablist">
        {Object.entries(tabs).map(([k, t]) => (
          <button key={k} role="tab" aria-selected={tab === k} className={tab === k ? "on" : ""} onClick={() => setTab(k)}>
            {t.name} <span className="muted">{t.list.length}</span>
          </button>
        ))}
      </div>

      <section className="card">
        <div className="rv-row head">
          <div>딜</div><div>최종 등급</div><div>투표 진행</div><div>내 투표</div>
        </div>
        {list.length === 0 && (
          <Empty title={tab === "pending" ? "투표할 딜이 없습니다" : tab === "open" ? "답변 대기 중인 질문이 없습니다" : "심사중인 딜이 없습니다"}>
            {tab === "all" && <>새로 검토한 딜을 <Link to="/new" style={{ color: "var(--accent-ink)" }}>등록</Link>해 보세요</>}
          </Empty>
        )}
        {list.map((d) => (
          <div key={d.id} className={`rv-row ${userId && !d.my_grade && d.status === "review" ? "todo" : ""}`} style={{ cursor: "pointer" }} onClick={() => nav(`/deals/${d.id}${tab === "open" ? "#qa" : ""}`)}>
            <div style={{ minWidth: 0 }}>
              <div style={{ fontWeight: 700 }} className="ellipsis">{d.name}</div>
              <div className="muted" style={{ fontSize: 13 }}>{catName(meta, d.category)} › {catName(meta, d.category, d.subcategory)} · {d.owner_name} · {fmtDate(d.created_at)}</div>
            </div>
            <div><Grade g={d.owner_grade} hidden={d.self_hidden} /></div>
            <div>
              <div className="muted" style={{ fontSize: 13, marginBottom: 4 }}>{d.vote_count} / {voters}명</div>
              <div style={{ height: 8, borderRadius: 99, background: "color-mix(in srgb, var(--s1) 18%, var(--panel-2))" }}
                role="meter" aria-valuemin={0} aria-valuemax={voters} aria-valuenow={d.vote_count} aria-label="투표 진행">
                <div style={{ height: 8, borderRadius: 99, background: "var(--s1)", width: `${Math.min(100, (d.vote_count / voters) * 100)}%` }} />
              </div>
            </div>
            {/* 내 투표 — 했으면 내 등급을 크게, 아직이면 강조색 테두리의 '투표하기' 단추 하나(딜 상세의 등급 투표로 간다) */}
            <div className="rv-mine">
              {d.my_grade ? <><Grade g={d.my_grade} lg title="내 투표" /><span className="done">투표 완료</span></>
                : d.status !== "review" ? <span className="muted">-</span>
                : userId ? <button type="button" className="rv-vote" onClick={(e) => { e.stopPropagation(); nav(`/deals/${d.id}`); }}>투표하기<Icon name="chevron" /></button>
                : <span className="muted" title="오른쪽 위에서 담당자를 선택하면 투표할 수 있습니다">담당자 선택 후 투표</span>}
            </div>
          </div>
        ))}
      </section>
    </>
  );
}
