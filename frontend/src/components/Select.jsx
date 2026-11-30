/* 드롭다운 — 브라우저 기본 <select> 대신 쓰는 선택 상자. 펼친 목록까지 사이트 디자인을 따른다.
   <select> 와 같은 방식으로 쓴다: value · onChange(e => e.target.value) · 자식으로 <option>.
   목록은 body 로 띄워(portal) 모달·스크롤 영역에 잘리지 않고, 아래 공간이 모자라면 위로 펼친다.
   키보드: ↑↓ 이동 · Enter/Space 선택 · Esc 닫기 · Home/End · 글자 입력으로 찾기 */
import { Children, isValidElement, useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Icon } from "./ui.jsx";

const textOf = (node) => Children.toArray(node).map((c) => (typeof c === "string" || typeof c === "number" ? c : "")).join("");

/* <option> 자식 → [{ value, label, disabled }] (조각·배열로 감싼 것도 펼친다) */
function readOptions(children, out = []) {
  Children.forEach(children, (c) => {
    if (!isValidElement(c)) return;
    if (c.type === "option") {
      const label = textOf(c.props.children);
      out.push({ value: String(c.props.value ?? label), label, disabled: !!c.props.disabled });
    } else if (c.props?.children) readOptions(c.props.children, out);
  });
  return out;
}

export default function Select({ value, onChange, children, disabled, required, id, className = "", "aria-label": ariaLabel }) {
  const options = readOptions(children);
  const cur = String(value ?? "");
  const selIdx = options.findIndex((o) => o.value === cur);
  const selected = options[selIdx];

  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);   // 키보드·마우스가 가리키는 항목
  const [pos, setPos] = useState(null);       // 목록 위치(화면 기준)
  const btn = useRef(null);
  const list = useRef(null);
  const typed = useRef({ s: "", t: 0 });
  const listId = useId();

  const place = () => {
    const r = btn.current?.getBoundingClientRect();
    if (!r) return;
    const below = window.innerHeight - r.bottom - 12;
    const above = r.top - 12;
    const up = below < 180 && above > below;
    setPos({
      left: Math.max(8, Math.min(r.left, window.innerWidth - r.width - 8)), minWidth: r.width,
      maxHeight: Math.min(320, Math.max(120, up ? above : below)),
      ...(up ? { bottom: window.innerHeight - r.top + 6 } : { top: r.bottom + 6 }),
      up,
    });
  };

  const show = (idx = selIdx) => { if (disabled) return; place(); setActive(idx >= 0 ? idx : firstEnabled(options, 0, 1)); setOpen(true); };
  const hide = () => setOpen(false);
  const pick = (o) => {
    if (!o || o.disabled) return;
    hide();
    if (o.value !== cur) onChange?.({ target: { value: o.value } });
  };

  // 열려 있는 동안: 바깥을 누르거나, 페이지가 스크롤·리사이즈되면 닫는다
  useEffect(() => {
    if (!open) return;
    const down = (e) => { if (!btn.current?.contains(e.target) && !list.current?.contains(e.target)) hide(); };
    const scroll = (e) => { if (!list.current?.contains(e.target)) hide(); };
    document.addEventListener("mousedown", down);
    window.addEventListener("scroll", scroll, true);
    window.addEventListener("resize", hide);
    return () => {
      document.removeEventListener("mousedown", down);
      window.removeEventListener("scroll", scroll, true);
      window.removeEventListener("resize", hide);
    };
  }, [open]);

  // 가리키는 항목이 보이도록 목록 안에서만 스크롤
  useLayoutEffect(() => {
    if (open && active >= 0) list.current?.children[active]?.scrollIntoView({ block: "nearest" });
  }, [open, active]);

  const move = (from, dir) => setActive(firstEnabled(options, from, dir));

  const onKeyDown = (e) => {
    if (disabled) return;
    const k = e.key;
    if (!open) {
      if (k === "ArrowDown" || k === "ArrowUp" || k === "Enter" || k === " ") { e.preventDefault(); show(); }
      else if (k.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey) typeahead(k, true);
      return;
    }
    if (k === "Escape") { e.preventDefault(); e.stopPropagation(); hide(); }
    else if (k === "Tab") hide();
    else if (k === "ArrowDown") { e.preventDefault(); move(active + 1, 1); }
    else if (k === "ArrowUp") { e.preventDefault(); move(active - 1, -1); }
    else if (k === "Home") { e.preventDefault(); move(0, 1); }
    else if (k === "End") { e.preventDefault(); move(options.length - 1, -1); }
    else if (k === "Enter" || k === " ") { e.preventDefault(); pick(options[active]); }
    else if (k.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey) typeahead(k, false);
  };

  // 글자를 치면 그 글자로 시작하는 항목으로 (닫혀 있으면 바로 선택 — 기본 select 와 같은 동작)
  const typeahead = (ch, commit) => {
    const now = Date.now();
    const t = typed.current;
    t.s = now - t.t > 700 ? ch : t.s + ch;
    t.t = now;
    const q = t.s.toLowerCase();
    const i = options.findIndex((o) => !o.disabled && o.label.toLowerCase().startsWith(q));
    if (i < 0) return;
    commit ? pick(options[i]) : setActive(i);
  };

  return (
    <>
      <button type="button" ref={btn} id={id} className={`sel ${open ? "open" : ""} ${className}`} disabled={disabled}
        role="combobox" aria-haspopup="listbox" aria-expanded={open} aria-controls={open ? listId : undefined}
        aria-activedescendant={open && active >= 0 ? `${listId}-${active}` : undefined}
        aria-label={ariaLabel} aria-required={required || undefined}
        onClick={() => (open ? hide() : show())} onKeyDown={onKeyDown}>
        {/* 모든 항목을 같은 칸에 겹쳐 두어(보이는 것은 하나) 선택이 바뀌어도 상자 폭이 변하지 않는다 */}
        <span className="sel-val">
          {options.map((o, i) => <span key={i} className={i === Math.max(selIdx, 0) ? (o.value === "" ? "cur ph" : "cur") : ""} aria-hidden={i !== Math.max(selIdx, 0)}>{o.label}</span>)}
        </span>
        <Icon name="down" width={14} weight="bold" className="sel-caret" />
      </button>
      {open && pos && createPortal(
        <ul ref={list} id={listId} role="listbox" className={`sel-menu ${pos.up ? "up" : ""}`} aria-label={ariaLabel}
          style={{ left: pos.left, top: pos.top, bottom: pos.bottom, minWidth: pos.minWidth, maxHeight: pos.maxHeight }}
          onMouseDown={(e) => e.preventDefault() /* 포커스는 버튼에 그대로 둔다 */}>
          {options.map((o, i) => (
            <li key={i} id={`${listId}-${i}`} role="option" aria-selected={o === selected} aria-disabled={o.disabled || undefined}
              className={`${i === active ? "sel-hot" : ""} ${o === selected ? "on" : ""} ${o.value === "" ? "ph" : ""}`}
              onMouseEnter={() => !o.disabled && setActive(i)} onClick={() => pick(o)}>
              <span className="t" data-label={o.label}><span>{o.label}</span></span>
              {o === selected && <Icon name="check" width={15} weight="bold" />}
            </li>
          ))}
        </ul>,
        document.body
      )}
    </>
  );
}

/* from 에서 dir 방향으로 고를 수 있는 첫 항목 (끝을 넘으면 제자리) */
function firstEnabled(options, from, dir) {
  for (let i = Math.max(0, Math.min(from, options.length - 1)); i >= 0 && i < options.length; i += dir) {
    if (!options[i].disabled) return i;
  }
  return Math.max(0, Math.min(from - dir, options.length - 1));
}
