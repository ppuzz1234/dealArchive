/* 앱 셸 — 사이드바 내비 · 상단 검색 · 담당자 선택(로그인 전 단계) · 테마 */
import { useEffect, useRef, useState, useLayoutEffect } from "react";
import { Link, Navigate, NavLink, Outlet, useLocation, useNavigate, useNavigationType } from "react-router-dom";
import { useApp } from "../context.jsx";
import { api } from "../api.js";
import { SCHEDULE_KINDS, canOpen, ddayOf, fmtDday, fmtMD, homeOf, parseYmd, roleOf, sourcingNudge, upcomingEvent } from "../lib.js";
import { Avatar, Icon } from "./ui.jsx";
import { createPortal } from "react-dom";
import AvatarEditor from "./AvatarEditor.jsx";
import Tutorial from "./Tutorial.jsx";

export default function Shell() {
  const { deals, schedule, me, userId, users } = useApp();
  const [open, setOpen] = useState(false);
  // 데스크톱: 사이드바 접기(아이콘만) — 브라우저에 기억해 둔다
  const [collapsed, setCollapsed] = useState(() => { try { return localStorage.getItem(COLLAPSE_KEY) === "1"; } catch { return false; } });
  const toggleCollapsed = () => setCollapsed((v) => {
    try { localStorage.setItem(COLLAPSE_KEY, v ? "0" : "1"); } catch { /* 저장 불가 환경 */ }
    return !v;
  });
  const loc = useLocation();
  useEffect(() => setOpen(false), [loc.pathname]);
  /* Executive BI 에 들어오면 메뉴를 접은 모양으로 시작한다(216번) — 나가기 단추 대신 접힌 메뉴로 다른 화면에 간다. 기억해 둔 접기 설정은 바꾸지 않는다.
     BI 안에서도 햄버거 단추로 펼치고 접을 수 있다(231번, execOpen) — 이 상태는 기억하지 않아 BI 에 다시 들어오면 접힌 모양부터.
     BI 화면(.xbi)은 메뉴 오른쪽을 덮는다(펼치면 왼쪽 끝이 따라 움직인다 — styles.css). 펼쳐진 메뉴에서 BI 로 들어오면 메뉴가 접히는 움직임에 맞춰 왼쪽 끝이 따라오도록 출발 위치를 알려 준다 */
  const onExec = loc.pathname === "/exec";
  const [execOpen, setExecOpen] = useState(false);
  useEffect(() => setExecOpen(false), [loc.pathname]);
  const narrow = onExec ? !execOpen : collapsed;
  const prevPath = useRef(null);
  useLayoutEffect(() => {
    if (onExec) document.documentElement.style.setProperty("--xbi-from", prevPath.current && prevPath.current !== "/exec" && !collapsed ? "248px" : "68px");
    prevPath.current = loc.pathname;
  }, [loc.pathname]); // eslint-disable-line react-hooks/exhaustive-deps
  // 다른 화면으로 넘어가면 맨 위에서 시작한다 (대시보드 아래쪽에서 아카이브로 갈 때 중간부터 보이지 않게). 뒤로·앞으로 가기는 브라우저가 복원하는 위치를 그대로 둔다
  const navType = useNavigationType();
  useLayoutEffect(() => { if (navType !== "POP" && !loc.state?.keepScroll) window.scrollTo(0, 0); }, [loc.pathname]); // keepScroll: 딜 상세에서 이전·다음 딜로 넘길 때는 보던 위치를 유지 // eslint-disable-line react-hooks/exhaustive-deps

  const review = deals?.filter((d) => d.status === "review") || [];
  const pending = userId ? review.filter((d) => !d.my_grade).length : 0;
  const nudge = sourcingNudge(schedule, userId);

  /* 사용자 유형별 메뉴 — 볼 수 없는 메뉴는 숨기고, 묶음 안의 메뉴가 모두 숨겨지면 묶음 이름도 숨긴다.
     숨긴 화면의 주소로 들어오면 그 유형의 첫 화면으로 보낸다(사용자 목록이 도착하기 전에는 판단하지 않는다) */
  const role = roleOf(me), home = homeOf(me);
  const can = (path) => canOpen(me, path);
  const group = (label, ...items) => { const shown = items.filter(Boolean); return shown.length ? <>{label && <div className="nav-label"><span>{label}</span></div>}{shown}</> : null; };
  const known = !userId || users.length > 0;
  if (known && !canOpen(me, loc.pathname)) return <Navigate to={home} replace />;

  return (
    <div className={`shell ${narrow ? "collapsed" : ""}`}>
      <aside className={`sidebar ${open ? "open" : ""}`}>
        <div className="side-head">
          <button className="btn ghost sm side-toggle" onClick={onExec ? () => setExecOpen((v) => !v) : toggleCollapsed} aria-expanded={!narrow}
            aria-label={narrow ? "메뉴 펼치기" : "메뉴 접기"} title={narrow ? "메뉴 펼치기" : "메뉴 접기"}>
            <Icon name="menu" width={20} />
          </button>
          <Link to={home} className="brand" aria-label="Project Beyond 홈">
            <div className="brand-mark">딜</div>
            <div className="brand-text"><div className="brand-name">Project Beyond</div><div className="brand-sub">PLUS 상품 개발</div></div>
          </Link>
        </div>
        <nav className="nav" aria-label="주 메뉴">
          {group(null,
            can("/") && <NavItem key="/" to="/" end icon="dash" label="대시보드" />,
            can("/bi") && <NavItem key="/bi" to="/bi" icon="bi" label="대시보드2" />,
            can("/exec") && <NavItem key="/exec" to="/exec" icon="exec" label="Executive BI" />,
            can("/deals") && <NavItem key="/deals" to="/deals" icon="archive" label="아카이브"><span className="count">{deals?.length ?? "–"}</span></NavItem>)}
          {group("신규 딜 심사",
            can("/review") && (
              <NavItem key="/review" to="/review" icon="vote" label="심사 보드" className={pending > 0 ? "alert" : ""}
                title={pending > 0 ? `심사 보드 · 내 투표 대기 ${pending}건` : undefined}>
                {pending > 0 && <span className="count" title="내 투표 대기">{pending}</span>}
              </NavItem>),
            can("/new") && (
              <NavItem key="/new" to="/new" icon="plus" label="상품 등록" className={nudge ? "nudge alert" : ""}
                title={nudge ? `딜소싱 마감 ${fmtMD(nudge.date)}: 이번 회차에 아직 딜을 등록하지 않았습니다` : undefined}>
                {nudge && <span className="dday urgent">{fmtDday(nudge.dday)}</span>}
              </NavItem>))}
          {group("경영진 보고", can("/issues") && <NavItem key="/issues" to="/issues" icon="msg" label="이슈 보고" />)}
          {group("인사이트",
            can("/feed") && <NavItem key="/feed" to="/feed" icon="globe" label="글로벌 딜 피드" />,
            can("/people") && <NavItem key="/people" to="/people" icon="users" label="담당자" />)}
          {group("관리", can("/admin") && <NavItem key="/admin" to="/admin" icon="cal" label="관리자 · 일정" />)}
        </nav>
        <div className="side-sched" aria-label="다가오는 일정">
          <h6>다가오는 일정</h6>
          {Object.entries(SCHEDULE_KINDS).map(([kind, label]) => {
            const e = upcomingEvent(schedule, kind);
            const n = e ? ddayOf(e.date) : null;
            const d = e ? parseYmd(e.date) : null;
            const hot = e && n <= 1;
            return (
              <Link to={can("/admin") ? "/admin" : home} key={kind} className="sched-row"
                title={[label, e ? `${fmtMD(e.date)} (${fmtDday(n)})` : "미정", e?.note].filter(Boolean).join(" · ")}>
                <span className={`cal-chip ${hot ? "hot" : ""}`} aria-hidden="true">
                  {d ? <><small>{d.getMonth() + 1}월</small><b>{d.getDate()}</b></> : <b>–</b>}
                </span>
                <span className="txt"><span className="lbl">{label}</span><span className="dt">{d ? `${WEEKDAYS[d.getDay()]}요일` : "미정"}</span></span>
                {e && <span className={`dday ${hot ? "urgent" : ""}`}>{fmtDday(n)}</span>}
              </Link>
            );
          })}
        </div>
        <div className="sidebar-foot" title={me ? `${me.name}님으로 작업 중` : "담당자를 선택하세요"}>
          <Avatar name={me?.name} /><span>{me ? `${me.name}님으로 작업 중` : "담당자를 선택하세요"}</span>
        </div>
      </aside>
      {open && <div className="scrim" onClick={() => setOpen(false)} />}
      <div className="main">
        <Topbar onMenu={() => setOpen(true)} search={can("/deals")} />
        <main className="content"><Outlet /></main>
      </div>
      {role !== "exec" && <Tutorial />}{/* 키보드 T — 상품 등록 튜토리얼. 경영진에게는 해당 메뉴가 없어 띄우지 않는다 */}
    </div>
  );
}

/* 메뉴 한 줄 — 현재 위치는 채움(fill) 아이콘, 나머지는 선(regular) 아이콘 */
/* label 은 접힌 상태에서 숨겨지므로 title(툴팁)로도 남긴다. children 은 오른쪽 배지(건수·D-day) */
function NavItem({ to, end, icon, label, className = "", title, children }) {
  return (
    <NavLink to={to} end={end} title={title || label} className={({ isActive }) => `${isActive ? "active" : ""} ${className}`}>
      {({ isActive }) => <><Icon name={icon} weight={isActive ? "fill" : "regular"} /><span className="lbl">{label}</span>{children}</>}
    </NavLink>
  );
}

const COLLAPSE_KEY = "da.sidebar.collapsed";
const WEEKDAYS = ["일", "월", "화", "수", "목", "금", "토"];

function Topbar({ onMenu, search: showSearch = true }) {
  const nav = useNavigate();
  const loc = useLocation();
  const [q, setQ] = useState("");
  const { theme, setTheme } = useApp();
  const onDeals = loc.pathname === "/deals";
  // 주소의 검색어와 맞춘다 — 아카이브 안의 검색창·필터 초기화로 바뀌거나 다른 화면으로 나가면 따라간다
  useEffect(() => { setQ(onDeals ? new URLSearchParams(loc.search).get("q") || "" : ""); }, [onDeals, loc.search]);
  // 글자가 바뀔 때마다 바로 아카이브에 필터 적용 (엔터 불필요). 아카이브 안에서는 다른 필터를 유지하고 기록을 쌓지 않는다
  const search = (v) => {
    setQ(v);
    if (!onDeals && !v) return;
    const sp = new URLSearchParams(onDeals ? loc.search : "");
    v ? sp.set("q", v) : sp.delete("q");
    nav({ pathname: "/deals", search: sp.toString() }, { replace: onDeals });
  };
  const isDark = theme === "dark" || (theme === "system" && window.matchMedia?.("(prefers-color-scheme: dark)").matches);
  return (
    <header className="topbar">
      <button className="btn ghost sm menu-btn" onClick={onMenu} aria-label="메뉴 열기"><Icon name="menu" /></button>
      {showSearch && (
        <form className="search" role="search" onSubmit={(e) => { e.preventDefault(); search(q); }}>
          <Icon name="search" />
          <input type="search" placeholder="딜 이름 · 사례 · 리스크 · 담당자 검색" value={q} onChange={(e) => search(e.target.value)} aria-label="딜 검색" />
        </form>
      )}
      <div className="spacer" />
      <button className="btn ghost sm" onClick={() => setTheme(isDark ? "light" : "dark")} aria-label={isDark ? "라이트 모드" : "다크 모드"}>
        <Icon name={isDark ? "sun" : "moon"} />
      </button>
      <UserPicker />
    </header>
  );
}

export function UserPicker() {
  const { users, me, setUserId, reloadUsers, toast } = useApp();
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [editAvatar, setEditAvatar] = useState(false);
  const ref = useRef(null);
  useEffect(() => {
    const h = (e) => ref.current && !ref.current.contains(e.target) && setOpen(false);
    document.addEventListener("mousedown", h);
    return () => document.removeEventListener("mousedown", h);
  }, []);
  // 처음 방문 시 바로 선택하도록 열어 둔다
  useEffect(() => { if (users.length && !me) setOpen(true); }, [users.length, me]);

  const add = async (e) => {
    e.preventDefault();
    if (!name.trim()) return;
    try {
      const u = await api.addUser(name.trim());
      await reloadUsers();
      setUserId(u.id);
      setName("");
      setOpen(false);
      toast(`${u.name}님을 추가했습니다`);
    } catch (err) { toast(err.message, "error"); }
  };

  return (
    <div className="user-pick" ref={ref}>
      <button onClick={() => setOpen((v) => !v)} aria-haspopup="menu" aria-expanded={open}>
        <Avatar name={me?.name || "?"} />
        <span style={{ fontWeight: 600 }}>{me ? me.name : "담당자 선택"}</span>
      </button>
      {me && <button type="button" className="gear" onClick={() => { setOpen(false); setEditAvatar(true); }} title="썸네일 · 등급 색 바꾸기" aria-label="내 썸네일 · 등급 색 바꾸기"><Icon name="gear" width={17} /></button>}
      {/* 창은 body 에 띄운다 — 위쪽 바 안에 두면 바의 흐림 효과 때문에 화면 전체가 아니라 바 안에 갇힌다 */}
      {editAvatar && me && createPortal(<AvatarEditor user={me} onClose={() => setEditAvatar(false)} />, document.body)}
      {open && (
        <div className="popover" role="menu">
          <div className="muted" style={{ fontSize: 13, padding: "4px 8px" }}>누구로 작업할까요? (로그인 도입 전 임시 선택)</div>
          {users.map((u) => (
            <button key={u.id} role="menuitem" className={`item ${me?.id === u.id ? "on" : ""}`} onClick={() => { setUserId(u.id); setOpen(false); }}>
              <Avatar name={u.name} />{u.name}<span className="muted" style={{ marginLeft: "auto", fontSize: 13 }}>딜 {u.deal_count}</span>
            </button>
          ))}
          <hr />
          <form className="add" onSubmit={add}>
            <input placeholder="새 담당자 이름" value={name} onChange={(e) => setName(e.target.value)} aria-label="새 담당자 이름" />
            <button className="btn sm">추가</button>
          </form>
        </div>
      )}
    </div>
  );
}
