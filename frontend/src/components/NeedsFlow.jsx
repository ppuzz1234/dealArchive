/* 전략적 접근 — 고객 니즈 → 검토한 딜 → 단계 → 상품을 리본(생키·깔때기)으로 그린다.
   왼쪽: 니즈에서 나온 띠가 딜 이름표로 들어간다(주 접점 60%, 함께 닿는 니즈가 나머지).
   오른쪽: 딜의 띠가 주 접점 니즈의 색으로 단계 열을 지나며 모인다. k 단계 블록에는 그 단계에 도달한 딜이 쌓여, 뒤로 갈수록 좁아진다.
   지나온 단계는 현재 단계에서 추정한다(단계 변경 이력은 기록하지 않는다).
   연결 바꾸기: 딜 이름표를 니즈로 끌어다 놓으면 메뉴가 떠서 주 접점 변경 · 추가 · 빼기를 고른다(onChange 로 저장). */
import { useEffect, useMemo, useRef, useState } from "react";
import { ChartCard, TT, useTooltip, useWidth } from "./charts.jsx";
import { Empty } from "./ui.jsx";
import { NEED_NONE, dropOptions, needsOf, withNeedColors } from "../needs.js";

const T = 16, PITCH = 20, GROUP_GAP = 12, TOP = 56;          // 띠 굵기 · 딜 줄 간격 · 니즈 묶음 사이 · 머리줄 높이
const NEED_X = 132, NEED_BW = 12, DEAL_X = 280, DEAL_W = 196, ST_BW = 12, PAD_R = 150;
const MIN_W = 980, NEED_MIN_H = 34;
const SIDE = 26;                                    // (접기를 쓸 때) 니즈 이름 왼쪽에 두는 + / − 버튼 자리
const GROUP_MIN = NEED_MIN_H + 10 - GROUP_GAP;      // (접기 · 구분 표시를 쓸 때) 묶음의 최소 높이 — 왼쪽 니즈 칸과 줄이 어긋나지 않게

const ribbon = (x1, a1, b1, x2, a2, b2) => { const m = (x1 + x2) / 2; return `M${x1},${a1} C${m},${a1} ${m},${a2} ${x2},${a2} L${x2},${b2} C${m},${b2} ${m},${b1} ${x1},${b1} Z`; };
/* 폭에 맞춰 이름 줄임 — 한글은 글자 크기만큼, 영문·숫자는 약 0.58배 */
function fit(text, maxPx, size = 11.5) {
  let w = 0, out = "";
  for (const ch of text) {
    const cw = /[ᄀ-￿]/.test(ch) ? size : size * 0.58;
    if (w + cw > maxPx - size) return `${out.trimEnd()}…`;
    w += cw; out += ch;
  }
  return out;
}

/* folded: 접은 니즈 id 집합 — 그 니즈가 주 접점인 딜은 줄째로 사라지고(띠 · 단계 칸도 그리지 않는다) 니즈 이름과 건수만 남는다.
   건수(니즈의 닿는 딜 · 단계 머리줄)는 접어도 바뀌지 않게 전체 딜로 센다. tidy: 묶음 최소 높이를 지킨다 */
function layout(list, stages, needs, W, folded = null, tidy = false) {
  const flow = stages.filter((s) => !s.off);
  const last = flow.length - 1;
  const used = [...needs, NEED_NONE];
  const nIdx = (id) => used.findIndex((n) => n.id === id);
  const needOf = (id) => used.find((n) => n.id === id) || NEED_NONE;

  const every = list.map((d) => {
    const real = needsOf(d, needs), hold = !flow.some((s) => s.id === d._stage);
    const touch = real.length ? real : [NEED_NONE.id];
    return { d, id: d.id, real, needs: touch, main: touch[0], hold, idx: hold ? 0 : flow.findIndex((s) => s.id === d._stage), color: hold ? "var(--st-hold)" : needOf(touch[0]).color };
  }).sort((a, b) => nIdx(a.main) - nIdx(b.main) || (a.hold - b.hold) || b.idx - a.idx || (b.d._score ?? 0) - (a.d._score ?? 0));

  const count = {};
  for (const x of every) count[x.main] = (count[x.main] || 0) + 1;
  const deals = every.filter((x) => !folded?.has(x.main)); // 화면에 놓는 딜
  // 묶음(주 접점 니즈)마다 위에서 아래로 놓는다. tidy 면 니즈 한 칸 = 한 줄 묶음으로 맞춘다 — 딜이 없거나 접은 니즈도 제 높이(GROUP_MIN)를 차지해
  // 왼쪽 니즈 칸과 딜 줄의 경계가 같은 높이에 놓인다
  const groups = [];
  let y = TOP;
  for (const n of used) {
    const mine = deals.filter((x) => x.main === n.id);
    if (!mine.length && !(tidy && (n.id !== NEED_NONE.id || count[n.id]))) continue;
    if (groups.length) y += GROUP_GAP;
    const q = { id: n.id, y0: y, end: y, fold: !!folded?.has(n.id) };
    for (const x of mine) { x.y = y; y += PITCH; q.end = x.y + T; }
    if (tidy) y = Math.max(y, q.y0 + GROUP_MIN);
    q.y1 = tidy ? Math.max(q.end, q.y0 + GROUP_MIN) : q.end;
    groups.push(q);
  }
  const totalH = Math.max(T, Math.max(TOP + T, ...groups.map((q) => q.end)) - TOP);

  // 니즈 → 딜 띠
  const links = [];
  for (const x of deals) x.needs.forEach((nid, k) => links.push({ x, nid, w: x.needs.length === 1 ? T : k === 0 ? T * 0.6 : (T * 0.4) / (x.needs.length - 1) }));
  let ny = TOP;
  // 닿는 딜이 없는 니즈도 남긴다(끌어다 놓을 자리). '니즈 미지정'은 해당 딜이 있을 때만
  const nodes = used.map((n) => {
    const mine = links.filter((l) => l.nid === n.id).sort((a, b) => a.x.y - b.x.y);
    const touch = every.filter((x) => x.needs.includes(n.id));
    if (!touch.length && n.id === NEED_NONE.id) return null;
    const first = deals.find((x) => x.main === n.id), row = tidy ? groups.find((q) => q.id === n.id) : null;
    const top = Math.max(ny, first ? first.y - 4 : row ? row.y0 - 4 : ny);
    let cy = top;
    for (const l of mine) { l.sy = cy; cy += l.w; }
    ny = Math.max(cy, top + NEED_MIN_H) + 10;
    return { ...n, y: top, h: cy - top, touch, own: count[n.id] || 0, fold: !!folded?.has(n.id) };
  }).filter(Boolean);
  for (const x of deals) { let cy = x.y; for (const l of links.filter((k) => k.x === x).sort((a, b) => nIdx(a.nid) - nIdx(b.nid))) { l.ty = cy; cy += l.w; } }

  // 단계 열 — 도달한 딜을 딜 순서대로 쌓는다
  const ST0 = DEAL_X + DEAL_W + 70;
  const stX = (k) => ST0 + ((W - PAD_R - ST0) * k) / Math.max(1, last);
  const cols = flow.map((s, k) => {
    const reach = deals.filter((x) => x.idx >= k);
    const top = TOP + (totalH - reach.length * T) / 2;
    return { ...s, x: stX(k), reach: every.filter((x) => x.idx >= k).length, stay: every.filter((x) => !x.hold && x.idx === k).length, slot: Object.fromEntries(reach.map((x, i) => [x.id, top + i * T])) };
  });
  return { deals, links, nodes, cols, last, needOf, groups, H: Math.max(TOP + totalH, ny) + 16 };
}

/* 끌어다 놓은 뒤 뜨는 메뉴 — 바깥을 누르거나 Esc 로 닫는다 */
function DropMenu({ menu, needName, onPick, onClose }) {
  const ref = useRef(null);
  useEffect(() => {
    const down = (e) => { if (!ref.current?.contains(e.target)) onClose(); };
    const key = (e) => { if (e.key === "Escape") onClose(); };
    window.addEventListener("pointerdown", down);
    window.addEventListener("keydown", key);
    ref.current?.querySelector("button")?.focus();
    return () => { window.removeEventListener("pointerdown", down); window.removeEventListener("keydown", key); };
  }, [onClose]);
  const opts = dropOptions(menu.deal.real, menu.need);
  const isMain = menu.deal.real[0] === menu.need;
  return (
    <div ref={ref} className="nf-menu" role="menu" aria-label="니즈 연결 바꾸기"
      style={{ left: Math.max(8, Math.min(menu.x, window.innerWidth - 268)), top: Math.max(8, Math.min(menu.y, window.innerHeight - 190)) }}>
      <div className="nf-menu-head"><b>{menu.deal.d.name}</b><span>→ {needName(menu.need)}{isMain ? " (지금 주 접점)" : ""}</span></div>
      {opts.map(([label, next]) => <button key={label} role="menuitem" onClick={() => onPick(next)}>{label}</button>)}
      {!opts.length && <p>바꿀 것이 없습니다</p>}
      <button role="menuitem" className="cancel" onClick={onClose}>취소</button>
    </div>
  );
}

/* title · right · className 은 다른 화면(대시보드 딜 맵의 가치관점)에 넣을 때 카드 머리줄을 맞추는 용도.
   focusKey: (collapsible 일 때) 바깥에서 범위를 고른 표시 — Executive BI 의 단계 선택. 값이 생기거나 바뀌면 지금 목록에 딜이 있는 니즈만 펼치고 나머지는 접는다.
   값이 비면 고르기 전의 접힘 상태로 되돌린다.
   collapsible: 니즈 묶음을 접었다 폈다 한다(니즈 이름 왼쪽의 + / − · 그 줄 맨 위의 모두 접기/펼치기). 접으면 그 니즈의 딜 줄이 사라진다. guides: 묶음마다 옅은 띠 바탕, 단계 열마다 가는 세로선 — Executive BI 에서 쓴다 */
export default function NeedsFlow({ list, stages, needs: needDefs, selected, initialPin = null, onDeal, onChange, onOrder, title = "전략적 접근", right, className, collapsible = false, guides = false, focusKey = "", noTable = false }) {
  const [ref, cw] = useWidth();
  const tip = useTooltip();
  const needs = useMemo(() => withNeedColors(needDefs), [needDefs]);
  const [hover, setHover] = useState(null); // { need } | { deal }
  const [pin, setPin] = useState(initialPin); // 눌러서 고정한 니즈 (대시보드 니즈별 딜 맵에서 넘어오면 그 니즈로 시작)
  const [drag, setDrag] = useState(null);   // 끄는 중: { id, name, x, y, over }
  const [menu, setMenu] = useState(null);   // 놓은 뒤: { x, y, deal, need }
  const svgRef = useRef(null), dragRef = useRef(null), dragged = useRef(false);
  const W = Math.max(MIN_W, cw);
  const [folded, setFolded] = useState(() => new Set()); // 접은 니즈
  const toggleFold = (id) => setFolded((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  const beforeFocus = useRef(null); // 범위를 고르기 전의 접힘 상태
  useEffect(() => {
    if (!collapsible) return;
    if (focusKey) {
      if (beforeFocus.current == null) beforeFocus.current = folded;
      const open = new Set(list.map((d) => needsOf(d, needs)[0] || NEED_NONE.id));
      setFolded(new Set([...needs.map((n) => n.id), NEED_NONE.id].filter((id) => !open.has(id))));
    } else if (beforeFocus.current) {
      setFolded(beforeFocus.current);
      beforeFocus.current = null;
    }
  }, [focusKey]); // eslint-disable-line react-hooks/exhaustive-deps
  const OFF = collapsible ? SIDE : 0; // 그림 전체를 오른쪽으로 밀어 왼쪽에 버튼 자리를 낸다
  const L = useMemo(() => layout(list, stages, needs, W - OFF, collapsible ? folded : null, collapsible || guides), [list, stages, needs, W, OFF, collapsible, guides, folded]);
  const foldable = L.nodes.filter((n) => n.own > 0);
  const allFolded = foldable.length > 0 && foldable.every((n) => n.fold);

  // 강조 우선순위: 끄는 중인 딜 > 가리킨 것 > 세부 패널이 열린 딜(selected) > 고정한 니즈
  // 화면에 놓인 딜 순서(위 → 아래)를 알려 준다 — 세부 패널의 이전·다음 딜이 이 순서를 따른다
  useEffect(() => { onOrder?.(L.deals.map((x) => x.id)); }, [L]); // eslint-disable-line react-hooks/exhaustive-deps

  const cur = drag ? { deal: drag.id } : hover || (selected != null && L.deals.some((x) => x.id === selected) ? { deal: selected } : pin ? { need: pin } : null);
  // 키보드로 옮겨 온 초점은 테두리 대신 가리킨 것과 같은 강조로 보여 준다(마우스로 눌러 생긴 초점은 제외)
  const focusProps = (target) => ({
    onFocus: (e) => { if (e.currentTarget.matches(":focus-visible")) setHover(target); },
    onBlur: () => setHover(null),
  });
  const curNeeds = cur?.deal != null ? L.deals.find((x) => x.id === cur.deal)?.needs || [] : [];
  const dim = (on) => (cur && !on ? 0.1 : 1);
  const linkOn = (l) => (cur?.need ? l.nid === cur.need : l.x.id === cur?.deal);
  const dealOn = (x) => (cur?.need ? x.needs.includes(cur.need) : x.id === cur?.deal);
  const needOn = (n) => (cur?.need ? n.id === cur.need : curNeeds.includes(n.id));
  const stageName = (id) => stages.find((s) => s.id === id)?.name || id;
  const needName = (id) => L.needOf(id).name;

  /* 끌기 — 5px 넘게 움직여야 끌기로 본다(그 전에 떼면 평소처럼 클릭 = 세부 열기). 창 전체에서 움직임을 따라간다 */
  const startDrag = (e, x) => {
    if (!onChange || e.button !== 0) return;
    const point = (ev) => { const r = svgRef.current.getBoundingClientRect(); return [ev.clientX - r.left - OFF, ev.clientY - r.top]; };
    const needAt = (px, py) => (px < DEAL_X - 6 ? L.nodes.find((n) => py >= n.y - 6 && py <= n.y + Math.max(n.h, NEED_MIN_H) + 6)?.id ?? null : null);
    dragRef.current = { x0: e.clientX, y0: e.clientY, active: false };
    const move = (ev) => {
      const s = dragRef.current;
      if (!s || (!s.active && Math.hypot(ev.clientX - s.x0, ev.clientY - s.y0) < 5)) return;
      s.active = true;
      const [px, py] = point(ev);
      tip.hide();
      setDrag({ id: x.id, name: x.d.name, x: px, y: py, over: needAt(px, py) });
    };
    const up = (ev) => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      const s = dragRef.current;
      dragRef.current = null;
      if (s?.active) {
        dragged.current = true; // 끌기 끝의 click 이 세부 패널을 열지 않게
        setTimeout(() => { dragged.current = false; }, 0);
        const [px, py] = point(ev);
        const over = needAt(px, py);
        if (over) setMenu({ x: ev.clientX, y: ev.clientY, deal: x, need: over });
      }
      setDrag(null);
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
  };

  const dealTip = (x) => (
    <TT title={x.d.name} rows={[
      ["주 접점", needName(x.main)],
      ...(x.needs.length > 1 ? [["함께 닿는 니즈", x.needs.slice(1).map(needName).join(", ")]] : []),
      ["현재 단계", stageName(x.d._stage)], ["담당자", x.d._owner], ["종합 점수", x.d._score == null ? "-" : x.d._score.toFixed(2)],
    ]} />
  );
  const needTip = (n) => (
    <TT title={n.name} rows={[
      ["닿는 딜", `${n.touch.length}건`], ["주 접점인 딜", `${n.touch.filter((x) => x.main === n.id).length}건`],
      ["선정 이후", `${n.touch.filter((x) => !x.hold && x.idx >= 2).length}건`], ["상품(출시)", `${n.touch.filter((x) => !x.hold && x.idx === L.last).length}건`],
    ]} />
  );

  const table = {
    columns: ["고객 니즈", "닿는 딜", ...L.cols.map((c) => c.name), "보류"],
    rows: L.nodes.map((n) => [n.name, n.touch.length, ...L.cols.map((_, k) => n.touch.filter((x) => !x.hold && x.idx === k).length), n.touch.filter((x) => x.hold).length]),
  };

  if (!needDefs) return <section className="card"><Empty title="니즈 정보를 불러오지 못했습니다">API 서버를 최신 버전으로 다시 시작해 주세요</Empty></section>;

  return (
    <ChartCard
      title={title} className={className}
      right={right}
      hint={`고객 니즈 → 검토한 딜 → 단계 → 상품. 띠 하나 = 사업 1건 · 니즈를 누르면 그 흐름만 남고, 딜을 누르면 세부${onChange ? " · 딜 이름표를 니즈로 끌어다 놓으면 연결을 바꿈" : ""}`}
      legend={<>
        {L.nodes.map((n) => <span key={n.id}><i style={{ background: n.color }} />{n.name}{n.draft ? " *" : ""}</span>)}
        <span><i style={{ background: "var(--txt)" }} />지금 머무는 단계</span>
        <span><i style={{ background: "var(--st-hold)" }} />보류</span>
      </>}
      table={noTable ? undefined : table}
    >
      {/* 폭을 재는 div 는 항상 둔다 — 딜이 0건일 때 떼어 내면 폭이 0으로 기록된 채 다시 재지 못해, 필터를 풀어도 그림이 안 나온다 */}
      <div ref={ref} className="nf-scroll">
        {list.length === 0 ? <Empty title="표시할 건이 없습니다">필터를 바꿔 보세요</Empty> : (
          <>
          {cw > 0 && (
            <svg ref={svgRef} className={`nf ${drag ? "dragging" : ""}`} width={W} height={L.H} viewBox={`0 0 ${W} ${L.H}`} role="img" aria-label="고객 니즈가 딜과 닿고 딜이 단계를 밟아 상품이 되는 흐름">
              <g transform={OFF ? `translate(${OFF}, 0)` : undefined}>
              {/* 경계 — 묶음마다 번갈아 옅은 바탕(니즈 · 딜 칸까지), 머리줄 아래 가는 선, 단계 열마다 가는 세로선 */}
              {guides && (
                <g aria-hidden="true">
                  {/* 접은 니즈는 항상 바탕을 깔아 한 줄짜리 막대로 보이게 하고, 펼친 묶음은 하나 걸러 깐다. 이웃한 바탕끼리는 2px 띄운다 */}
                  {L.groups.map((q, i) => (q.fold || i % 2 === 0) && <rect key={q.id} className="nf-band" x={-OFF} y={q.y0 - GROUP_GAP / 2 + 1} width={OFF + DEAL_X + DEAL_W + 8} height={q.y1 - q.y0 + GROUP_GAP - 2} rx={8} />)}
                  <line className="nf-guide" x1={-OFF} x2={W - OFF} y1={TOP - 11} y2={TOP - 11} />
                  {L.cols.map((c) => <line key={c.id} className="nf-guide" x1={c.x + ST_BW / 2} x2={c.x + ST_BW / 2} y1={TOP - 11} y2={L.H - 6} />)}
                </g>
              )}
              {/* 모두 접기 / 모두 펼치기 — 니즈마다 있는 + / − 줄의 맨 위(머리줄) */}
              {collapsible && foldable.length > 0 && (() => {
                const flipAll = () => setFolded(allFolded ? new Set() : new Set(foldable.map((n) => n.id)));
                const label = allFolded ? "모두 펼치기" : "모두 접기";
                return (
                  <g className="nf-toggle all" role="button" tabIndex={0} aria-label={label} onClick={flipAll} onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); flipAll(); } }}>
                    <title>{label}</title>
                    <rect x={-OFF - 4} y={0} width={34} height={36} className="nf-hit" />
                    <rect x={-OFF + 2} y={7} width={22} height={22} rx={6} className="box" />
                    <path d={allFolded ? `M${-OFF + 8},18 h10 M${-OFF + 13},13 v10` : `M${-OFF + 8},18 h10`} />
                  </g>
                );
              })()}
              <text x={NEED_X + NEED_BW} y={22} textAnchor="end" className="nf-col">고객 니즈</text>
              <text x={DEAL_X + 10} y={22} className="nf-col">검토한 딜</text>
              {L.cols.map((c, k) => (
                <g key={c.id}>
                  <text x={c.x + ST_BW / 2} y={20} textAnchor="middle" className="nf-h">{k + 1}. {c.name}</text>
                  <text x={c.x + ST_BW / 2} y={38} textAnchor="middle" className="nf-s">{c.reach}건</text>
                </g>
              ))}

              {L.links.map((l) => (
                <path key={`${l.nid}-${l.x.id}`} className="nf-fade" d={ribbon(NEED_X + NEED_BW, l.sy, l.sy + l.w, DEAL_X, l.ty, l.ty + l.w)}
                  fill={L.needOf(l.nid).color} fillOpacity={0.5} opacity={dim(linkOn(l))} />
              ))}

              {L.nodes.map((n) => {
                const ty = Math.max(n.y + n.h / 2, n.y + 13);
                const toggle = () => setPin((p) => (p === n.id ? null : n.id));
                const box = drag ? (drag.over === n.id ? "nf-drop over" : "nf-drop") : pin === n.id ? "nf-pin" : "nf-hit";
                return (
                  <g key={n.id} className="nf-fade nf-pick" opacity={drag ? 1 : dim(needOn(n))} tabIndex={0} role="button" aria-pressed={pin === n.id} aria-label={`${n.name} — 닿는 딜 ${n.touch.length}건`}
                    onMouseEnter={() => setHover({ need: n.id })} onMouseMove={(e) => !drag && tip.show(e, needTip(n))} onMouseLeave={() => { setHover(null); tip.hide(); }}
                    {...focusProps({ need: n.id })} onClick={toggle} onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); toggle(); } }}>
                    <rect x={1} y={n.y - 5} width={NEED_X + NEED_BW + 4} height={Math.max(n.h, NEED_MIN_H) + 10} rx={8} className={box} />
                    <rect x={NEED_X} y={n.y} width={NEED_BW} height={Math.max(n.h, 3)} rx={3} fill={n.color} opacity={n.h ? 1 : 0.45} />
                    <text x={NEED_X - 10} y={ty - 1} textAnchor="end" className="nf-need">{n.name}{n.draft ? " *" : ""}</text>
                    <text x={NEED_X - 10} y={ty + 15} textAnchor="end" className="nf-s">{n.touch.length}건{n.fold && n.own > 0 ? " · 접힘" : ""}</text>
                    {collapsible && n.own > 0 && (() => {
                      const flip = (e) => { e.stopPropagation(); toggleFold(n.id); };
                      return (
                        <g className="nf-toggle" role="button" tabIndex={0} aria-expanded={!n.fold} aria-label={`${n.name} ${n.fold ? "펼치기" : "접기"}`}
                          onClick={flip} onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); flip(e); } }}>
                          <rect x={-OFF - 4} y={ty - 22} width={34} height={34} className="nf-hit" />
                          <rect x={-OFF + 2} y={ty - 16} width={22} height={22} rx={6} className="box" />
                          <path d={n.fold ? `M${-OFF + 8},${ty - 5} h10 M${-OFF + 13},${ty - 10} v10` : `M${-OFF + 8},${ty - 5} h10`} />
                        </g>
                      );
                    })()}
                  </g>
                );
              })}

              {L.deals.map((x) => (
                <g key={x.id} className="nf-fade nf-pick" opacity={dim(dealOn(x))} tabIndex={0} role="button" aria-label={`${x.d.name} — ${stageName(x.d._stage)}`}
                  onMouseEnter={() => !drag && setHover({ deal: x.id })} onMouseMove={(e) => !drag && tip.show(e, dealTip(x))} onMouseLeave={() => { setHover(null); tip.hide(); }}
                  {...focusProps({ deal: x.id })} onClick={() => { if (!dragged.current) onDeal(x.id); }} onKeyDown={(e) => { if (e.key === "Enter") onDeal(x.id); }}>
                  {L.cols.slice(0, x.idx + 1).map((c, k) => {
                    const x1 = k === 0 ? DEAL_X + DEAL_W : L.cols[k - 1].x + ST_BW;
                    const y1 = k === 0 ? x.y : L.cols[k - 1].slot[x.id], y2 = c.slot[x.id];
                    return (
                      <g key={c.id}>
                        <path d={ribbon(x1, y1, y1 + T, c.x, y2, y2 + T)} fill={x.color} fillOpacity={x.hold ? 0.3 : 0.42} />
                        {/* 지금 머무는 단계는 글자색 칸, 지나온 단계는 니즈 색 칸 (칸 사이 1px 틈) */}
                        <rect x={c.x} y={y2 + 0.5} width={ST_BW} height={T - 1} rx={2} fill={k === x.idx && !x.hold ? "var(--txt)" : x.color} />
                      </g>
                    );
                  })}
                  {/* 이름표 — 끌기 손잡이 */}
                  <g className={onChange ? "nf-grab" : undefined} onPointerDown={(e) => startDrag(e, x)}>
                    <rect x={DEAL_X} y={x.y} width={DEAL_W} height={T} rx={3} fill={x.color} fillOpacity={0.22} />
                    <rect x={DEAL_X} y={x.y} width={4} height={T} fill={x.color} />
                    <text x={DEAL_X + 11} y={x.y + 12} className={`nf-deal ${x.hold ? "dim" : ""}`}>{fit(x.d.name + (x.hold ? " · 보류" : ""), DEAL_W - 14)}</text>
                  </g>
                  {!x.hold && x.idx === L.last && <text x={L.cols[L.last].x + ST_BW + 9} y={L.cols[L.last].slot[x.id] + 12} className="nf-deal">{fit(x.d.name, PAD_R - 24)}</text>}
                </g>
              ))}

              {drag && <text x={drag.x + 14} y={drag.y + 5} className="nf-ghost">{drag.name}{drag.over ? ` → ${needName(drag.over)}` : ""}</text>}
              </g>
            </svg>
          )}
          </>
        )}
      </div>
      {tip.node}
      {menu && <DropMenu menu={menu} needName={needName} onClose={() => setMenu(null)} onPick={(next) => { const d = menu.deal.d; setMenu(null); onChange(d, next); }} />}
    </ChartCard>
  );
}
