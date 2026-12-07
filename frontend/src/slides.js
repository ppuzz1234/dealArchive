/* 슬라이드(.pptx) 읽기 — 'PLUS 딜 심사 노트' 양식: 딜 1건 = 2장.
     1쪽 'A · 딜 이해'      → 신규 상품 등록 항목
     2쪽 'B · 한화 실행 심사' → 상품화 방안(plan)
   파일은 브라우저 안에서만 읽는다(서버·외부로 보내지 않음). 도형 이름이 아니라 위치·글자 크기·소제목으로 읽으므로
   같은 양식이면 문구가 달라도 된다. 양식(소제목 글자 크기, 단 배치)이 바뀌면 toDeal 의 규칙을 고쳐야 한다. */

// ---------- zip (pptx) ----------
async function inflate(bytes) {
  const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream("deflate-raw"));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

async function unzip(buf) {
  const dv = new DataView(buf);
  const u8 = new Uint8Array(buf);
  let eocd = -1;
  for (let i = buf.byteLength - 22; i >= Math.max(0, buf.byteLength - 66000); i--) {
    if (dv.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
  }
  if (eocd < 0) throw new Error("pptx 파일이 아닙니다");
  const count = dv.getUint16(eocd + 10, true);
  let p = dv.getUint32(eocd + 16, true);
  const td = new TextDecoder();
  const entries = new Map();
  for (let i = 0; i < count; i++) {
    if (dv.getUint32(p, true) !== 0x02014b50) break;
    const method = dv.getUint16(p + 10, true);
    const csize = dv.getUint32(p + 20, true);
    const nlen = dv.getUint16(p + 28, true), xlen = dv.getUint16(p + 30, true), clen = dv.getUint16(p + 32, true);
    const local = dv.getUint32(p + 42, true);
    const name = td.decode(u8.subarray(p + 46, p + 46 + nlen));
    entries.set(name, { method, csize, local });
    p += 46 + nlen + xlen + clen;
  }
  const read = async (name) => {
    const e = entries.get(name);
    if (!e) return null;
    const start = e.local + 30 + dv.getUint16(e.local + 26, true) + dv.getUint16(e.local + 28, true);
    const raw = u8.subarray(start, start + e.csize);
    return e.method === 0 ? raw : inflate(raw);
  };
  return { has: (n) => entries.has(n), bytes: read, text: async (n) => { const b = await read(n); return b ? td.decode(b) : null; } };
}

// ---------- pptx → 장별 도형 목록 ----------
const EMU = 12700; // 1pt
const pt = (v) => Math.round((Number(v) / EMU) * 10) / 10;
const kids = (el, local) => (el ? [...el.children].filter((c) => c.localName === local) : []);
const kid = (el, local) => kids(el, local)[0] || null;
const xml = (s) => new DOMParser().parseFromString(s, "application/xml");
const relTarget = (base, target) => {
  const parts = (base.replace(/[^/]+$/, "") + target).split("/");
  const out = [];
  for (const s of parts) { if (s === "..") out.pop(); else if (s !== ".") out.push(s); }
  return out.join("/");
};
const rels = (doc) => Object.fromEntries([...doc.getElementsByTagName("Relationship")].map((r) => [r.getAttribute("Id"), r.getAttribute("Target")]));
const colorOf = (fill) => {
  const c = fill && kid(fill, "srgbClr");
  return c ? `#${c.getAttribute("val")}` : null;
};
const MIME = { png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", gif: "image/gif", svg: "image/svg+xml" };
const b64 = (bytes) => { let s = ""; for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000)); return btoa(s); };

function shapeItem(sp) {
  const spPr = kid(sp, "spPr");
  const xfrm = kid(spPr, "xfrm");
  const off = kid(xfrm, "off"), ext = kid(xfrm, "ext");
  if (!off || !ext) return null;
  const it = { x: pt(off.getAttribute("x")), y: pt(off.getAttribute("y")), w: pt(ext.getAttribute("cx")), h: pt(ext.getAttribute("cy")) };
  const geom = kid(spPr, "prstGeom")?.getAttribute("prst") || "rect";
  if (geom !== "rect") it.g = geom;
  if (geom === "roundRect") {
    const adj = kid(kid(kid(spPr, "prstGeom"), "avLst"), "gd")?.getAttribute("fmla")?.match(/val (\d+)/)?.[1];
    it.r = Math.round((Number(adj ?? 16667) / 100000) * Math.min(it.w, it.h) * 10) / 10;
  }
  const fill = colorOf(kid(spPr, "solidFill"));
  if (fill) it.f = fill;
  const ln = kid(spPr, "ln");
  const lc = ln && colorOf(kid(ln, "solidFill"));
  if (lc) { it.lc = lc; it.lw = Math.max(0.5, pt(ln.getAttribute("w") || 9525)); if (kid(ln, "prstDash")) it.ld = 1; }

  const body = kid(sp, "txBody");
  if (body) {
    const bp = kid(body, "bodyPr");
    const paras = kids(body, "p").map((p) => {
      const runs = [];
      for (const c of p.children) {
        if (c.localName === "br") { runs.push({ t: "\n" }); continue; }
        if (c.localName !== "r") continue;
        const t = kid(c, "t")?.textContent || "";
        if (!t) continue;
        const rp = kid(c, "rPr");
        const run = { t };
        const sz = rp?.getAttribute("sz"); if (sz) run.s = Number(sz) / 100;
        if (rp?.getAttribute("b") === "1") run.b = 1;
        const col = colorOf(kid(rp, "solidFill")); if (col) run.c = col;
        runs.push(run);
      }
      const para = { r: runs };
      const al = kid(p, "pPr")?.getAttribute("algn"); if (al && al !== "l") para.al = al;
      return para;
    });
    if (paras.some((p) => p.r.length)) {
      it.p = paras;
      const an = bp?.getAttribute("anchor"); if (an && an !== "t") it.a = an;
      if (bp?.getAttribute("wrap") === "none") it.nw = 1;
      const ins = ["lIns", "tIns", "rIns", "bIns"].map((k, i) => pt(bp?.getAttribute(k) ?? (i % 2 ? 45720 : 91440)));
      if (ins.some(Boolean)) it.in = ins;
    }
  }
  if (!it.f && !it.lc && !it.p) return null;
  return it;
}

async function readSlide(zip, path) {
  const doc = xml(await zip.text(path));
  const relPath = path.replace(/([^/]+)$/, "_rels/$1.rels");
  const rel = zip.has(relPath) ? rels(xml(await zip.text(relPath))) : {};
  const items = [];
  const walk = async (parent) => {
    for (const el of parent.children) {
      if (el.localName === "sp" || el.localName === "cxnSp") { const it = shapeItem(el); if (it) items.push(it); }
      else if (el.localName === "grpSp") await walk(el);
      else if (el.localName === "pic") {
        const xfrm = kid(kid(el, "spPr"), "xfrm");
        const off = kid(xfrm, "off"), ext = kid(xfrm, "ext");
        const id = kid(kid(el, "blipFill"), "blip")?.getAttribute("r:embed");
        const target = id && rel[id] && relTarget(path, rel[id]);
        const bytes = target && (await zip.bytes(target));
        // 큰 그림은 딜 데이터에 싣지 않는다(브라우저 임시저장·DB 용량)
        if (off && ext && bytes && bytes.length <= 200_000) {
          const mime = MIME[target.split(".").pop().toLowerCase()];
          if (mime) items.push({ x: pt(off.getAttribute("x")), y: pt(off.getAttribute("y")), w: pt(ext.getAttribute("cx")), h: pt(ext.getAttribute("cy")), src: `data:${mime};base64,${b64(bytes)}` });
        }
      }
    }
  };
  const tree = doc.getElementsByTagName("p:spTree")[0];
  if (tree) await walk(tree);
  return items;
}

/* → { w, h, slides: [{ items }] } (단위 pt, 장 순서는 프레젠테이션 순서) */
export async function readPptx(file) {
  const zip = await unzip(await file.arrayBuffer());
  const presText = await zip.text("ppt/presentation.xml");
  if (!presText) throw new Error("PowerPoint(.pptx) 파일이 아닙니다");
  const pres = xml(presText);
  const rel = rels(xml(await zip.text("ppt/_rels/presentation.xml.rels")));
  const sz = pres.getElementsByTagName("p:sldSz")[0];
  const size = { w: pt(sz?.getAttribute("cx") || 12192000), h: pt(sz?.getAttribute("cy") || 6858000) };
  const slides = [];
  for (const id of pres.getElementsByTagName("p:sldId")) {
    const target = rel[id.getAttribute("r:id")];
    if (target) slides.push({ ...size, items: await readSlide(zip, relTarget("ppt/presentation.xml", target)) });
  }
  return slides;
}

// ---------- 장 → 딜 ----------
const PAGE_RE = /\(\s*(\d+)\s*\/\s*(\d+)\s*\)\s*$/;
const isBlank = (s) => !s || /^\[.*\]$/.test(s.trim()); // '[기재]' 같은 빈칸 표시
const val = (s) => { const t = (s || "").trim(); const one = t.length === 3 && t.startsWith("[") && t.endsWith("]"); return one ? t[1] : isBlank(t) ? "" : t; }; // "[상]" → 상, "[기재]" → 빈칸

/* 글 상자만 뽑아 위치·글자 크기와 함께 */
function textsOf(slide) {
  return slide.items.filter((it) => it.p).map((it) => {
    const first = it.p.flatMap((p) => p.r).find((r) => r.t.trim());
    return {
      x: it.x, y: it.y, w: it.w, h: it.h, fill: it.f,
      text: it.p.map((p) => p.r.map((r) => r.t).join("")).join("\n").replace(/[ \t]+/g, " ").trim(),
      size: first?.s || 0, bold: !!first?.b,
    };
  }).filter((t) => t.text);
}

/* 장의 뼈대: 제목 · 큰 문장 · 부제 · 소제목별 단 */
function layout(slide) {
  const all = textsOf(slide).sort((a, b) => a.y - b.y || a.x - b.x);
  const title = all.find((t) => PAGE_RE.test(t.text)) || all[0];
  const body = all.filter((t) => t !== title && t.y > (title?.y ?? 0) + 8);
  const headline = body.reduce((m, t) => (t.size > (m?.size || 0) ? t : m), null);
  const sub = headline && body.filter((t) => t.y > headline.y && t.w > slide.w * 0.5 && t.size < headline.size)[0];
  const label = headline && body.filter((t) => t.y < headline.y && t.w > slide.w * 0.5).pop(); // 'A · 딜 이해'
  const top = (sub || headline)?.y ?? 0;
  const foot = body.filter((t) => /^(출처|작성 기준)/.test(t.text)).map((t) => t.y);
  const opinionLabel = body.find((t) => /^작성자 의견$/.test(t.text));
  const bottom = Math.min(slide.h, ...foot, opinionLabel ? opinionLabel.y - 2 : Infinity);
  // 소제목 = 굵은 16pt 안팎, 폭이 넓은 글 상자
  const heads = body.filter((t) => t.y > top && t.bold && t.size >= 15.5 && t.size <= 17.5 && t.w > 150).sort((a, b) => a.x - b.x);
  const sections = heads.map((h) => ({
    title: h.text,
    head: h,
    members: body.filter((t) => t !== h && t.y > h.y + 4 && t.y < bottom && t.x >= h.x - 6 && t.x < h.x + h.w + 6).sort((a, b) => a.y - b.y || a.x - b.x),
  }));
  const firstHeadY = heads.length ? Math.min(...heads.map((h) => h.y)) : bottom;
  return { all, body, title, headline, sub, label, top, bottom, sections, firstHeadY, opinionLabel };
}

const bullets = (members) => members.filter((t) => t.w > 40 && !/^[·•\-]$/.test(t.text) && !/^\d{1,2}$/.test(t.text)).map((t) => t.text);

function pageOne(slide) {
  const L = layout(slide);
  const out = { name: (L.title?.text || "").replace(PAGE_RE, "").trim(), headline: L.headline?.text || "", sub: L.sub?.text || "" };
  const source = L.body.find((t) => /^출처/.test(t.text))?.text || "";
  const structure = [];
  const cases = [];
  for (const s of L.sections) {
    if (/쉽게/.test(s.title)) {
      const analogyAt = s.members.findIndex((t) => /^비유하면/.test(t.text));
      const points = bullets(analogyAt < 0 ? s.members : s.members.slice(0, analogyAt));
      const analogy = analogyAt < 0 ? "" : s.members.slice(analogyAt + 1).map((t) => t.text).join(" ");
      if (points.length) structure.push(points.map((p, i) => `${i + 1}. ${p}`).join("\n"));
      if (analogy) structure.push(`비유하면: ${analogy}`);
    } else if (/개요/.test(s.title)) {
      const m = s.members;
      const desc = m.find((t) => t.w > s.head.w * 0.7);
      if (desc) cases.push(desc.text);
      // 숫자 카드: 작은 이름표 + 바로 아래 큰 값
      const kpi = m.filter((t) => !t.bold && t.size <= 11.5 && t.w < 110).map((lab) => {
        const v = m.find((t) => t !== lab && Math.abs(t.x - lab.x) < 4 && t.y > lab.y && t.y - lab.y < 26);
        return v ? `${lab.text} ${v.text}` : null;
      }).filter(Boolean);
      if (kpi.length) cases.push(kpi.join(" · "));
      // 표: 왼쪽 굵은 이름 + 같은 줄 오른쪽 내용
      for (const lab of m.filter((t) => t.bold && t.w < 70 && t.size < 15)) {
        const v = m.find((t) => t !== lab && Math.abs(t.y - lab.y) < 5 && t.x > lab.x);
        if (v) cases.push(`${lab.text}: ${v.text}`);
      }
    } else {
      // 도식(지배 구조 · 돈이 흐르는 순서): 가운데 상자를 위에서 아래로 잇는다
      const main = s.members.filter((t) => t.w >= 90);
      const chain = [];
      for (const t of main) {
        const prev = chain[chain.length - 1];
        if (prev && !t.bold && !t.fill && t.y - prev.y < 24 && Math.abs(t.x - prev.x) < 6) prev.note = t.text;
        else chain.push({ text: t.text, y: t.y, x: t.x });
      }
      const sideX = [...new Set(s.members.filter((t) => t.w < 90).map((t) => Math.round(t.x)))];
      const side = sideX.map((x) => s.members.filter((t) => t.w < 90 && Math.round(t.x) === x).map((t) => t.text).reverse().join(" ")).filter(Boolean);
      if (chain.length) structure.push(`${s.title}: ${chain.map((c) => (c.note ? `${c.text}(${c.note})` : c.text)).join(" → ")}${side.length ? ` — ${side.join(", ")}` : ""}`);
    }
  }
  if (source) cases.push(source);
  out.structure = structure.join("\n");
  out.cases = cases.join("\n");
  return out;
}

function pageTwo(slide) {
  const L = layout(slide);
  // 위쪽 카드 줄: 같은 x 에 [이름, 값, 메모] 가 세로로
  const row = L.body.filter((t) => t.y > L.top + 6 && t.y < L.firstHeadY - 4 && t !== L.sub && t !== L.headline);
  const xs = [...new Set(row.map((t) => Math.round(t.x)))].sort((a, b) => a - b);
  const cards = xs.map((x) => {
    const c = row.filter((t) => Math.round(t.x) === x).sort((a, b) => a.y - b.y);
    return c.length >= 2 ? { label: c[0].text, value: val(c[1].text), note: val(c[2]?.text) } : null;
  }).filter(Boolean);
  const sections = L.sections.map((s) => ({ title: s.title, items: bullets(s.members) })).filter((s) => s.items.length);
  const sameRow = L.opinionLabel ? L.body.filter((t) => t !== L.opinionLabel && Math.abs(t.y - L.opinionLabel.y) < 8 && t.x > L.opinionLabel.x) : [];
  const opinion = [...sameRow].sort((a, b) => b.w - a.w)[0];
  const author = sameRow.find((t) => t !== opinion && /\d{4}[-.]\d{1,2}[-.]\d{1,2}/.test(t.text));
  return {
    label: L.label?.text || "", headline: L.headline?.text || "", sub: L.sub?.text || "",
    cards, sections, opinion: val(opinion?.text), author: author?.text || "",
  };
}

const VEHICLE_RE = /사모|공모|펀드|ETF|ETN|신탁|리츠|REIT|ELS|DLS|랩|재간접|투자조합|SPC/i;

/* 딜 1건(1쪽 + 2쪽) → 등록 화면 값. 장표에 없는 항목(분류·지역·6대 지표·등급·조건)은 비워 둔다 */
function toDeal(first, second, file) {
  const a = pageOne(first);
  const b = second ? pageTwo(second) : null;
  const made = b?.cards.find((c) => /만드는 곳/.test(c.label));
  const risks = b?.sections.find((s) => /주의|리스크|위험/.test(s.title));
  const fields = {
    name: a.name,
    summary: [a.headline, a.sub].filter(Boolean).join("\n"),
    structure: a.structure,
    cases_overseas: a.cases,
    cases_domestic: b?.sub || "",
    risks: risks ? risks.items.join("\n") : "",
    grade_reason: b?.opinion || "",
    vehicle: made && VEHICLE_RE.test(made.note) ? made.note : "",
  };
  const text = [first, second].filter(Boolean).map((s) => textsOf(s).sort((p, q) => p.y - q.y || p.x - q.x).map((t) => t.text).join("\n")).join("\n\n");
  return { fields, plan: b ? { ...b, file: file || "" } : null, slides: [first, second].filter(Boolean), text };
}

/* 장 목록 → 딜 목록. 제목의 (1/2)·(2/2) 로 짝을 짓고, 표시가 없으면 두 장씩 묶는다 */
export function toDeals(slides, file) {
  const pageNo = (s) => { const t = textsOf(s).find((x) => PAGE_RE.test(x.text)); return t ? Number(t.text.match(PAGE_RE)[1]) : 0; };
  const nos = slides.map(pageNo);
  const deals = [];
  if (nos.every(Boolean)) {
    for (let i = 0; i < slides.length; i++) {
      if (nos[i] !== 1) continue;
      deals.push(toDeal(slides[i], nos[i + 1] === 2 ? slides[i + 1] : null, file));
    }
  } else {
    for (let i = 0; i < slides.length; i += 2) deals.push(toDeal(slides[i], slides[i + 1] || null, file));
  }
  return deals.filter((d) => d.fields.name);
}

export async function readDeals(file) {
  return toDeals(await readPptx(file), file.name);
}
