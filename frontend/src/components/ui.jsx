/* 공용 UI — 아이콘 · 등급 배지 · 딜 카드 · 모달 · 빈 상태 */
import { useEffect } from "react";
import { Link } from "react-router-dom";
import { useApp } from "../context.jsx";
import { catName, consensus, gradeClass, fmtDate, initials } from "../lib.js";
import { Radar } from "./charts.jsx";
import {
  CalendarCheck, CaretDown, ChartScatter, GearSix, X, CaretLeft, CaretRight, Check, ChartPieSlice, ChatCircleText, FileText, Gavel, Handshake, IdentificationBadge,
  LinkSimple, List, MagnifyingGlass, Moon, Newspaper, Paperclip, PencilSimple, Sun, Trash, Vault, ArrowsIn, ArrowsOut, PresentationChart,
  CalendarBlank,
  DotsSixVertical,
} from "@phosphor-icons/react";

/* 아이콘 — Phosphor. 화면 코드는 이름으로만 쓰고, 어떤 그림인지는 여기서만 정한다.
   메뉴 아이콘은 딜/금융 성격의 세트(원형 차트 · 금고 · 의사봉 · 악수 · 신문 · 사원증 · 달력 체크). */
const ICONS = {
  dash: ChartPieSlice, bi: ChartScatter, close: X, archive: Vault, vote: Gavel, plus: Handshake, globe: Newspaper, users: IdentificationBadge, cal: CalendarCheck, date: CalendarBlank,
  search: MagnifyingGlass, menu: List, chevron: CaretRight, back: CaretLeft, down: CaretDown, check: Check, edit: PencilSimple, trash: Trash,
  file: FileText, sun: Sun, moon: Moon, link: LinkSimple, msg: ChatCircleText, clip: Paperclip, gear: GearSix,
  exec: PresentationChart, expand: ArrowsOut, shrink: ArrowsIn, grip: DotsSixVertical,
};

/* width: 한 변 크기(px). weight: regular | fill | bold … (선택된 메뉴는 fill) */
export const Icon = ({ name, width = 18, weight = "regular", ...p }) => {
  const Cmp = ICONS[name];
  return Cmp ? <Cmp size={width} weight={weight} aria-hidden="true" {...p} /> : null;
};

/* hidden: 아직 공개되지 않은 담당자 자가 등급 — '?' 로 표시 */
export const Grade = ({ g, lg, title, hidden }) => (
  <span className={`grade ${gradeClass(hidden ? null : g)} ${lg ? "lg" : ""}`}
    title={hidden ? "다른 담당자 3명 이상이 투표하면 공개됩니다" : title}
    aria-label={hidden ? "비공개" : undefined}>{hidden ? "?" : g || "TBD"}</span>
);

/* 담당자 표식 — 썸네일을 올린 사람은 사진, 아니면 이름 끝 두 글자. 이름으로 담당자 목록에서 사진을 찾는다 */
export function Avatar({ name }) {
  const src = useApp()?.users?.find((u) => u.name === name)?.avatar;
  return <span className={`avatar ${src ? "has-img" : ""}`} aria-hidden="true">{src ? <img src={src} alt="" /> : initials(name)}</span>;
}

export function DealCard({ deal }) {
  const { meta } = useApp();
  const cg = consensus(deal);
  return (
    <Link to={`/deals/${deal.id}`} className="card deal-card">
      <div className="top">
        <div style={{ flex: 1, minWidth: 0 }}>
          <div className="path">{catName(meta, deal.category)} › {catName(meta, deal.category, deal.subcategory)}</div>
          <h4>{deal.name}</h4>
        </div>
        <div style={{ width: 62, flex: "none" }}>
          <Radar metrics={meta.metrics} series={[{ name: deal.name, values: deal.metrics, color: "var(--s1)" }]} size={62} mini />
        </div>
      </div>
      <p className="desc">{deal.summary}</p>
      <div className="foot">
        <span className="row" style={{ gap: 5 }}><span className={`status-dot ${deal.status}`} />{deal.status === "review" ? "심사중" : "아카이브"}</span>
        <span>· {deal.owner_name}</span>
        {deal.region && <span>· {deal.region}</span>}
        <span className="r">
          {deal.open_questions > 0 && <span className="chip warn" title="미답변 질문">Q {deal.open_questions}</span>}
          <span className="muted">{deal.vote_count}표</span>
          <Grade g={cg} title="심사 등급(투표 평균)" />
        </span>
      </div>
    </Link>
  );
}

/* 가로형 딜 행 — 넓은 목록에서 한 줄에 딜 하나: 지표 육각형 · 이름/요약 · 담당자/지역/비히클 · 상태/투표 · 담당자 등급.
   담당자 등급은 공개 규칙(다른 담당자 3명 이상 투표)을 따르며, 공개 전에는 '?' 로 보인다 */
/* grip: 줄 맨 왼쪽에 끼울 것(아카이브 '중요도' 보기의 끌기 손잡이). top: 중요도 5위 이내 — 주황 테두리 */
export function DealRow({ deal, grip, top }) {
  const { meta } = useApp();
  const fact = (label, v, cls = "") => (
    <div className={`fact ${cls}`}><small>{label}</small><span className="ellipsis" title={v || undefined}>{v || "-"}</span></div>
  );
  return (
    <Link to={`/deals/${deal.id}`} className={`card deal-row ${grip ? "has-grip" : ""} ${top ? "top" : ""}`} title={top ? "중요도 5위 이내" : undefined} draggable={grip ? false : undefined}>
      {grip}
      <div className="radar">
        <Radar metrics={meta.metrics} series={[{ name: deal.name, values: deal.metrics, color: "var(--s1)" }]} size={64} mini />
      </div>
      <div className="main">
        <div className="path">{catName(meta, deal.category)} › {catName(meta, deal.category, deal.subcategory)}</div>
        {/* 추진 방식(222번) — 유력 · 확정으로 좁혀진 방식만 이름 옆에. 글자는 방식 이름뿐이고 유력 = 테두리, 확정 = 채움 */}
        <div className="name-line">
          <h4 className="ellipsis">{deal.name}</h4>
          {(meta.routes || []).map((r) => [r, deal.routes?.[r.id]]).filter(([, st]) => st === "lead" || st === "chosen").map(([r, st]) => (
            <span key={r.id} className={`route-chip ${st}`} title={`추진 방식: ${r.name} ${st === "chosen" ? "확정" : "유력"}`}>{r.name}</span>
          ))}
        </div>
        <p className="desc">{deal.summary}</p>
      </div>
      <div className="facts">
        {fact("담당자", deal.owner_name)}
        {fact("지역", deal.region)}
        {fact("비히클", deal.vehicle, "wide")}
      </div>
      <div className="end">
        <span className="row" style={{ gap: 5 }}><span className={`status-dot ${deal.status}`} />{deal.status === "review" ? "심사중" : "아카이브"}</span>
        <span className="row" style={{ gap: 6 }}>
          <span>{deal.vote_count}표</span>
          {deal.open_questions > 0 && <span className="chip warn" title="미답변 질문">Q {deal.open_questions}</span>}
        </span>
      </div>
      <Grade g={deal.owner_grade} lg hidden={deal.self_hidden} title="최종 등급" />
    </Link>
  );
}

export function Modal({ title, onClose, children, footer, wide = false }) {
  useEffect(() => {
    const k = (e) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, [onClose]);
  return (
    <div className="modal-back" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className={`modal ${wide ? "wide" : ""}`} role="dialog" aria-modal="true" aria-label={title}>
        <div className="mh"><h3>{title}</h3><button type="button" className="btn ghost sm" style={{ marginLeft: "auto" }} onClick={onClose} aria-label="닫기">✕</button></div>
        <div className="mb">{children}</div>
        {footer && <div className="mf">{footer}</div>}
      </div>
    </div>
  );
}

export const Empty = ({ title, children }) => (
  <div className="empty"><b>{title}</b>{children}</div>
);

export const Loading = () => (
  <div className="grid" style={{ gap: 12 }}>
    <div className="skeleton" style={{ height: 28, width: 220 }} />
    <div className="skeleton" style={{ height: 120 }} />
    <div className="skeleton" style={{ height: 260 }} />
  </div>
);

export const DateText = ({ v }) => <span>{fmtDate(v)}</span>;
