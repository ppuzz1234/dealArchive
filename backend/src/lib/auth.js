/* 딜 관리 권한 — 딜의 담당자, 또는 관리자(users.is_admin).
   관리자는 모든 딜에 대해 담당자와 같은 일을 할 수 있다: 상태 변경 · 삭제 · 추진 기록 · 질문 답변 · 첨부 삭제.
   권한만 같을 뿐 담당자가 바뀌는 것은 아니다(딜의 owner_id 는 그대로).
   담당자 등급 공개 규칙(lib/visibility.js)은 여기에 포함하지 않는다 — 관리자도 다른 담당자와 같은 조건으로 본다. */
import { query } from "../db.js";

export const ADMIN_NAME = "관리자";
export const EXEC_NAME = "경영진"; // 기본 경영진 계정 — bootstrap 이 한 번 만든다(users.is_exec)

export async function isAdmin(userId) {
  if (!userId) return false;
  const { rows } = await query("select is_admin from users where id = $1", [userId]);
  return !!rows[0]?.is_admin;
}

/* ownerId 의 딜을 userId 가 담당자처럼 다룰 수 있는가 */
export async function canManage(ownerId, userId) {
  return (ownerId != null && ownerId === userId) || (await isAdmin(userId));
}
