/* 상품 등록 / 편집 — 이력서처럼 정해진 항목을 채우면 구조화된 데이터로 축적된다.
   신규 등록 시 작성 중 내용은 브라우저에 자동 보관(새로고침해도 유지)되고,
   '임시저장'을 누르면 상품명으로 목록에 남아 왼쪽 단계 목록 아래에서 다시 열 수 있다(첨부 파일 제외).
   임시저장 목록은 서버에 담당자별로 저장한다 — 다른 기기에서도 본인 것이 보이고, 다른 담당자에게는 보이지 않는다(backend routes/drafts.js).
   작성 중 내용(자동 보관)만 이 브라우저에 담당자별로 둔다.
   '슬라이드 업로드'에 딜 심사 노트(.pptx, 딜 1건 = 2장)를 넣으면 장표를 읽어 딜마다 임시저장 항목을 만든다(slides.js). */
import { cloneElement, isValidElement, useEffect, useId, useMemo, useRef, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { useApp } from "../context.jsx";
import { api } from "../api.js";
import { GRADE_IDS, fmtSize, splitCases } from "../lib.js";
import { Radar } from "../components/charts.jsx";
import { Icon, Loading, Modal } from "../components/ui.jsx";
import { PlanView, SlidesButton } from "../components/Slides.jsx";
import { readDeals } from "../slides.js";
import Select from "../components/Select.jsx";

const DRAFT_KEY = "da.draft";     // 작성 중인 화면 그대로(자동) — 실제 키는 담당자별: da.draft.u{담당자 id}
const DRAFTS_KEY = "da.drafts";   // 예전에 브라우저에 두던 임시저장 목록 [{ id, name, saved_at, data }] (da.drafts.u{담당자 id}) — 지금은 서버로 옮기고 지운다
const keyOf = (base, uid) => `${base}.u${uid || 0}`;   // 담당자를 고르지 않은 상태는 u0
const EMPTY = {
  draft_id: "",                   // 임시저장 목록에서 연 글이면 그 id
  name: "", category: "", subcategory: "", region: "", vehicle: "", sourcing_model: "", tags: "",
  summary: "", structure: "", cases_overseas: "", cases_domestic: "",
  target_return: "", horizon: "", liquidity_terms: "", min_ticket: "",
  risks: "", next_action: "", grade: "", grade_reason: "", metrics: {},
  need: "", need_sub: "", needs_rest: [], // 전략관점 — 주 접점 니즈 · 그 키워드 · 함께 닿는 나머지 니즈(수정 화면에서 그대로 보존)
  plan: null, slides: null,       // 슬라이드 업로드로 들어온 상품화 방안(2쪽 요약) · 원본 슬라이드 도형
};

const fromDeal = (d) => {
  const cs = splitCases(d.cases);
  return {
    ...EMPTY,
    ...Object.fromEntries(Object.keys(EMPTY).filter((k) => d[k] != null).map((k) => [k, d[k]])),
    tags: (d.tags || []).join(", "),
    cases_overseas: cs.find((c) => c.tag !== "국내")?.body || "",
    cases_domestic: cs.find((c) => c.tag === "국내")?.body || "",
    metrics: d.metrics || {},
    need: d.needs?.[0] || "", need_sub: d.need_sub || "", needs_rest: (d.needs || []).slice(1),
  };
};

const readDraft = (uid) => { try { return JSON.parse(localStorage.getItem(keyOf(DRAFT_KEY, uid))) || null; } catch { return null; } };
const writeDraft = (uid, v) => { try { v ? localStorage.setItem(keyOf(DRAFT_KEY, uid), JSON.stringify(v)) : localStorage.removeItem(keyOf(DRAFT_KEY, uid)); } catch { /* 저장 불가 */ } };

const readDrafts = (uid) => { try { const v = JSON.parse(localStorage.getItem(keyOf(DRAFTS_KEY, uid))); return Array.isArray(v) ? v : []; } catch { return []; } };
/* 담당자 구분 없이 저장하던 예전 값(da.draft · da.drafts)은 주인을 알 수 없다 — 그 뒤 이 브라우저에서 처음 상품 등록 화면을 연 담당자의 것으로 한 번 옮긴다 */
const adoptLegacy = (uid) => {
  if (!uid) return;
  try {
    for (const base of [DRAFT_KEY, DRAFTS_KEY]) {
      const old = localStorage.getItem(base);
      if (old == null) continue;
      const k = keyOf(base, uid), cur = localStorage.getItem(k);
      if (base === DRAFTS_KEY && cur) localStorage.setItem(k, JSON.stringify([...JSON.parse(cur), ...JSON.parse(old)]));
      else if (!cur) localStorage.setItem(k, old);
      localStorage.removeItem(base);
    }
  } catch { /* 저장 불가 · 깨진 값 — 그대로 둔다 */ }
};
/* 내용 비교 — 키 순서는 무시한다(서버에서 돌아온 값은 키 순서가 달라진다) */
const canon = (v) => (Array.isArray(v) ? v.map(canon) : v && typeof v === "object" ? Object.fromEntries(Object.keys(v).sort().map((k) => [k, canon(v[k])])) : v);
const same = (a, b) => JSON.stringify(canon(a)) === JSON.stringify(canon(b));
const fmtSaved = (t) => new Date(t).toLocaleString("ko-KR", { month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit" });

/* 신규 등록 화면은 담당자가 바뀌면 새로 만든다 — 앞사람이 쓰던 내용·임시저장이 화면에 남지 않게 */
export default function DealForm() {
  const { id } = useParams();
  const { userId } = useApp();
  return <DealFormBody key={id ? "edit" : `new-${userId || 0}`} />;
}

function DealFormBody() {
  const { id } = useParams();
  const isEdit = !!id;
  const { meta, reloadMeta, userId, run, reloadDeals, toast } = useApp();
  const nav = useNavigate();
  const [f, setF] = useState(() => { if (isEdit) return null; adoptLegacy(userId); return { ...EMPTY, ...(readDraft(userId) || {}) }; });
  const [files, setFiles] = useState([]);
  const [drafts, setDrafts] = useState([]);            // 서버의 내 임시저장 목록 [{ id, name, saved_at }] — 본문은 열 때 받는다
  const [base, setBase] = useState(undefined);         // 지금 연 임시저장의 저장된 내용(받기 전에는 undefined)
  const [saving, setSaving] = useState(false);
  const fileInput = useRef(null);
  const slideInput = useRef(null);
  const [slideOver, setSlideOver] = useState(false);
  const [slideBusy, setSlideBusy] = useState(false);
  const [slideAsk, setSlideAsk] = useState(null); // 기존 임시저장을 지울지 묻는 동안 들고 있는 파일
  const [useAi, setUseAi] = useState(false);

  useEffect(() => { if (isEdit) api.deal(id).then((d) => setF(fromDeal(d))).catch((e) => toast(e.message, "error")); }, [id, isEdit, toast]);
  useEffect(() => { if (!isEdit && f) writeDraft(userId, f); }, [f, isEdit, userId]);

  // 임시저장 목록을 서버에서 받는다. 예전에 이 브라우저에만 두던 것이 있으면 먼저 서버로 옮기고 지운다
  useEffect(() => {
    if (isEdit || !userId) return;
    let off = false;
    (async () => {
      try {
        const old = readDrafts(userId);
        if (old.length) {
          const have = new Set((await api.drafts()).map((d) => d.id));
          for (const d of old) if (d?.id && d.data && !have.has(d.id)) await api.saveDraft(d.id, { name: d.name, data: d.data, saved_at: d.saved_at });
          try { localStorage.removeItem(keyOf(DRAFTS_KEY, userId)); } catch { /* 저장 불가 */ }
        }
        const list = await api.drafts();
        if (off) return;
        setDrafts(list);
        // 새로고침 전에 열어 둔 임시저장 — 저장된 내용을 받아 두어야 '수정 중'인지 알 수 있다. 다른 기기에서 지워졌으면 연결을 끊는다
        const did = readDraft(userId)?.draft_id;
        if (did && list.some((d) => d.id === did)) { const d = await api.draft(did); if (!off) setBase({ ...EMPTY, ...d.data, draft_id: did }); }
        else if (did) setF((x) => (x.draft_id === did ? { ...x, draft_id: "" } : x));
      } catch (e) { if (!off) toast(`임시저장 목록을 불러오지 못했습니다: ${e.message}`, "error"); }
    })();
    return () => { off = true; };
  }, [isEdit, userId, toast]);

  const set = (k) => (e) => setF((x) => ({ ...x, [k]: e?.target ? e.target.value : e }));
  const cat = meta?.categories.find((c) => c.id === f?.category);
  /* 분류 추가(234번) — 대분류 · 소분류 목록 맨 아래의 "+ 새 … 추가"를 고르면 그 자리가 이름 입력 칸으로 바뀐다. 추가하면 목록을 다시 받아 그 항목을 고른 상태로 둔다 */
  const [adding, setAdding] = useState(null); // null | "cat" | "sub"
  const addCat = async (name) => {
    const made = await run(() => api.addCategory(name, adding === "sub" ? f.category : null), adding === "sub" ? "소분류를 추가했습니다" : "대분류를 추가했습니다");
    if (!made) return;
    await reloadMeta();
    setF((x) => (made.parent ? { ...x, subcategory: made.id } : { ...x, category: made.id, subcategory: "" }));
    setAdding(null);
  };
  const need = meta?.needs?.find((n) => n.id === f?.need);

  const done = useMemo(() => {
    if (!f || !meta) return {};
    return {
      basic: !!(f.name && f.category && f.subcategory),
      overview: !!f.summary,
      cases: !!(f.cases_overseas || f.cases_domestic || f.target_return),
      risk: !!f.risks,
      // 평가 = 6대 지표 전부 + 내 등급(TBD 도 고른 것으로 본다). 수정 화면에는 등급 칸이 없어 지표만 본다
      eval: meta.metrics.every((m) => f.metrics[m.id]) && (isEdit || !!f.grade),
    };
  }, [f, meta, isEdit]);

  if (!meta || !f) return <Loading />;

  const steps = [
    ["basic", "기본 정보"], ["overview", "상품 개요"], ["cases", "사례 · 조건"], ["risk", "리스크"], ["eval", "평가"],
    ...(!isEdit ? [["files", "첨부"]] : []),
  ];

  const submit = async (e) => {
    e.preventDefault();
    if (!done.basic) { toast("상품명과 대분류·소분류는 필수입니다", "error"); document.getElementById("sec-basic")?.scrollIntoView({ behavior: "smooth" }); return; }
    const cases = [f.cases_overseas.trim(), f.cases_domestic.trim() && `국내: ${f.cases_domestic.trim()}`].filter(Boolean).join(" / ");
    const payload = {
      name: f.name, category: f.category, subcategory: f.subcategory, region: f.region, vehicle: f.vehicle,
      sourcing_model: f.sourcing_model, summary: f.summary, structure: f.structure, cases,
      target_return: f.target_return, horizon: f.horizon, liquidity_terms: f.liquidity_terms, min_ticket: f.min_ticket,
      risks: f.risks, next_action: f.next_action, grade_reason: f.grade_reason,
      tags: f.tags.split(",").map((t) => t.trim()).filter(Boolean),
      metrics: f.metrics,
      // 전략관점 — 주 접점을 고르면 맨 앞에 두고 나머지 니즈는 그대로. 새 딜에서 고르지 않았으면 보내지 않는다(니즈 미지정)
      ...(f.need || isEdit ? { needs: f.need ? [f.need, ...(f.needs_rest || []).filter((n) => n !== f.need)] : [], need_sub: (need?.subs || []).some((s) => s.id === f.need_sub) ? f.need_sub : null } : {}),
      plan: f.plan, slides: f.plan ? f.slides : null,
      ...(!isEdit && GRADE_IDS.includes(f.grade) ? { grade: f.grade } : {}), // TBD 는 등급 없이(투표 없이) 등록
    };
    setSaving(true);
    const out = await run(async () => {
      const d = isEdit ? await api.updateDeal(id, payload) : await api.createDeal(payload);
      if (!isEdit && files.length) await api.upload(d.id, files);
      return d;
    }, isEdit ? "저장했습니다" : "딜을 등록했습니다 — 심사 보드에서 투표를 받을 수 있어요");
    setSaving(false);
    if (out) {
      if (!isEdit) { writeDraft(userId, null); if (f.draft_id) await api.deleteDraft(f.draft_id).catch(() => {}); }
      await reloadDeals();
      nav(`/deals/${out.id}`);
    }
  };

  // 임시저장하지 않은 변경이 있는지 — 다른 글을 열거나 새로 쓰기 전에 확인한다. 저장된 내용을 아직 받지 못했으면 바뀐 것으로 본다
  const savedDraft = drafts.find((d) => d.id === f.draft_id);
  const dirty = savedDraft ? !base || !same(base, f) : !same({ ...f, draft_id: "" }, EMPTY);

  const saveDraft = async () => {
    const did = savedDraft ? f.draft_id : `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    const data = { ...f, draft_id: did };
    const item = await run(() => api.saveDraft(did, { name: f.name.trim() || "(제목 없음)", data }));
    if (!item) return;
    setDrafts((list) => [item, ...list.filter((d) => d.id !== did)]);
    setF(data); setBase(data);
    toast(`'${item.name}' 임시저장했습니다${files.length ? " (첨부 파일은 저장되지 않습니다)" : ""}`);
  };
  const openDraft = async (d) => {
    if (d.id === f.draft_id && !dirty) return;
    if (dirty && !confirm("임시저장하지 않은 내용은 사라집니다. 불러올까요?")) return;
    const got = await run(() => api.draft(d.id));
    if (!got) return;
    const data = { ...EMPTY, ...got.data, draft_id: d.id };
    setF(data); setBase(data);
    setFiles([]);
    window.scrollTo({ top: 0, behavior: "smooth" });
  };
  const removeDraft = async (d) => {
    if (!confirm(`임시저장한 '${d.name}'을(를) 삭제할까요?`)) return;
    if (!(await run(() => api.deleteDraft(d.id)))) return;
    setDrafts((list) => list.filter((x) => x.id !== d.id));
    if (d.id === f.draft_id) setF((x) => ({ ...x, draft_id: "" }));
  };

  // ---------- 슬라이드 업로드 ----------
  const pickSlide = (file) => {
    if (!file || slideBusy) return;
    if (!userId) { toast("먼저 오른쪽 위에서 담당자를 선택하세요", "error"); return; }
    const ext = file.name.split(".").pop().toLowerCase();
    if (ext !== "pptx") {
      toast(ext === "ppt" || ext === "pdf" ? `.${ext} 파일은 읽을 수 없습니다. PowerPoint에서 .pptx 로 저장해 올려 주세요` : "PowerPoint(.pptx) 파일만 올릴 수 있습니다", "error");
      return;
    }
    if (drafts.length || dirty) setSlideAsk(file); else loadSlide(file);
  };
  const loadSlide = async (file) => {
    setSlideAsk(null);
    setSlideBusy(true);
    try {
      const deals = await readDeals(file);
      if (!deals.length) { toast("슬라이드에서 딜을 찾지 못했습니다. 딜 심사 노트 양식(딜 1건 = 2장)인지 확인해 주세요", "error"); return; }
      let aiFailed = 0;
      if (useAi && meta.ai_fill) {
        for (const d of deals) {
          try {
            const s = await api.slideSuggest(d.text);
            d.fields = { ...d.fields, ...Object.fromEntries(Object.entries(s).filter(([k, v]) => k !== "tags" && v && !d.fields[k])), tags: (s.tags || []).join(", ") };
          } catch { aiFailed++; }
        }
      }
      const now = Date.now();
      const items = deals.map((d, i) => {
        const did = `${now}-s${i}`;
        return { id: did, name: d.fields.name, saved_at: new Date(now).toISOString(), data: { ...EMPTY, ...d.fields, plan: d.plan, slides: d.slides, draft_id: did } };
      });
      // 서버의 내 임시저장을 비우고 슬라이드의 딜로 다시 채운다
      await api.clearDrafts();
      const saved = [];
      for (const it of items) saved.push(await api.saveDraft(it.id, { name: it.name, data: it.data, saved_at: it.saved_at }));   // 같은 시각으로 넣어 슬라이드 순서대로 보이게
      setDrafts(saved);
      setF(items[0].data); setBase(items[0].data);
      setFiles([]);
      window.scrollTo({ top: 0, behavior: "smooth" });
      toast(`슬라이드에서 딜 ${items.length}건을 불러왔습니다${aiFailed ? ` (AI 추천 ${aiFailed}건 실패)` : ""} — 분류·평가를 채운 뒤 등록하세요`);
    } catch (e) {
      toast(`슬라이드를 읽지 못했습니다: ${e.message}`, "error");
      api.drafts().then(setDrafts).catch(() => {});   // 서버에 반쯤 반영됐을 수 있으니 목록을 다시 맞춘다
    } finally {
      setSlideBusy(false);
    }
  };

  const resetDraft = () => {
    if (dirty && !confirm("임시저장하지 않은 내용은 사라집니다. 새로 쓸까요?")) return;
    writeDraft(userId, null); setF({ ...EMPTY }); setFiles([]);
  };

  return (
    <form onSubmit={submit}>
      <div className="page-head">
        <div>
          <h1>{isEdit ? "딜 편집" : "신규 상품 등록"}</h1>
          <p className="sub">{isEdit ? "변경 사항은 저장 즉시 모든 담당자에게 반영됩니다" : "검토한 딜을 정해진 양식으로 등록하면 '심사중' 상태로 다른 담당자의 투표·질문을 받습니다"}</p>
        </div>
        {!isEdit && <div className="actions"><button type="button" className="btn ghost" onClick={resetDraft}>새로 쓰기</button></div>}
      </div>

      <div className="form-layout">
        <div className="form-side">
        <nav className="card steps" aria-label="작성 단계">
          {steps.map(([k, label], i) => (
            <a key={k} href={`#sec-${k}`} className={done[k] || (k === "files" && files.length) ? "done" : ""}
              onClick={(e) => { e.preventDefault(); document.getElementById(`sec-${k}`)?.scrollIntoView({ behavior: "smooth" }); }}>
              <span className="num">{done[k] || (k === "files" && files.length) ? "✓" : i + 1}</span>{label}
            </a>
          ))}
        </nav>
        {!isEdit && (
          <section className="card slide-up" aria-label="슬라이드 업로드">
            <h6>슬라이드 업로드</h6>
            <div className={`dropzone ${slideOver ? "over" : ""}`} role="button" tabIndex={0} aria-busy={slideBusy}
              onClick={() => slideInput.current?.click()}
              onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && (e.preventDefault(), slideInput.current?.click())}
              onDragOver={(e) => { e.preventDefault(); setSlideOver(true); }}
              onDragLeave={() => setSlideOver(false)}
              onDrop={(e) => { e.preventDefault(); setSlideOver(false); pickSlide(e.dataTransfer.files[0]); }}>
              <Icon name="clip" width={15} style={{ verticalAlign: "-3px" }} /> {slideBusy ? "읽는 중…" : "pptx 를 끌어다 놓거나 클릭"}
            </div>
            <input ref={slideInput} type="file" accept=".pptx,.ppt,.pdf" hidden onChange={(e) => { pickSlide(e.target.files[0]); e.target.value = ""; }} />
            <p className="none">딜 심사 노트(딜 1건 = 2장)를 읽어 딜마다 임시저장 항목을 만듭니다.</p>
            {meta.ai_fill && (
              <label className="ai-opt" title="슬라이드 글 내용이 Anthropic API로 전송됩니다">
                <input type="checkbox" checked={useAi} onChange={(e) => setUseAi(e.target.checked)} />
                <span>AI로 분류·지역·태그 추천 <em>(내용이 외부 API로 전송됨)</em></span>
              </label>
            )}
          </section>
        )}
        {!isEdit && (
          <section className="card drafts" aria-label="임시저장 목록">
            <h6>임시저장 <span>{drafts.length}</span></h6>
            {drafts.length === 0 && <p className="none">아직 없습니다. 아래 '임시저장'을 누르면 여기에 상품명으로 남습니다.</p>}
            {drafts.map((d) => (
              <div key={d.id} className={`draft ${d.id === f.draft_id ? "on" : ""}`}>
                <button type="button" className="open" onClick={() => openDraft(d)} title={`${d.name} 불러오기`}>
                  <span className="nm">{d.name}</span>
                  <span className="dt">{fmtSaved(d.saved_at)}{d.id === f.draft_id && (dirty ? " · 수정 중" : " · 열려 있음")}</span>
                </button>
                <button type="button" className="btn ghost sm" onClick={() => removeDraft(d)} aria-label={`${d.name} 삭제`}><Icon name="trash" width={15} /></button>
              </div>
            ))}
          </section>
        )}
        </div>

        <div className="card">
          <section className="form-sec" id="sec-basic">
            <h3>1. 기본 정보</h3>
            <p className="desc">어떤 상품인지, 어디에 분류되는지</p>
            <div className="fields">
              <Field label="상품명" req full><input value={f.name} onChange={set("name")} placeholder="예) ABF 에버그린 펀드" required /></Field>
              <Field label="대분류" req>
                {adding === "cat" ? <AddOption placeholder="새 대분류 이름" onAdd={addCat} onCancel={() => setAdding(null)} /> : (
                  <Select value={f.category} onChange={(e) => (e.target.value === ADD_NEW ? setAdding("cat") : setF((x) => ({ ...x, category: e.target.value, subcategory: "" })))} required>
                    <option value="">선택</option>
                    {meta.categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                    <option value={ADD_NEW}>+ 새 대분류 추가</option>
                  </Select>
                )}
              </Field>
              <Field label="소분류" req help={cat?.desc}>
                {adding === "sub" && cat ? <AddOption placeholder={`${cat.name}의 새 소분류 이름`} onAdd={addCat} onCancel={() => setAdding(null)} /> : (
                  <Select value={f.subcategory} onChange={(e) => (e.target.value === ADD_NEW ? setAdding("sub") : set("subcategory")(e))} required disabled={!cat || adding === "cat"}>
                    <option value="">{cat ? "선택" : "대분류를 먼저 선택"}</option>
                    {cat?.subs.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
                    {cat && <option value={ADD_NEW}>+ 새 소분류 추가</option>}
                  </Select>
                )}
              </Field>
              {meta.needs && (
                <>
                  <Field label="전략관점 · 고객 니즈" help={need?.desc || "고객이 무엇을 원하는가 — 대시보드 전략관점의 묶음"}>
                    <Select value={f.need || ""} onChange={(e) => setF((x) => ({ ...x, need: e.target.value, need_sub: "" }))}>
                      <option value="">선택 안 함</option>
                      {meta.needs.map((n) => <option key={n.id} value={n.id}>{n.name}</option>)}
                    </Select>
                  </Field>
                  <Field label="전략관점 · 키워드">
                    <Select value={f.need_sub || ""} onChange={set("need_sub")} disabled={!need}>
                      <option value="">{need ? "선택 안 함" : "고객 니즈를 먼저 선택"}</option>
                      {need?.subs?.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
                    </Select>
                  </Field>
                </>
              )}
              <Field label="지역" help="주요 사례·투자 대상 지역">
                <Select value={f.region} onChange={set("region")}>
                  <option value="">선택</option>
                  {meta.regions.map((r) => <option key={r}>{r}</option>)}
                </Select>
              </Field>
              <Field label="비히클"><input value={f.vehicle} onChange={set("vehicle")} placeholder="예) 사모 재간접 (FoFs), ETF, 일반사모 투자신탁" /></Field>
              <Field label="태그" help="쉼표로 구분"><input value={f.tags} onChange={set("tags")} placeholder="예) 에버그린, 월분배" /></Field>
            </div>
          </section>

          <section className="form-sec" id="sec-overview">
            <h3>2. 상품 개요</h3>
            <p className="desc">투자자가 무엇을 사고, 어떻게 돈을 버는지</p>
            <div className="fields">
              <Field label="상품 설명" req full help="한두 문장 요약 — 카드와 목록에 노출됩니다">
                <textarea rows={3} value={f.summary} onChange={set("summary")} placeholder="예) 카드·자동차·장비 대출 묶음에 선순위로 대출 → 매달 이자·원금 수취 · 만기 없는 에버그린 · 분기 환매" />
              </Field>
              <Field label="구조 · 수익원" full>
                <textarea rows={4} value={f.structure} onChange={set("structure")} placeholder="거래 구조, 현금흐름, 운용사·수탁사 등" />
              </Field>
            </div>
          </section>

          <section className="form-sec" id="sec-cases">
            <h3>3. 사례 · 핵심 조건</h3>
            <p className="desc">비교 가능한 국내외 선례와 투자 조건</p>
            <div className="fields">
              <Field label="해외 사례" full><textarea rows={3} value={f.cases_overseas} onChange={set("cases_overseas")} placeholder="예) Oaktree OABIX (미국, 2026.1) · 분배수익률 7.3%" /></Field>
              <Field label="국내 사례" full><textarea rows={2} value={f.cases_domestic} onChange={set("cases_domestic")} placeholder="예) 단건·만기형 사모펀드만 존재" /></Field>
              <Field label="기대수익률"><input value={f.target_return} onChange={set("target_return")} placeholder="예) 연 7~8%" /></Field>
              <Field label="투자기간 · 만기"><input value={f.horizon} onChange={set("horizon")} placeholder="예) 만기 없음(에버그린), 6년" /></Field>
              <Field label="유동성 · 환매 조건"><input value={f.liquidity_terms} onChange={set("liquidity_terms")} placeholder="예) 분기 환매, 순자산 5% 한도" /></Field>
              <Field label="최소 투자금액"><input value={f.min_ticket} onChange={set("min_ticket")} placeholder="예) 3억원" /></Field>
            </div>
          </section>

          <section className="form-sec" id="sec-risk">
            <h3>4. 리스크 · 검토사항</h3>
            <div className="fields">
              <Field label="리스크 · 검토사항" full><textarea rows={3} value={f.risks} onChange={set("risks")} placeholder="예) 분기 환매 한도·비유동성, 연체 급증 시 손실, 환율" /></Field>
              <Field label="검토 필요 사항 (Next)" full><textarea rows={2} value={f.next_action} onChange={set("next_action")} placeholder="예) 자산운용사 ETF 상품 담당에게 확인하기" /></Field>
            </div>
          </section>

          <section className="form-sec" id="sec-eval">
            <h3>5. 평가</h3>
            <p className="desc">6대 지표를 1~5점으로 매기면 육각형 차트와 유사 딜 추천에 사용됩니다</p>
            <div className="grid g-2" style={{ alignItems: "center" }}>
              <div>
                {meta.metrics.map((m) => (
                  <div className="metric-row" key={m.id}>
                    <div><div className="mn">{m.name}</div><div className="mh">{m.hint}</div></div>
                    <div className="scale" role="radiogroup" aria-label={m.name}>
                      {[1, 2, 3, 4, 5].map((v) => (
                        <button type="button" key={v} role="radio" aria-checked={f.metrics[m.id] === v}
                          className={f.metrics[m.id] === v ? "on" : f.metrics[m.id] > v ? "fill" : ""}
                          onClick={() => setF((x) => ({ ...x, metrics: { ...x.metrics, [m.id]: v } }))}>{v}</button>
                      ))}
                    </div>
                    <div className="mv">{f.metrics[m.id] ?? "–"}</div>
                  </div>
                ))}
              </div>
              <Radar metrics={meta.metrics} series={[{ name: f.name || "이 딜", values: f.metrics, color: "var(--s1)" }]} size={280} />
            </div>
            <div className="fields mt-16">
              {!isEdit && (
                <Field label="내 등급" help="등록자 본인의 첫 투표로 기록됩니다 · TBD 는 등급을 정하지 않고 등록">
                  <div className="grade-pick" role="radiogroup" aria-label="내 등급">
                    {[...GRADE_IDS, "TBD"].map((g) => (
                      <button type="button" key={g} role="radio" aria-checked={f.grade === g} className={f.grade === g ? "on" : ""}
                        onClick={() => setF((x) => ({ ...x, grade: x.grade === g ? "" : g }))}>{g}</button>
                    ))}
                  </div>
                </Field>
              )}
              <Field label="순위 선정 사유" full><textarea rows={2} value={f.grade_reason} onChange={set("grade_reason")} placeholder="이 등급을 준 이유" /></Field>
            </div>
          </section>

          {f.plan && (
            <section className="form-sec" id="sec-plan">
              <div className="row">
                <h3 style={{ flex: 1 }}>상품화 방안</h3>
                <SlidesButton slides={f.slides} name={f.name} />
                <button type="button" className="btn ghost sm" onClick={() => confirm("슬라이드에서 불러온 상품화 방안과 원본 슬라이드를 이 딜에서 뺄까요?") && setF((x) => ({ ...x, plan: null, slides: null }))}>빼기</button>
              </div>
              <p className="desc">슬라이드 2쪽에서 불러온 내용입니다. 등록하면 딜 상세에 그대로 표시됩니다{f.plan.file ? ` · ${f.plan.file}` : ""}</p>
              <PlanView plan={f.plan} />
            </section>
          )}

          {!isEdit && (
            <section className="form-sec" id="sec-files">
              <h3>6. 첨부 자료</h3>
              <p className="desc">IM·티저·검토 메모 등 원문 파일 (파일당 15MB) — 등록 후에도 상세 화면에서 추가할 수 있습니다</p>
              <div className="dropzone" role="button" tabIndex={0} onClick={() => fileInput.current?.click()}
                onKeyDown={(e) => e.key === "Enter" && fileInput.current?.click()}
                onDragOver={(e) => e.preventDefault()}
                onDrop={(e) => { e.preventDefault(); setFiles((x) => [...x, ...e.dataTransfer.files]); }}>
                <Icon name="clip" width={16} style={{ verticalAlign: "-3px" }} /> 파일을 끌어다 놓거나 클릭해서 선택
              </div>
              <input ref={fileInput} type="file" multiple hidden onChange={(e) => { setFiles((x) => [...x, ...e.target.files]); e.target.value = ""; }} />
              <div className="files mt-8">
                {files.map((file, i) => (
                  <div className="file" key={i}>
                    <Icon name="file" width={18} /><span className="fn">{file.name}</span><span className="fs">{fmtSize(file.size)}</span>
                    <button type="button" className="btn ghost sm" onClick={() => setFiles((x) => x.filter((_, j) => j !== i))} aria-label="제거"><Icon name="trash" /></button>
                  </div>
                ))}
              </div>
            </section>
          )}

          <div className="form-actions">
            {!userId && <span className="muted" style={{ marginRight: "auto", alignSelf: "center" }}>오른쪽 위에서 담당자를 선택해야 등록할 수 있습니다</span>}
            <button type="button" className="btn" onClick={() => nav(-1)}>취소</button>
            {!isEdit && <button type="button" className="btn" onClick={saveDraft} disabled={!dirty}>{savedDraft && !dirty ? "임시저장됨" : "임시저장"}</button>}
            <button className="btn primary" disabled={saving || !userId}>{saving ? "저장 중…" : isEdit ? "저장" : "등록하고 심사 요청"}</button>
          </div>
        </div>
      </div>
      {slideAsk && (
        <Modal title="슬라이드를 불러올까요?" onClose={() => setSlideAsk(null)}
          footer={<><button type="button" className="btn" onClick={() => setSlideAsk(null)}>아니오</button><button type="button" className="btn primary" onClick={() => loadSlide(slideAsk)}>예, 불러오기</button></>}>
          <p>
            <b>{slideAsk.name}</b> 을(를) 불러오면
            {drafts.length > 0 && <> 기존 임시저장 <b>{drafts.length}건이 모두 삭제</b>되고</>}
            {drafts.length > 0 && dirty && ","}
            {dirty && <> 지금 작성 중인 내용이 사라지고</>}
            {" "}슬라이드의 딜로 임시저장 목록을 다시 만듭니다.
          </p>
        </Modal>
      )}
    </form>
  );
}

function Field({ label, req, full, help, children }) {
  const id = useId();
  const isControl = isValidElement(children) && ["input", "textarea", Select].includes(children.type);
  return (
    <div className={`field ${full ? "full" : ""}`}>
      <label htmlFor={isControl ? id : undefined}>{label}{req && <span className="req">*</span>}</label>
      {isControl ? cloneElement(children, { id }) : children}
      {help && <span className="help">{help}</span>}
    </div>
  );
}

/* 분류 목록의 "+ 새 … 추가"를 고르면 선택 칸 자리에 나오는 이름 입력 — Enter 로 추가, Esc 로 취소. 바깥 양식이 제출되지 않게 Enter 를 여기서 받는다 */
const ADD_NEW = "__new__";
function AddOption({ placeholder, onAdd, onCancel }) {
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const go = async () => { if (!name.trim() || busy) return; setBusy(true); await onAdd(name.trim()); setBusy(false); };
  return (
    <div className="add-opt">
      <input autoFocus value={name} maxLength={30} placeholder={placeholder} aria-label={placeholder} onChange={(e) => setName(e.target.value)}
        onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); go(); } else if (e.key === "Escape") { e.stopPropagation(); onCancel(); } }} />
      <button type="button" className="btn dark" disabled={!name.trim() || busy} onClick={go}>추가</button>
      <button type="button" className="btn ghost" onClick={onCancel}>취소</button>
    </div>
  );
}
