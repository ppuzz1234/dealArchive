/* 날짜 입력 — 브라우저 기본 <input type="date"> 대신 쓰는 달력. 펼친 달력까지 사이트 디자인을 따른다.
   <input type="date"> 와 같은 방식으로 쓴다: value("YYYY-MM-DD" 또는 "") · onChange(e => e.target.value).
   required 가 아니면 '지우기'로 비울 수 있다. 달력은 body 로 띄워(portal) 모달에 잘리지 않고, 아래 공간이 모자라면 위로 펼친다.
   키보드: Enter/Space/↓ 열기 · ← → ↑ ↓ 날짜 이동 · PageUp/PageDown 달 이동 · Enter 선택 · Esc 닫기 */
import { useEffect, useId, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { parseYmd, toYmd } from "../lib.js";
import { Icon } from "./ui.jsx";

const WD = ["일", "월", "화", "수", "목", "금", "토"];
const valid = (s) => /^\d{4}-\d{2}-\d{2}$/.test(s || "");
const addDays = (ymd, n) => { const d = parseYmd(ymd); d.setDate(d.getDate() + n); return toYmd(d); };
const addMonths = (ymd, n) => { const d = parseYmd(ymd), day = d.getDate(); d.setDate(1); d.setMonth(d.getMonth() + n); d.setDate(Math.min(day, new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate())); return toYmd(d); };
const POP_H = 348; // 달력 높이 어림 — 위로 펼칠지 정할 때 쓴다

export default function DateInput({ value, onChange, required, disabled, id, className = "", style, placeholder = "날짜 선택", "aria-label": ariaLabel }) {
  const cur = valid(value) ? value : "";
  const today = toYmd(new Date());
  const [open, setOpen] = useState(false);
  const [at, setAt] = useState(cur || today); // 달력이 가리키는 날(보이는 달도 이 날의 달)
  const [pos, setPos] = useState(null);
  const btn = useRef(null), pop = useRef(null);
  const popId = useId();

  const place = () => {
    const r = btn.current?.getBoundingClientRect();
    if (!r) return;
    const below = window.innerHeight - r.bottom - 12, above = r.top - 12;
    const up = below < POP_H && above > below;
    setPos({ left: Math.max(8, Math.min(r.left, window.innerWidth - 300 - 8)), ...(up ? { bottom: window.innerHeight - r.top + 6 } : { top: r.bottom + 6 }), up });
  };
  const show = () => { if (disabled) return; place(); setAt(cur || today); setOpen(true); };
  const hide = () => setOpen(false);
  const pick = (ymd) => { hide(); btn.current?.focus(); if (ymd !== cur) onChange?.({ target: { value: ymd } }); };

  useEffect(() => {
    if (!open) return undefined;
    const down = (e) => { if (!btn.current?.contains(e.target) && !pop.current?.contains(e.target)) hide(); };
    const scroll = (e) => { if (!pop.current?.contains(e.target)) hide(); };
    document.addEventListener("mousedown", down);
    window.addEventListener("scroll", scroll, true);
    window.addEventListener("resize", hide);
    return () => { document.removeEventListener("mousedown", down); window.removeEventListener("scroll", scroll, true); window.removeEventListener("resize", hide); };
  }, [open]);

  const onKeyDown = (e) => {
    if (disabled) return;
    const k = e.key;
    if (!open) { if (k === "ArrowDown" || k === "Enter" || k === " ") { e.preventDefault(); show(); } return; }
    const step = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 }[k];
    if (k === "Escape") { e.preventDefault(); e.stopPropagation(); hide(); }
    else if (k === "Tab") hide();
    else if (step) { e.preventDefault(); setAt((x) => addDays(x, step)); }
    else if (k === "PageUp" || k === "PageDown") { e.preventDefault(); setAt((x) => addMonths(x, k === "PageUp" ? -1 : 1)); }
    else if (k === "Enter" || k === " ") { e.preventDefault(); pick(at); }
  };

  // 보이는 달의 6주(42칸) — 앞뒤 달의 날짜로 채운다
  const first = parseYmd(at); first.setDate(1);
  const y = first.getFullYear(), m = first.getMonth();
  const start = new Date(y, m, 1 - first.getDay());
  const cells = Array.from({ length: 42 }, (_, i) => { const d = new Date(start); d.setDate(start.getDate() + i); return { ymd: toYmd(d), day: d.getDate(), out: d.getMonth() !== m, wd: d.getDay() }; });
  const label = cur ? `${cur.replaceAll("-", ".")} (${WD[parseYmd(cur).getDay()]})` : "";

  return (
    <>
      <button type="button" ref={btn} id={id} className={`sel date-in ${open ? "open" : ""} ${className}`} style={style} disabled={disabled}
        aria-haspopup="dialog" aria-expanded={open} aria-controls={open ? popId : undefined} aria-label={ariaLabel} aria-required={required || undefined}
        onClick={() => (open ? hide() : show())} onKeyDown={onKeyDown}>
        <Icon name="date" width={16} className="date-ico" />
        <span className={`date-val ${cur ? "" : "ph"}`}>{label || placeholder}</span>
      </button>
      {open && pos && createPortal(
        <div ref={pop} id={popId} role="dialog" aria-label={ariaLabel || "날짜 선택"} className={`sel-menu date-pop ${pos.up ? "up" : ""}`}
          style={{ left: pos.left, top: pos.top, bottom: pos.bottom }} onMouseDown={(e) => e.preventDefault() /* 포커스는 단추에 그대로 둔다 */}>
          <div className="date-head">
            <button type="button" onClick={() => setAt((x) => addMonths(x, -1))} aria-label="이전 달"><Icon name="back" width={16} /></button>
            <b>{y}년 {m + 1}월</b>
            <button type="button" onClick={() => setAt((x) => addMonths(x, 1))} aria-label="다음 달"><Icon name="chevron" width={16} /></button>
          </div>
          <div className="date-grid" role="grid">
            {WD.map((w, i) => <span key={w} className={`wd ${i === 0 ? "sun" : ""}`}>{w}</span>)}
            {cells.map((c) => (
              <button type="button" key={c.ymd} tabIndex={-1} onClick={() => pick(c.ymd)} aria-label={c.ymd} aria-pressed={c.ymd === cur}
                className={`${c.out ? "out" : ""} ${c.wd === 0 ? "sun" : ""} ${c.ymd === today ? "today" : ""} ${c.ymd === cur ? "on" : ""} ${c.ymd === at ? "hot" : ""}`}>{c.day}</button>
            ))}
          </div>
          <div className="date-foot">
            {!required && cur ? <button type="button" onClick={() => pick("")}>지우기</button> : <span />}
            <button type="button" onClick={() => pick(today)}>오늘</button>
          </div>
        </div>, document.body)}
    </>
  );
}
