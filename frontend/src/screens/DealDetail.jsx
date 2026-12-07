/* 딜 상세 — 상품 정보 · 육각형 지표(분류 평균 비교) · 등급 투표 · 추진 기록(단계별 의사결정·주요 사항) · Q&A · 첨부 · 유사 딜 */
import { useCallback, useEffect, useRef, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { useApp } from "../context.jsx";
import { api } from "../api.js";
import { GRADE_IDS, needPath, catName, consensus, fmtAgo, fmtDate, fmtSize, gradeDist, metricAverages, splitCases } from "../lib.js";
import { ChartCard, GradeSplitBar, Radar } from "../components/charts.jsx";
import { Avatar, Empty, Grade, Icon, Loading } from "../components/ui.jsx";
import { PlanView, SlidesButton } from "../components/Slides.jsx";
import { StageLog } from "../components/StageNotes.jsx";
import { PartnerOpinions } from "../components/Opinions.jsx";
import { DealDiffs } from "../components/Diffs.jsx";
import { DealRoutes } from "../components/Routes.jsx";
import { DealIssues } from "../components/Issues.jsx";
import { useArrowNav } from "../useArrowNav.js";
import { drop, load, peek, warm } from "../dealCache.js";

const RAIL_TOP = 76; // 위쪽 막대(68px) 바로 아래

export default function DealDetail() {
  const { id } = useParams();
  const { meta, deals, userId, me, run, reloadDeals } = useApp();
  const nav = useNavigate();
  const dealId = Number(id);
  /* deal = 지금 본문에 그려져 있는 딜. 주소의 딜(dealId)과 다를 수 있다 — 좌우 키로 넘기는 동안에는 다음 딜이 도착할 때까지
     이전 딜을 그대로 두어 화면이 비지 않게 한다(머리 부분만 목록 정보로 먼저 바꾼다). 받아 둔 것이 있으면 바로 바꾼다. */
  const [deal, setDeal] = useState(() => peek("deal", dealId));
  const [err, setErr] = useState(null);
  const want = useRef(dealId), shown = useRef(deal), seenUser = useRef(userId);
  /* 오른쪽 열 고정 위치 — 화면보다 낮으면 위쪽 막대 아래에 붙고, 화면보다 높으면 열의 아래 끝이 화면 아래에 닿을 때 붙는다
     (그래야 낮은 화면에서도 등급 투표 아래쪽이 잘리지 않는다). 열 높이나 창 크기가 바뀌면 다시 맞춘다 */
  const rail = useRef(null);
  useEffect(() => {
    const el = rail.current;
    if (!el) return undefined;
    const fit = () => { el.style.top = `${Math.min(RAIL_TOP, window.innerHeight - el.offsetHeight - 16)}px`; };
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(el);
    window.addEventListener("resize", fit);
    return () => { ro.disconnect(); window.removeEventListener("resize", fit); };
  });
  want.current = dealId; shown.current = deal;
  // 늦게 도착한 응답이 화면을 덮어쓰지 않게, 지금 주소의 딜일 때만 반영한다
  const show = useCallback((d) => { if (want.current === d.id) { setDeal(d); setErr(null); } }, []);
  useEffect(() => {
    const cached = peek("deal", dealId);
    if (seenUser.current !== userId) { seenUser.current = userId; setDeal(cached); } // 사람이 바뀌면 이전 사람 기준 화면을 남기지 않는다
    else if (cached) setDeal(cached);
    // 키를 누른 채 훑는 중(다른 딜이 떠 있고 받아 둔 것도 없음)에는 멈출 때까지 잠깐 기다렸다가 받는다 — 지나가는 딜을 다 받지 않게
    const wait = !cached && shown.current ? 140 : 0;
    const t = setTimeout(() => {
      load("deal", dealId, { fresh: true }).then(show).catch((e) => { if (want.current === dealId) setErr(e.message); });
    }, wait);
    return () => clearTimeout(t);
  }, [dealId, userId, show]);
  const refresh = async () => {
    drop(dealId);
    try { show(await load("deal", dealId, { fresh: true })); } catch (e) { setErr(e.message); }
    reloadDeals();
  };

  // 이전·다음 딜 — 딜 목록 순서(등록 순). 키보드 ← → 로도 넘긴다. 뒤로가기가 목록으로 바로 가도록 기록을 쌓지 않는다
  const ids = (deals || []).map((d) => d.id);
  const at = ids.indexOf(Number(id));
  const prevId = at > 0 ? ids[at - 1] : null, nextId = at >= 0 && at < ids.length - 1 ? ids[at + 1] : null;
  const goDeal = (to) => nav(`/deals/${to}`, { replace: true, state: { keepScroll: true } }); // 보던 위치(스크롤)를 유지 — Shell.jsx
  useArrowNav(prevId != null ? () => goDeal(prevId) : null, nextId != null ? () => goDeal(nextId) : null);
  // 앞뒤 딜을 미리 받아 둔다 — 가던 방향으로 2건, 반대쪽 1건
  const lastAt = useRef(at);
  useEffect(() => {
    if (!deal || deal.id !== dealId || at < 0) return;
    const dir = Math.sign(at - lastAt.current) || 1;
    lastAt.current = at;
    warm("deal", [ids[at + dir], ids[at + 2 * dir], ids[at - dir]]);
  }, [deal, dealId]); // eslint-disable-line react-hooks/exhaustive-deps

  if (err) return <div className="card"><Empty title="딜을 불러오지 못했습니다">{err}</Empty></div>;
  if (!deal || !meta || !deals) return <Loading />;

  // 담당자 권한 — 이 딜의 담당자이거나 관리자(관리자는 모든 딜에서 담당자와 같은 일을 할 수 있다. 딜의 담당자는 바뀌지 않는다)
  const isOwner = deal.owner_id === userId || !!me?.is_admin;
  // 넘기는 중(stale): 본문은 아직 이전 딜 — 머리 부분은 목록에 있는 정보로 먼저 바꾸고 본문은 흐리게 둔다
  const stale = deal.id !== dealId;
  const head = (stale && deals.find((d) => d.id === dealId)) || deal;
  const cg = consensus(head);
  const peers = deals.filter((d) => d.subcategory === deal.subcategory);
  const catPeers = deals.filter((d) => d.category === deal.category);
  const compare = peers.length > 1 ? { name: `${catName(meta, deal.category, deal.subcategory)} 평균`, list: peers } : { name: `${catName(meta, deal.category)} 평균`, list: catPeers };
  const series = [
    // 아카이브의 지표 평균 타일과 같은 규칙: 비교 기준인 평균은 항상 기본색(파랑)에 가늘고 흐리게(soft), 보고 있는 딜은 강조색
    { name: deal.name, values: deal.metrics, color: "var(--s2)" },
    { name: compare.name, values: metricAverages(meta, compare.list), color: "var(--s1)", soft: true },
  ];

  // 담당자 등급(A/B+/B/C)은 심사중일 때 다른 담당자 reveal_min명 이상이 투표해야 공개된다(아카이브 딜은 항상 공개). 6대 지표는 항상 공개.
  const hidden = head.self_hidden;

  const setStatus = async (status) => {
    if (await run(() => api.updateDeal(deal.id, { status }), status === "archived" ? "아카이브로 편입했습니다" : "심사중으로 되돌렸습니다")) refresh();
  };
  const remove = async () => {
    if (!confirm(`'${deal.name}' 딜을 삭제할까요? 투표·질문·첨부도 함께 삭제됩니다.`)) return;
    if (await run(() => api.deleteDeal(deal.id), "삭제했습니다")) { await reloadDeals(); nav("/deals"); }
  };

  return (
    <>
      <div className="detail-head">
        <div style={{ flex: 1, minWidth: 260 }}>
          <div className="path">
            <Link to="/deals">아카이브</Link><Icon name="chevron" width={12} />
            <Link to={`/deals?cat=${head.category}`}>{catName(meta, head.category)}</Link><Icon name="chevron" width={12} />
            <Link to={`/deals?cat=${head.category}&sub=${head.subcategory}`}>{catName(meta, head.category, head.subcategory)}</Link>
            {at >= 0 && (
              <span className="deal-nav" role="group" aria-label="이전·다음 딜">
                <button type="button" className="btn ghost sm" disabled={prevId == null} onClick={() => goDeal(prevId)} title="이전 딜 (←)" aria-label="이전 딜"><Icon name="back" width={14} /></button>
                <span>{at + 1} / {ids.length}</span>
                <button type="button" className="btn ghost sm" disabled={nextId == null} onClick={() => goDeal(nextId)} title="다음 딜 (→)" aria-label="다음 딜"><Icon name="chevron" width={14} /></button>
              </span>
            )}
          </div>
          <h1>{head.name}</h1>
          <div className="meta">
            {/* 담당자를 맨 앞에 크게 — 누구의 딜인지가 가장 먼저 읽히게 한다. '담당자' 글자는 표식 바깥 왼쪽, 표식 안은 썸네일 + 이름 */}
            <span className="owner-wrap"><small>담당자</small><span className="owner-tag"><Avatar name={head.owner_name} /><b>{head.owner_name || "미지정"}</b></span></span>
            {head.status === "review" && <span className="chip accent">심사중</span>}
            <span className="chip">심사일 {fmtDate(head.review_date)}</span>
            {needPath(meta, head) && <Link className="chip" to={`/deals?need=${needPath(meta, head).need.id}${needPath(meta, head).sub ? `&nsub=${needPath(meta, head).sub.id}` : ""}`} title="전략관점 — 같은 니즈의 딜 보기">{needPath(meta, head).text}</Link>}
            {head.region && <span className="chip">{head.region}</span>}
            {head.tags?.map((t) => <span key={t} className="chip">#{t}</span>)}
          </div>
        </div>
        <div className="grade-box card card-pad">
          <div className="gb"><Grade g={head.owner_grade} lg hidden={hidden} />최종 등급</div>
          <div className="gb"><Grade g={cg} lg />심사 등급</div>
          <div className="gb"><b style={{ fontSize: 22, color: "var(--txt)" }}>{head.vote_count}</b>투표</div>
        </div>
        <div className="actions" style={{ width: "100%", justifyContent: "flex-end", marginLeft: 0 }}>
          {/* 넘기는 중에는 누르지 못하게 — 버튼이 가리키는 딜과 화면의 딜이 다르다 */}
          {!stale && isOwner && (deal.status === "review"
            ? <button className="btn" onClick={() => setStatus("archived")}>아카이브로 편입</button>
            : <button className="btn" onClick={() => setStatus("review")}>심사중으로 되돌리기</button>)}
          <Link className="btn" to={`/deals/${dealId}/edit`}><Icon name="edit" />편집</Link>
          {!stale && isOwner && <button className="btn danger" onClick={remove}><Icon name="trash" />삭제</button>}
        </div>
      </div>

      {/* 본문 — 딜이 바뀌면 통째로 다시 만들어 입력 중이던 내용·펼친 상태가 다음 딜로 넘어가지 않게 한다 */}
      <div key={deal.id} className={stale ? "deal-body stale" : "deal-body"} aria-busy={stale}>
      <div className="grid g-main">
        <div className="grid" style={{ gap: 16, alignContent: "start" }}>
          <section className="card">
            <Sec title="상품 설명" body={deal.summary} />
            {deal.structure && <Sec title="구조 · 수익원" body={deal.structure} />}
            <div className="sec">
              <h4>국내외 사례</h4>
              {deal.cases ? (
                <div className="case-list">
                  {splitCases(deal.cases).map((c, i) => <div className="case" key={i}><span className="tag">{c.tag}</span><div className="body">{c.body}</div></div>)}
                </div>
              ) : <div className="body empty">미입력</div>}
            </div>
            <Sec title="리스크 · 검토사항" body={deal.risks} />
            <div className="sec">
              <h4>핵심 조건</h4>
              <div className="kv">
                <KV k="비히클" v={deal.vehicle} />
                <KV k="기대수익률" v={deal.target_return} /><KV k="투자기간·만기" v={deal.horizon} />
                <KV k="유동성·환매" v={deal.liquidity_terms} /><KV k="최소 투자금액" v={deal.min_ticket} />
              </div>
            </div>
            <Sec title="순위 선정 사유" body={deal.grade_reason} />
            <Sec title="검토 필요 사항 (Next)" body={deal.next_action} />
          </section>

          {deal.plan && (
            <section className="card">
              <div className="card-head">
                <h3>상품화 방안</h3><span className="hint">슬라이드 2쪽{deal.plan.label ? ` · ${deal.plan.label}` : ""}</span>
                <div className="right"><SlidesButton slides={deal.slides} name={deal.name} /></div>
              </div>
              <div className="card-body"><PlanView plan={deal.plan} /></div>
            </section>
          )}

          <DealRoutes deal={deal} onChange={refresh} />
          {meta.stages && <StageLog deal={deal} stages={meta.stages} onChange={refresh} />}
          {meta.issue_categories && <DealIssues deal={deal} />}
          <section className="card" id="deal-diffs">
            <div className="card-head"><h3>차별성</h3><span className="hint">이 딜이 다른 상품과 다른 점과 그 근거(링크 가능) · 담당자가 적고 Executive BI 에 나옵니다</span></div>
            <div className="card-body"><DealDiffs deal={deal} /></div>
          </section>
          <section className="card" id="partner-opinions">
            <div className="card-head"><h3>외부 파트너 의견</h3><span className="hint">심사 단계로 넘어간 딜에 대해 파트너사가 준 의견 · Executive BI 에 함께 나옵니다</span></div>
            <div className="card-body"><PartnerOpinions deal={deal} /></div>
          </section>
          <Files deal={deal} isOwner={isOwner} onChange={refresh} />
        </div>

        {/* 오른쪽 열(6대 지표 · 등급 투표 · Q&A)은 왼쪽 열을 내려 읽는 동안 화면에 붙어 따라온다.
            Q&A 가 길어져 화면보다 높아지면 열의 아래 끝이 화면 아래에 닿을 때 붙는다(위의 fit) */}
        <div className="grid detail-rail" ref={rail} style={{ gap: 16, alignContent: "start" }}>
          <ChartCard
            title="6대 지표"
            hint={deal.metrics_estimated ? "초기 추정치 — 편집에서 확정" : "1~5점"}
            right={deal.metrics_estimated && <span className="chip warn" title="시트 내용을 근거로 한 추정치입니다">추정치</span>}
            legend={series.map((s) => <span key={s.name}><i className="line" style={{ background: s.color, opacity: s.soft ? 0.5 : 1, height: s.soft ? 1.5 : undefined }} />{s.name}</span>)}
            table={{ columns: ["지표", "이 딜", compare.name], rows: meta.metrics.map((m) => [m.name, deal.metrics?.[m.id], series[1].values[m.id]?.toFixed(1)]) }}
          >
            <div className="detail-radar"><Radar metrics={meta.metrics} series={series} size={320} spread /></div>
          </ChartCard>
          <VotePanel deal={deal} onChange={refresh} />
          <QA deal={deal} isOwner={isOwner} onChange={refresh} />
        </div>
      </div>

      <section className="card mt-16">
        <div className="card-head"><h3>유사한 딜</h3><span className="hint">분류 · 6대 지표 거리 · 지역 · 비히클 기준</span></div>
        <div className="card-body">
          <div className="similar">
            {deal.similar.map((s) => {
              const d = deals.find((x) => x.id === s.id);
              if (!d) return null;
              return (
                <Link key={s.id} to={`/deals/${s.id}`} className="sim">
                  <div style={{ width: 56, flex: "none" }}>
                    <Radar metrics={meta.metrics} series={[{ name: d.name, values: d.metrics, color: "var(--s1)" }]} size={56} mini />
                  </div>
                  <div style={{ minWidth: 0, flex: 1 }}>
                    <div className="row"><div className="nm" style={{ flex: 1 }}>{d.name}</div><Grade g={consensus(d)} /></div>
                    <div className="muted" style={{ fontSize: 13 }}>{catName(meta, d.category, d.subcategory)} · 유사도 {Math.round(s.score * 100)}</div>
                    <div className="why">{s.reasons.map((r) => <span key={r} className="chip">{r}</span>)}</div>
                  </div>
                </Link>
              );
            })}
          </div>
        </div>
      </section>
      </div>
    </>
  );
}

const Sec = ({ title, body }) => (
  <div className="sec"><h4>{title}</h4><div className={`body ${body ? "" : "empty"}`}>{body || "미입력"}</div></div>
);
const KV = ({ k, v }) => <div><div className="k">{k}</div><div className="v">{v || <span className="muted">-</span>}</div></div>;

function VotePanel({ deal, onChange }) {
  const { userId, run } = useApp();
  const mine = deal.votes.find((v) => v.user_id === userId);
  const [grade, setGrade] = useState(mine?.grade || null);
  const [busy, setBusy] = useState(false);
  useEffect(() => { setGrade(mine?.grade || null); }, [mine?.grade, userId]);

  /* 등급을 누르면 바로 투표된다(저장 버튼 없음). 누른 등급을 먼저 표시하고, 실패하면 원래대로 되돌린다.
     의견 칸은 없앴다 — 예전에 남긴 의견이 있으면 등급을 바꿔도 지워지지 않게 그대로 다시 보낸다 */
  const pick = async (g) => {
    if (!userId || busy || g === grade) return;
    setBusy(true);
    setGrade(g);
    const ok = await run(() => api.vote(deal.id, g, mine?.comment || ""), mine ? "투표를 수정했습니다" : "투표했습니다");
    setBusy(false);
    if (ok) onChange(); else setGrade(mine?.grade || null);
  };
  const cancel = async () => { if (await run(() => api.unvote(deal.id), "투표를 취소했습니다")) onChange(); };

  return (
    <section className="card">
      <div className="card-head">
        <h3>등급 투표</h3><span className="hint">등급을 누르면 바로 반영 · 1인 1표</span>
        {mine && <div className="right"><button className="btn ghost sm" onClick={cancel} disabled={busy}>투표 취소</button></div>}
      </div>
      <div className="card-body">
        <div className="vote-grades" role="radiogroup" aria-label="등급 선택">
          {GRADE_IDS.map((g) => (
            <button key={g} role="radio" aria-checked={grade === g} className={grade === g ? "on" : ""} disabled={!userId} onClick={() => pick(g)}>{g}</button>
          ))}
        </div>
        {!userId && <p className="muted mt-8" style={{ fontSize: 13 }}>오른쪽 위에서 담당자를 선택하면 투표할 수 있습니다.</p>}

        <div className="mt-16"><GradeSplitBar dist={gradeDist(deal.votes.map((v) => v.grade))} /></div>

        <div className="mt-16">
          {deal.self_hidden && (
            <div className="voter">
              <Avatar name={deal.owner_name} />
              <div style={{ minWidth: 0 }}>
                <div className="row"><span className="who">{deal.owner_name}</span><span className="chip">담당자</span><Grade hidden /></div>
                <div className="c">다른 담당자 {deal.reveal_min}명 이상이 투표하면 공개됩니다 (현재 {deal.peer_votes}/{deal.reveal_min})</div>
              </div>
            </div>
          )}
          {!deal.self_hidden && deal.status === "review" && deal.owner_id === userId && deal.owner_grade && deal.peer_votes < deal.reveal_min && (
            <p className="muted" style={{ fontSize: 13, margin: "0 0 8px" }}>
              내 등급은 다른 담당자에게 아직 '?'로 보입니다 — {deal.reveal_min - deal.peer_votes}명 더 투표하면 공개 (현재 {deal.peer_votes}/{deal.reveal_min})
            </p>
          )}
          {/* 담당자 표는 항상 맨 위, 나머지는 최근 순 그대로 */}
          {[...deal.votes.filter((v) => v.user_id === deal.owner_id), ...deal.votes.filter((v) => v.user_id !== deal.owner_id)].map((v) => (
            <div className="voter" key={v.id}>
              <Avatar name={v.user_name} />
              <div style={{ minWidth: 0 }}>
                <div className="row"><span className="who">{v.user_name}</span>{v.user_id === deal.owner_id && <span className="chip">담당자</span>}<Grade g={v.grade} /></div>
                {v.comment && <div className="c">{v.comment}</div>}
              </div>
              <span className="when">{fmtAgo(v.updated_at)}</span>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}

function QA({ deal, isOwner, onChange }) {
  const { userId, run } = useApp();
  const [q, setQ] = useState("");
  const [replies, setReplies] = useState({});

  const ask = async (e) => {
    e.preventDefault();
    if (!q.trim()) return;
    if (await run(() => api.ask(deal.id, q), "질문을 남겼습니다")) { setQ(""); onChange(); }
  };
  const answer = async (qid) => {
    const body = replies[qid];
    if (!body?.trim()) return;
    if (await run(() => api.answer(qid, body), "답변을 등록했습니다")) { setReplies((r) => ({ ...r, [qid]: "" })); onChange(); }
  };
  const del = async (x) => {
    const msg = x.answers.length ? `질문을 삭제할까요? 달린 답변 ${x.answers.length}개도 함께 삭제됩니다.` : "질문을 삭제할까요?";
    if (confirm(msg) && await run(() => api.deleteQuestion(x.id), "삭제했습니다")) onChange();
  };
  const delAnswer = async (aid) => { if (confirm("답변을 삭제할까요?") && await run(() => api.deleteAnswer(aid), "삭제했습니다")) onChange(); };

  // 수정 중인 글 — { type: "q" | "a", id, body }. 작성자 본인만 수정·삭제 가능
  const [editing, setEditing] = useState(null);
  const isEditing = (type, id) => editing?.type === type && editing.id === id;
  const saveEdit = async () => {
    if (!editing?.body.trim()) return;
    const call = editing.type === "q" ? () => api.editQuestion(editing.id, editing.body) : () => api.editAnswer(editing.id, editing.body);
    if (await run(call, "수정했습니다")) { setEditing(null); onChange(); }
  };
  const editor = (label) => (
    <div className="qa-edit">
      <textarea rows={2} autoFocus value={editing.body} aria-label={label}
        onChange={(e) => setEditing((x) => ({ ...x, body: e.target.value }))}
        onKeyDown={(e) => { if (e.key === "Escape") setEditing(null); }} />
      <div className="row" style={{ justifyContent: "flex-end", gap: 6 }}>
        <button type="button" className="btn ghost sm" onClick={() => setEditing(null)}>취소</button>
        <button type="button" className="btn primary sm" onClick={saveEdit} disabled={!editing.body.trim()}>저장</button>
      </div>
    </div>
  );
  const tools = (type, item, onDelete) => item.user_id === userId && !isEditing(type, item.id) && (
    <span className="qa-tools">
      <button className="btn ghost sm" onClick={() => setEditing({ type, id: item.id, body: item.body })}>수정</button>
      <button className="btn ghost sm" onClick={onDelete}>삭제</button>
    </span>
  );

  return (
    <section className="card" id="qa">
      <div className="card-head"><h3>Q&amp;A</h3><span className="hint">누구나 질문 · {deal.owner_name}님(담당자)이 답변</span></div>
      <div className="card-body">
        <form onSubmit={ask} className="row" style={{ alignItems: "flex-start" }}>
          <textarea rows={2} style={{ flex: 1 }} placeholder="이 딜에 대해 궁금한 점을 남겨 주세요" value={q} onChange={(e) => setQ(e.target.value)} aria-label="질문" />
          <button className="btn primary" disabled={!userId || !q.trim()}>질문</button>
        </form>
        <div className="qa mt-16">
          {deal.questions.length === 0 && <Empty title="아직 질문이 없습니다" />}
          {deal.questions.map((x) => (
            <div className="q" key={x.id}>
              <div className="q-head"><span className="who">{x.user_name}</span><span>{fmtAgo(x.created_at)}</span>
                {x.edited_at && <span title={`${fmtAgo(x.edited_at)} 수정`}>(수정됨)</span>}
                {x.answers.length === 0 && <span className="chip warn">답변 대기</span>}
                {tools("q", x, () => del(x))}
              </div>
              {isEditing("q", x.id) ? editor("질문 수정") : <div className="q-body">{x.body}</div>}
              {x.answers.map((a) => (
                <div className="a" key={a.id}>
                  <div className="q-head"><span className="who">{a.user_name}</span><span>{fmtAgo(a.created_at)}</span>
                    {a.edited_at && <span title={`${fmtAgo(a.edited_at)} 수정`}>(수정됨)</span>}
                    {tools("a", a, () => delAnswer(a.id))}
                  </div>
                  {isEditing("a", a.id) ? editor("답변 수정") : <div className="q-body">{a.body}</div>}
                </div>
              ))}
              {isOwner && (
                <div className="reply">
                  <textarea rows={1} placeholder="답변 작성" value={replies[x.id] || ""} onChange={(e) => setReplies((r) => ({ ...r, [x.id]: e.target.value }))} aria-label="답변" />
                  <button className="btn sm" onClick={() => answer(x.id)} disabled={!replies[x.id]?.trim()}>답변</button>
                </div>
              )}
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}

function Files({ deal, isOwner, onChange }) {
  const { userId, run } = useApp();
  const input = useRef(null);
  const [over, setOver] = useState(false);
  const send = async (files) => {
    if (!files?.length) return;
    if (await run(() => api.upload(deal.id, [...files]), `${files.length}개 파일을 올렸습니다`)) onChange();
  };
  const del = async (f) => { if (confirm(`${f.filename} 파일을 삭제할까요?`) && await run(() => api.deleteFile(f.id), "삭제했습니다")) onChange(); };
  return (
    <section className="card">
      <div className="card-head"><h3>첨부 자료</h3><span className="hint">IM · 티저 · 검토 메모 등 (파일당 15MB)</span></div>
      <div className="card-body">
        <div className="files">
          {deal.attachments.map((f) => (
            <div className="file" key={f.id}>
              <Icon name="file" width={18} />
              <a className="fn" href={api.fileUrl(f.id)} download>{f.filename}</a>
              <span className="fs">{fmtSize(f.size)} · {f.user_name} · {fmtDate(f.created_at)}</span>
              {(f.user_id === userId || isOwner) && <button className="btn ghost sm" onClick={() => del(f)} aria-label="삭제"><Icon name="trash" /></button>}
            </div>
          ))}
        </div>
        <div
          className={`dropzone mt-8 ${over ? "over" : ""}`}
          role="button" tabIndex={0}
          onClick={() => input.current?.click()}
          onKeyDown={(e) => e.key === "Enter" && input.current?.click()}
          onDragOver={(e) => { e.preventDefault(); setOver(true); }}
          onDragLeave={() => setOver(false)}
          onDrop={(e) => { e.preventDefault(); setOver(false); send(e.dataTransfer.files); }}
        >
          <Icon name="clip" width={16} style={{ verticalAlign: "-3px" }} /> 파일을 끌어다 놓거나 클릭해서 업로드
        </div>
        <input ref={input} type="file" multiple hidden onChange={(e) => { send(e.target.files); e.target.value = ""; }} />
      </div>
    </section>
  );
}
