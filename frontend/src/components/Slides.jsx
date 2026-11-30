/* 슬라이드 업로드로 들어온 데이터 표시 — 상품화 방안(2쪽 요약)과 원본 슬라이드 다시 그리기.
   원본 보기는 pptx 의 도형·글자 위치를 그대로 옮겨 그린 것이라 PowerPoint 화면과 글꼴·줄바꿈이 조금 다를 수 있다. */
import { useState } from "react";
import { Icon, Modal } from "./ui.jsx";

const pct = (v, total) => `${(v / total) * 100}%`;
const cq = (v, w) => `${(v / w) * 100}cqw`;

function SlideItem({ it, W, H }) {
  const box = { left: pct(it.x, W), top: pct(it.y, H), width: pct(it.w, W), height: pct(it.h, H) };
  if (it.src) return <img className="sl-it" src={it.src} alt="" style={box} />;
  if (it.g === "line") {
    const line = `${cq(it.lw || 1, W)} ${it.ld ? "dashed" : "solid"} ${it.lc || "#000"}`;
    return <div className="sl-it" style={{ ...box, ...(it.h < 0.5 ? { height: 0, borderTop: line } : { width: 0, borderLeft: line }) }} />;
  }
  const [l, t, r, b] = it.in || [0, 0, 0, 0];
  return (
    <div className="sl-it" style={{
      ...box, background: it.f, border: it.lc ? `${cq(it.lw || 1, W)} ${it.ld ? "dashed" : "solid"} ${it.lc}` : undefined,
      borderRadius: it.g === "ellipse" ? "50%" : it.r ? cq(it.r, W) : undefined,
      justifyContent: it.a === "ctr" ? "center" : it.a === "b" ? "flex-end" : "flex-start",
      padding: it.p ? `${cq(t, W)} ${cq(r, W)} ${cq(b, W)} ${cq(l, W)}` : undefined,
      whiteSpace: it.nw ? "nowrap" : undefined,
    }}>
      {it.p?.map((p, i) => (
        <div key={i} style={{ textAlign: p.al === "ctr" ? "center" : p.al === "r" ? "right" : "left", minHeight: p.r.length ? undefined : "1em" }}>
          {p.r.map((run, j) => (run.t === "\n" ? <br key={j} /> : <span key={j} style={{ fontSize: cq(run.s || 18, W), fontWeight: run.b ? 700 : 400, color: run.c || "#000" }}>{run.t}</span>))}
        </div>
      ))}
    </div>
  );
}

export function SlideView({ slide, label }) {
  return (
    <div className="slide" role="img" aria-label={label} style={{ aspectRatio: `${slide.w} / ${slide.h}` }}>
      {slide.items.map((it, i) => <SlideItem key={i} it={it} W={slide.w} H={slide.h} />)}
    </div>
  );
}

/* '원본 슬라이드 보기' 버튼 + 모달 */
export function SlidesButton({ slides, name, className = "btn sm" }) {
  const [open, setOpen] = useState(false);
  if (!slides?.length) return null;
  return (
    <>
      <button type="button" className={className} onClick={() => setOpen(true)}><Icon name="file" width={15} />원본 슬라이드 보기</button>
      {open && (
        <Modal wide title={`원본 슬라이드${name ? ` · ${name}` : ""}`} onClose={() => setOpen(false)}>
          <p className="muted" style={{ fontSize: 12.5 }}>업로드한 pptx 의 도형과 글을 그대로 옮겨 그린 화면입니다. 글꼴과 줄바꿈은 PowerPoint 와 조금 다를 수 있습니다.</p>
          {slides.map((s, i) => <SlideView key={i} slide={s} label={`${i + 1}쪽`} />)}
        </Modal>
      )}
    </>
  );
}

/* 상품화 방안 — 슬라이드 2쪽을 항목별로 */
export function PlanView({ plan }) {
  if (!plan) return null;
  return (
    <div className="plan">
      {plan.headline && <div className="plan-lead">{plan.headline}</div>}
      {plan.sub && <p className="plan-sub">{plan.sub}</p>}
      {plan.cards?.length > 0 && (
        <div className="plan-cards">
          {plan.cards.map((c, i) => (
            <div className="plan-card" key={i}>
              <div className="k">{c.label}</div>
              <div className={`v ${c.value ? "" : "none"}`}>{c.value || "미기재"}</div>
              {c.note && <div className="n">{c.note}</div>}
            </div>
          ))}
        </div>
      )}
      {plan.sections?.length > 0 && (
        <div className="plan-secs">
          {plan.sections.map((s, i) => (
            <div key={i}>
              <h5>{s.title}</h5>
              <ul>{s.items.map((t, j) => <li key={j}>{t}</li>)}</ul>
            </div>
          ))}
        </div>
      )}
      {(plan.opinion || plan.author) && (
        <div className="plan-op">
          <span className="tag">작성자 의견</span>
          <span className="body">{plan.opinion || "미기재"}</span>
          {plan.author && <span className="by">{plan.author}</span>}
        </div>
      )}
    </div>
  );
}
