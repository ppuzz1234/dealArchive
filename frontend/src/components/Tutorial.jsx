/* 튜토리얼 — 글자를 입력하지 않는 상태에서 키보드 T 를 누르면 화면을 반투명하게 덮고, 설명할 영역만 밝게 남겨 설명을 붙인다.
   단계는 STEPS 에 { path, targets: [CSS 선택자…], title, body } 로 더한다.
   - path: 그 단계를 보여 줄 화면. 지금 화면과 다르면 옮겨 간다.
   - targets: 선택자 하나가 밝은 영역 하나. 선택자에 여러 요소가 걸리면 한 영역으로 묶는다. 마지막 영역에 설명 상자가 붙는다.
   → · Enter · Space · 화면 클릭 = 다음, ← = 이전, Esc · T = 닫기. */
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useLocation, useNavigate } from "react-router-dom";

const STEPS = [
  {
    path: "/deals",
    targets: ['.topbar > button[aria-label$="모드"], .topbar .user-pick'],
    title: "프로필 선택",
    body: "본인의 프로필을 선택합니다.(현재는 별도의 로그인이나 권한을 막아두지 않았습니다)",
  },
  {
    path: "/new",
    targets: ['.nav a[href$="/new"]', ".form-side .slide-up"],
    title: "상품 등록하기",
    body: "각자 작성한 딜소싱 ppt문서를 업로드하거나 개별 내용을 직접 입력할 수 있습니다.",
  },
  {
    path: "/new",
    targets: [".form-side .drafts"],
    title: "상품 등록하기",
    body: "문서 내 딜 정보들을 분석하여 임시저장문서로 만들며, 비어있는 내용은 추가입력하여 상품 등록을 할 수 있습니다.",
  },
  {
    path: "/review",
    targets: ['.nav a[href$="/review"]', '.content .seg[role="tablist"]'],
    title: "심사 보드",
    body: "이번주 심사해야할 딜을 볼 수 있습니다. 각 딜당 최소 3명 이상이 등급을 투표해야, 해당 딜의 담당자가 부여했던 딜 등급을 볼 수 있습니다.",
  },
  {
    path: "/review",
    targets: [".side-sched"],
    title: "다가오는 일정",
    body: "딜 업로드 마감일과, 심사일을 확인할 수 있습니다",
  },
  {
    path: "/deals",
    targets: ['.nav a[href="/"], .nav a[href="/bi"], .nav a[href="/exec"], .nav a[href="/deals"]'],   // 대시보드 · (대시보드2) · Executive BI · 아카이브 — 유형에 따라 보이는 것만
    title: "딜 · 상품 현황 보기",
    body: "다양한 방식으로 딜&상품 정보와 현황을 파악할 수 있습니다.",
  },
];

const PAD = 8;      // 밝게 남기는 영역이 대상보다 바깥으로 나가는 여백
const CARD_W = 320;

const typing = (t) => t instanceof HTMLElement && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName));

export default function Tutorial() {
  const [step, setStep] = useState(null);   // null = 닫힘
  const [rects, setRects] = useState([]);
  const [cardH, setCardH] = useState(170);
  const card = useRef(null);
  const arrived = useRef(null);   // 화면에 도착한 단계 번호
  const nav = useNavigate();
  const loc = useLocation();
  const st = useRef({});
  st.current = { step, path: loc.pathname };

  const close = () => { setStep(null); setRects([]); arrived.current = null; };
  const go = (d) => setStep((s) => {
    if (s == null) return s;
    const n = s + d;
    if (n < 0) return s;
    if (n >= STEPS.length) { arrived.current = null; return null; }
    return n;
  });

  // 키 — 열려 있는 동안에는 다른 단축키(좌우 키 딜 이동 등)보다 먼저 받아서 막는다
  useEffect(() => {
    const h = (e) => {
      const { step: s, path } = st.current;
      const isT = e.code === "KeyT" && !e.altKey && !e.ctrlKey && !e.metaKey;   // code 로 판별 — 한글 입력 상태(ㅅ)에서도 동작
      if (s == null) {
        if (!isT || e.repeat || typing(e.target)) return;
        if (document.querySelector(".modal-back")) return;          // 창이 떠 있을 때는 열지 않는다
        if (path === "/exec") return;                                // Executive BI 는 화면을 꽉 채운 발표용 — 튜토리얼로 화면을 옮기지 않는다
        if (/^\/deals\/[^/]+\/edit$/.test(path)) return;             // 편집 중인 내용을 두고 화면을 옮기지 않는다
        e.preventDefault();
        setStep(0);
        return;
      }
      if (e.altKey || e.ctrlKey || e.metaKey) return;
      let fn = null;
      if (e.key === "Escape" || isT) fn = close;
      else if (e.key === "ArrowRight" || e.key === "Enter" || e.key === " ") fn = () => go(1);
      else if (e.key === "ArrowLeft") fn = () => go(-1);
      else if (e.key === "Tab") fn = () => {};
      if (!fn) return;
      e.preventDefault(); e.stopPropagation();
      fn();
    };
    window.addEventListener("keydown", h, true);
    return () => window.removeEventListener("keydown", h, true);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // 단계의 화면이 지금 화면과 다르면 옮겨 간다. 그 화면에 도착한 뒤에 벗어나면(뒤로 가기 등) 닫는다
  useEffect(() => {
    if (step == null) return;
    const path = STEPS[step].path;
    if (loc.pathname === path) arrived.current = step;
    else if (arrived.current === step) close();
    else nav(path);
  }, [loc.pathname, step]); // eslint-disable-line react-hooks/exhaustive-deps

  // 대상 영역의 위치를 매 프레임 다시 잰다 — 화면 이동 직후 · 스크롤 · 창 크기 변경을 모두 따라간다
  useEffect(() => {
    if (step == null) return;
    let raf = 0, last = "", scrolled = false;
    const tick = () => {
      const onPage = st.current.path === STEPS[step].path;   // 옮겨 가는 중에는 이전 화면의 요소를 잡지 않는다
      const groups = onPage ? STEPS[step].targets.map((q) => [...document.querySelectorAll(q)]).filter((g) => g.length) : [];
      if (!scrolled && groups.length) { scrolled = true; groups[groups.length - 1][0].scrollIntoView({ block: "nearest" }); }
      const rs = groups.map((g) => {
        const bs = g.map((el) => el.getBoundingClientRect()).filter((r) => r.width > 0 && r.height > 0);
        if (!bs.length) return null;
        const l = Math.min(...bs.map((r) => r.left)), t = Math.min(...bs.map((r) => r.top));
        const r = Math.max(...bs.map((b) => b.right)), b = Math.max(...bs.map((b) => b.bottom));
        return { x: Math.round(l) - PAD, y: Math.round(t) - PAD, w: Math.round(r - l) + PAD * 2, h: Math.round(b - t) + PAD * 2 };
      }).filter(Boolean);
      const key = JSON.stringify(rs);
      if (key !== last) { last = key; setRects(rs); }
      raf = requestAnimationFrame(tick);
    };
    tick();
    return () => cancelAnimationFrame(raf);
  }, [step]);

  useLayoutEffect(() => { if (card.current) setCardH(card.current.offsetHeight); }, [step, rects]);

  if (step == null) return null;
  const s = STEPS[step];
  const vw = window.innerWidth, vh = window.innerHeight;
  const a = rects[rects.length - 1];   // 설명 상자가 붙는 영역
  let pos;
  if (!a) pos = { left: (vw - CARD_W) / 2, top: (vh - cardH) / 2 };
  else if (a.x + a.w + 16 + CARD_W <= vw - 12) pos = { left: a.x + a.w + 16, top: a.y };                 // 오른쪽
  else if (a.y + a.h + 12 + cardH <= vh - 12) pos = { left: a.x, top: a.y + a.h + 12 };                   // 아래
  else pos = { left: a.x, top: a.y - cardH - 12 };                                                        // 위
  pos.left = Math.max(12, Math.min(pos.left, vw - CARD_W - 12));
  pos.top = Math.max(12, Math.min(pos.top, vh - cardH - 12));
  const last = step === STEPS.length - 1;

  return createPortal(
    <div className="tour" role="dialog" aria-modal="true" aria-label={`튜토리얼: ${s.title}`} onClick={() => go(1)}>
      <svg className="tour-dim" width="100%" height="100%" aria-hidden="true">
        <defs>
          <mask id="tour-mask">
            <rect width="100%" height="100%" fill="#fff" />
            {rects.map((r, i) => <rect key={i} x={r.x} y={r.y} width={r.w} height={r.h} rx="14" fill="#000" />)}
          </mask>
        </defs>
        <rect width="100%" height="100%" mask="url(#tour-mask)" className="tour-shade" />
        {rects.map((r, i) => <rect key={i} x={r.x} y={r.y} width={r.w} height={r.h} rx="14" className="tour-ring" />)}
      </svg>
      <div className="tour-card" ref={card} style={{ left: pos.left, top: pos.top, width: CARD_W }} onClick={(e) => e.stopPropagation()}>
        <div className="tour-step">{step + 1} / {STEPS.length}</div>
        <h4>{s.title}</h4>
        <p>{s.body}</p>
        <div className="tour-foot">
          <span className="tour-keys"><kbd>←</kbd><kbd>→</kbd> 이동 · <kbd>Esc</kbd> 닫기</span>
          {step > 0 && <button type="button" className="btn sm" onClick={() => go(-1)}>이전</button>}
          <button type="button" className="btn sm primary" onClick={() => go(1)}>{last ? "완료" : "다음"}</button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
