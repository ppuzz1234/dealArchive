/* 딜 상세 · 단계별 추진 기록의 짧은 기억(캐시) — 좌우 키로 딜을 넘길 때 깜빡임과 기다림을 없애려고 쓴다.
   - peek: 받아 둔 것이 있으면 바로 준다(없으면 null)
   - load: 받아 온다. 같은 것을 동시에 두 번 받지 않는다. fresh 면 받아 둔 것이 있어도 다시 받는다
   - warm: 앞뒤 딜을 미리 받아 둔다
   - drop: 내용을 고친 뒤 그 딜의 기억을 지운다
   응답이 보는 사람에 따라 다르므로(내 투표 · 가려진 담당자 등급) 현재 담당자별로 따로 기억한다.
   화면에 띄울 때는 항상 한 번 더 받아(fresh) 그 사이 달라진 것을 반영한다 — 기억은 '먼저 보여 주는' 용도일 뿐이다. */
import { api, apiUser } from "./api.js";

const TTL = 5 * 60 * 1000, MAX = 16; // 슬라이드가 붙은 딜은 응답이 커서 개수를 제한한다
const loaders = { deal: (id) => api.deal(id), notes: (id) => api.stageNotes(id) };
const store = { deal: new Map(), notes: new Map() };
const flying = { deal: new Map(), notes: new Map() };
const keyOf = (id) => `${apiUser() ?? 0}:${id}`;

export function peek(kind, id) {
  const e = store[kind].get(keyOf(id));
  return e && Date.now() - e.at < TTL ? e.data : null;
}

export function load(kind, id, { fresh = false } = {}) {
  const k = keyOf(id);
  if (!fresh) { const c = peek(kind, id); if (c) return Promise.resolve(c); }
  if (flying[kind].has(k)) return flying[kind].get(k);
  const p = loaders[kind](id).then((data) => {
    const m = store[kind];
    m.delete(k);
    m.set(k, { data, at: Date.now() });
    while (m.size > MAX) m.delete(m.keys().next().value); // 가장 오래된 것부터 버린다
    return data;
  }).finally(() => flying[kind].delete(k));
  flying[kind].set(k, p);
  return p;
}

export function warm(kind, ids) {
  for (const id of ids) if (id != null && !peek(kind, id)) load(kind, id).catch(() => {});
}

export function drop(id) {
  for (const kind of Object.keys(store)) store[kind].delete(keyOf(id));
}
