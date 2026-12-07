# Project Beyond(DealArchive) — Claude 작업 안내

PLUS 상품 개발 아카이브 — 화면의 이름은 "Project Beyond", 저장소 · 폴더 · DB 스키마 이름은 예전 그대로 dealarchive (React/Vite 프론트 4699 + Express 백엔드 4700, 로컬은 내장 PGlite, 운영은 Supabase Postgres). 구조와 실행 방법은 [README.md](README.md).

## 요청 히스토리

- 작업을 시작하기 전에 [docs/REQUEST_HISTORY.md](docs/REQUEST_HISTORY.md)를 읽는다. 지금까지의 요청, 그 결과, 아직 정해지지 않은 사항이 시간순으로 적혀 있다.
- 사용자의 요청을 처리할 때마다 같은 파일 맨 아래에 덧붙인다: 번호 · 제목 · 한국 시간, 요청 원문(인용), 결과 한두 줄(바뀐 파일 링크, 하지 않았거나 확인하지 못한 것 포함). 코드 변경이 없는 질문·검토도 적는다.
- 맨 위 "현재 상태"의 남은 결정 목록도 함께 고친다.

## 지켜야 할 것

- 커밋과 push 는 사용자가 요청할 때만 한다. `main` 에 `backend/` 변경이 push 되면 백엔드가 자동 배포된다.
- 답변은 한국어로 한다.
- 테스트로 로컬 개발 DB(`backend/.data/pglite`)를 바꾸지 않는다. 별도 `PGLITE_DIR` 과 포트로 띄운 서버에서 확인한다.
- 요청한 범위 밖의 화면은 바꾸지 않는다. 불가피하게 건드렸으면 보고에 적는다.
- 담당자 등급 공개 규칙(심사중인 딜은 다른 담당자 3명 이상 투표 전에는 본인에게만 공개, 아카이브 딜은 모두에게 공개)은 서버가 값을 가려서 내려보내는 방식이다 — [backend/src/lib/visibility.js](backend/src/lib/visibility.js). 화면에서 우회하지 않는다.
