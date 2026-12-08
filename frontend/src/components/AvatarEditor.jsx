/* 썸네일(프로필 사진) 바꾸기 + 등급 색 테마 고르기 — 위쪽 담당자 이름 옆 톱니바퀴에서 연다.
   등급 색 테마는 누르는 즉시 적용되고 사용자별로 이 브라우저에 기억된다(저장 단추와 무관 — context.jsx gradeTheme).
   사진을 넣는 방법 세 가지: 붙여넣기(Ctrl+V) · 파일 선택 · 끌어다 놓기.
   올리기 전에 브라우저에서 가운데를 정사각형으로 잘라 SIZE px 로 줄인다 — 서버에는 작은 그림(data URL)만 저장된다. */
import { useEffect, useRef, useState } from "react";
import { GRADE_THEME_NAMES, useApp } from "../context.jsx";
import { api } from "../api.js";
import { initials } from "../lib.js";
import { Modal } from "./ui.jsx";

const SIZE = 192;

/* 어떤 크기·비율의 사진이든 가로세로 비율은 건드리지 않고, 짧은 변을 한 변으로 하는 가운데 정사각형만 잘라 낸다
   (가로로 길면 좌우를, 세로로 길면 위아래를 같은 만큼 버린다). 그 정사각형을 SIZE px 로 줄여(작으면 키워) 저장한다. */
async function toSquare(file) {
  const src = await (window.createImageBitmap ? createImageBitmap(file) : new Promise((ok, no) => {
    const im = new Image();
    im.onload = () => ok(im);
    im.onerror = no;
    im.src = URL.createObjectURL(file);
  }));
  const side = Math.min(src.width, src.height);
  if (!side) throw new Error("empty");
  const cv = document.createElement("canvas");
  cv.width = cv.height = SIZE;
  const ctx = cv.getContext("2d");
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(src, (src.width - side) / 2, (src.height - side) / 2, side, side, 0, 0, SIZE, SIZE);
  const webp = cv.toDataURL("image/webp", 0.86);
  return webp.startsWith("data:image/webp") ? webp : cv.toDataURL("image/jpeg", 0.86); // webp 로 못 만드는 브라우저는 jpeg
}

export default function AvatarEditor({ user, onClose }) {
  const { run, reloadUsers, gradeTheme, setGradeTheme } = useApp();
  const [img, setImg] = useState(user.avatar || null); // 미리보기(data URL) — null 이면 이름 글자
  const [dirty, setDirty] = useState(false);
  const [over, setOver] = useState(false);
  const [err, setErr] = useState(null);
  const [busy, setBusy] = useState(false);
  const fileRef = useRef(null);

  const take = async (file) => {
    if (!file) return;
    if (!file.type.startsWith("image/")) return setErr("이미지 파일만 쓸 수 있습니다");
    try { setImg(await toSquare(file)); setDirty(true); setErr(null); }
    catch { setErr("이미지를 읽지 못했습니다. 다른 파일로 해 보세요"); }
  };

  // 창이 떠 있는 동안에는 어디서 붙여넣어도 받는다
  useEffect(() => {
    const onPaste = (e) => {
      const item = [...(e.clipboardData?.items || [])].find((i) => i.type.startsWith("image/"));
      if (item) { e.preventDefault(); take(item.getAsFile()); }
      else setErr("클립보드에 이미지가 없습니다");
    };
    window.addEventListener("paste", onPaste);
    return () => window.removeEventListener("paste", onPaste);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const save = async () => {
    setBusy(true);
    const ok = await run(() => api.setAvatar(user.id, img), img ? "썸네일을 바꿨습니다" : "썸네일을 기본으로 되돌렸습니다");
    setBusy(false);
    if (ok) { await reloadUsers(); onClose(); }
  };

  return (
    <Modal title={`${user.name}님의 썸네일 · 등급 색`} onClose={onClose}
      footer={img && <button type="button" className="btn ghost" style={{ marginRight: "auto" }} onClick={() => { setImg(null); setDirty(true); setErr(null); }}>기본으로 되돌리기</button>}>
      <div className={`av-drop ${over ? "over" : ""}`}
        onDragOver={(e) => { e.preventDefault(); setOver(true); }} onDragLeave={() => setOver(false)}
        onDrop={(e) => { e.preventDefault(); setOver(false); take(e.dataTransfer.files?.[0]); }}>
        <span className="av-preview" aria-label="미리보기">{img ? <img src={img} alt="" /> : initials(user.name)}</span>
        <div className="av-how">
          <b>사진을 여기에 끌어다 놓거나, 붙여넣으세요</b>
          <span>복사한 이미지는 Ctrl+V 로 바로 들어갑니다. 가운데를 정사각형으로 잘라 씁니다.</span>
          <button type="button" className="btn sm" onClick={() => fileRef.current?.click()}>파일에서 고르기</button>
          <input ref={fileRef} type="file" accept="image/*" hidden onChange={(e) => { take(e.target.files?.[0]); e.target.value = ""; }} />
        </div>
        {/* 저장은 사진 칸 안 오른쪽 아래에("파일에서 고르기"와 같은 높이 · 크기) — 취소 단추는 두지 않는다(닫기는 위의 X · 바깥 누르기, 228번) */}
        <button type="button" className="btn dark sm av-save" disabled={!dirty || busy} onClick={save}>저장</button>
      </div>
      {err && <p className="av-err" role="alert">{err}</p>}
      <div className="av-theme">
        <div className="av-theme-head"><b>등급 색 테마</b><span>누르면 바로 바뀌고, 이 브라우저에 {user.name}님 것으로 기억됩니다</span></div>
        <div className="seg gt-pick" role="radiogroup" aria-label="등급 색 테마">
          {GRADE_THEME_NAMES.map(([id, name, title]) => (
            <button key={id} type="button" role="radio" aria-checked={gradeTheme === id} className={gradeTheme === id ? "on" : ""} onClick={() => setGradeTheme(id)} title={title}>
              <span className="sw" data-grade={id} aria-hidden="true"><i /><i /><i /><i /></span>{name}
            </button>
          ))}
        </div>
      </div>
    </Modal>
  );
}
