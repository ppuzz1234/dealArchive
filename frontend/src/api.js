/* 백엔드 API 헬퍼 — dev는 vite proxy(/api → :4700), 운영은 VITE_API_BASE(예: https://api.도메인/api).
   로그인 도입 전까지 현재 담당자는 X-User-Id 헤더로 전달한다. */
export const BASE = import.meta.env.VITE_API_BASE || "/api";

let currentUserId = null;
export const setApiUser = (id) => { currentUserId = id; };
export const apiUser = () => currentUserId;

async function req(path, { method = "GET", body, form } = {}) {
  const headers = {};
  if (currentUserId) headers["X-User-Id"] = String(currentUserId);
  if (body !== undefined) headers["Content-Type"] = "application/json";
  const res = await fetch(BASE + path, {
    method,
    headers,
    body: form || (body !== undefined ? JSON.stringify(body) : undefined),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `요청 실패 (${res.status})`);
  return data;
}

function threadForm(fields, att) {
  const form = new FormData();
  for (const [k, v] of Object.entries(fields)) if (v) form.append(k, v);
  for (const f of att?.files || []) form.append("files", f);
  if (att?.links?.length) form.append("links", JSON.stringify(att.links));
  return form;
}

export const api = {
  meta: () => req("/meta"),
  addCategory: (name, parent) => req("/categories", { method: "POST", body: { name, parent: parent || null } }), // parent = 대분류 id 면 소분류
  users: () => req("/users"),
  addUser: (name) => req("/users", { method: "POST", body: { name } }),
  setAvatar: (id, image) => req(`/users/${id}/avatar`, { method: "PUT", body: { image } }),

  deals: (status) => req(`/deals${status ? `?status=${status}` : ""}`),
  ownerGrades: (by) => req(`/deals/owner-grades${by ? `?by=${by}` : ""}`),
  ownerGradeCounts: () => req("/deals/owner-grade-counts"),
  deal: (id) => req(`/deals/${id}`),
  setPriority: (ids) => req("/deals/priority", { method: "PUT", body: { ids } }),
  drafts: () => req("/drafts"),                                   // 내 임시저장 목록 [{ id, name, saved_at }]
  draft: (id) => req(`/drafts/${id}`),                            // 한 건 + data
  saveDraft: (id, d) => req(`/drafts/${id}`, { method: "PUT", body: d }),
  deleteDraft: (id) => req(`/drafts/${id}`, { method: "DELETE" }),
  clearDrafts: () => req("/drafts", { method: "DELETE" }),
  slideSuggest: (text) => req("/slides/suggest", { method: "POST", body: { text } }),
  createDeal: (d) => req("/deals", { method: "POST", body: d }),
  updateDeal: (id, d) => req(`/deals/${id}`, { method: "PUT", body: d }),
  deleteDeal: (id) => req(`/deals/${id}`, { method: "DELETE" }),

  vote: (id, grade, comment) => req(`/deals/${id}/vote`, { method: "PUT", body: { grade, comment } }),
  unvote: (id) => req(`/deals/${id}/vote`, { method: "DELETE" }),
  ask: (id, body) => req(`/deals/${id}/questions`, { method: "POST", body: { body } }),
  answer: (qid, body) => req(`/questions/${qid}/answers`, { method: "POST", body: { body } }),
  editQuestion: (qid, body) => req(`/questions/${qid}`, { method: "PUT", body: { body } }),
  editAnswer: (aid, body) => req(`/answers/${aid}`, { method: "PUT", body: { body } }),
  deleteAnswer: (aid) => req(`/answers/${aid}`, { method: "DELETE" }),
  deleteQuestion: (qid) => req(`/questions/${qid}`, { method: "DELETE" }),

  stageNotes: (id) => req(`/deals/${id}/stage-notes`),
  addStageNote: (id, d) => req(`/deals/${id}/stage-notes`, { method: "POST", body: d }),
  updateStageNote: (id, nid, d) => req(`/deals/${id}/stage-notes/${nid}`, { method: "PUT", body: d }),
  deleteStageNote: (id, nid) => req(`/deals/${id}/stage-notes/${nid}`, { method: "DELETE" }),

  upload: (id, files) => {
    const form = new FormData();
    for (const f of files) form.append("files", f);
    return req(`/deals/${id}/attachments`, { method: "POST", form });
  },
  fileUrl: (aid) => `${BASE}/attachments/${aid}`,
  deleteFile: (aid) => req(`/attachments/${aid}`, { method: "DELETE" }),

  // 경영진 이슈 — 담당자가 올리는 이슈와 경영진의 피드백(체크 · 코멘트는 경영진만)
  issues: () => req("/exec/issues"),
  addIssue: (d) => req("/exec/issues", { method: "POST", body: d }),
  updateIssue: (id, d) => req(`/exec/issues/${id}`, { method: "PUT", body: d }),
  deleteIssue: (id) => req(`/exec/issues/${id}`, { method: "DELETE" }),
  // thread 의 글 — 첨부(att: { files: File[], links: string[] })가 있을 수 있어 multipart 로 보낸다
  issueFeedback: (id, verdict, body, att, parentId) => req(`/exec/issues/${id}/feedback`, { method: "POST", form: threadForm({ verdict, body, parent_id: parentId }, att) }),
  issueReply: (id, body, att, parentId) => req(`/exec/issues/${id}/replies`, { method: "POST", form: threadForm({ body, parent_id: parentId }, att) }),
  routes: (id) => req(`/deals/${id}/routes`),
  setRoute: (id, route, d) => req(`/deals/${id}/routes/${route}`, { method: "PUT", body: d }),
  diffs: (dealId) => req(`/deals/${dealId}/diffs`),
  addDiff: (dealId, d) => req(`/deals/${dealId}/diffs`, { method: "POST", body: d }),
  updateDiff: (id, d) => req(`/diffs/${id}`, { method: "PUT", body: d }),
  deleteDiff: (id) => req(`/diffs/${id}`, { method: "DELETE" }),
  partnerOpinions: (dealId) => req(`/deals/${dealId}/partner-opinions`),
  addPartnerOpinion: (dealId, d) => req(`/deals/${dealId}/partner-opinions`, { method: "POST", body: d }),
  deletePartnerOpinion: (oid) => req(`/partner-opinions/${oid}`, { method: "DELETE" }),
  issueFileUrl: (fid) => `${BASE}/exec/files/${fid}`,
  deleteIssueFeedback: (fid) => req(`/exec/feedback/${fid}`, { method: "DELETE" }),
  setExec: (userId, is_exec) => req(`/exec/users/${userId}`, { method: "PUT", body: { is_exec } }),

  schedule: () => req("/schedule"),
  addSchedule: (d) => req("/schedule", { method: "POST", body: d }),
  updateSchedule: (id, d) => req(`/schedule/${id}`, { method: "PUT", body: d }),
  deleteSchedule: (id) => req(`/schedule/${id}`, { method: "DELETE" }),

  activity: (limit = 20) => req(`/activity?limit=${limit}`),
  feed: () => req("/feed"),
  addFeed: (d) => req("/feed", { method: "POST", body: d }),
  updateFeed: (id, d) => req(`/feed/${id}`, { method: "PUT", body: d }),
  deleteFeed: (id) => req(`/feed/${id}`, { method: "DELETE" }),
};
