/* 키보드 ← → 로 이전·다음 항목으로 넘기기 — 딜 상세, BI 딜 세부 패널.
   글자를 입력하는 중(input · textarea · select · 편집 영역)이거나 펼친 목록·메뉴 안, 조합 키(Ctrl·Alt·Shift·Meta)와 함께일 때는 건드리지 않는다.
   onPrev / onNext 가 없으면(맨 앞·맨 뒤) 그 방향 키는 아무 일도 하지 않는다. */
import { useEffect, useRef } from "react";

export function useArrowNav(onPrev, onNext) {
  const fns = useRef({});
  fns.current = { onPrev, onNext };
  useEffect(() => {
    const h = (e) => {
      if (e.altKey || e.ctrlKey || e.metaKey || e.shiftKey || e.isComposing) return;
      if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
      const t = e.target;
      if (t instanceof HTMLElement && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName) || t.closest('[role="listbox"], [role="menu"]'))) return;
      const fn = e.key === "ArrowLeft" ? fns.current.onPrev : fns.current.onNext;
      if (!fn) return;
      e.preventDefault();
      fn();
    };
    window.addEventListener("keydown", h);
    return () => window.removeEventListener("keydown", h);
  }, []);
}
