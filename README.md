# Project Beyond

PLUS 소싱 매트릭스(Google Sheet)로 관리하던 딜 리스트를 **BI형 아카이브 + 신규 딜 심사(투표·Q&A) + 글로벌 딜 피드**로 옮긴 사내 도구입니다.

React(Vite) 프론트엔드 + Node.js(Express) API 모노레포. DB는 로컬에서는 설치 없이 동작하는 내장 Postgres(PGlite),
운영에서는 Supabase Postgres를 같은 SQL로 사용합니다.

## 기능

| 메뉴 | 내용 |
|------|------|
| **대시보드** | KPI · 분류별 딜 맵(트리맵, 면적=딜 수/색=최종 등급 평균) · 분류별 등급 분포 · 분류×6대 지표 히트맵 · 지역/담당자별 · 상위 평가 딜 · 최근 활동. 모든 차트는 클릭 드릴다운 · hover 툴팁 · '표로 보기' 지원 |
| **아카이브** | 대분류 › 소분류 › 개별 딜 드릴다운(분류 트리 + 트리맵), 검색·등급·지역·담당자·상태 필터, 카드/표 보기. 필터 상태는 URL에 남아 링크로 공유 가능 "중요도" 보기는 딜을 중요도 순위대로 보여 주고(처음 순위는 평가순), 줄 왼쪽 손잡이를 끌어다 놓으면 순위가 바뀜(`deals.priority`, 숫자는 화면에 나오지 않음) |
| **딜 상세** | 상품 설명 · 국내외 사례 · 리스크 · 핵심 조건, **육각형 6대 지표**(같은 분류 평균과 비교), **등급 투표**(A/B+/B/C, 1인 1표), **Q&A**(누구나 질문 → 딜 담당자 답변), 첨부파일, **유사 딜** 추천 |
| **상품 등록** | 이력서처럼 정해진 항목(기본 정보 → 개요 → 사례·조건 → 리스크 → 평가 → 첨부)을 채우면 구조화 데이터로 저장. 등록 시 '심사중' 상태 |
| **심사 보드** | 심사중 딜의 투표 진행률 · 심사 등급 · 내 투표 대기 · 내 딜의 미답변 질문 |
| **글로벌 딜 피드** | 해외 딜·대체투자·금융 사례를 링크·요약으로 스크랩하고 아카이브 딜과 연결 (자동 수집은 추후) |
| **관리자 · 일정** | 달력에서 딜소싱 마감일 · 심사일을 지정/수정/취소. 끌어다 놓으면 이동, Ctrl을 누른 채 놓으면 복사, Ctrl+Z로 되돌리기. 사이드바에 다가오는 일정과 D-day 표시. 딜소싱 마감 D-1·당일에 이번 회차(직전 마감일 다음 날~이번 마감일) 딜을 올리지 않은 담당자에게는 대시보드 배너와 '딜 등록' 메뉴 강조로 등록을 독려 |
| **담당자** | 로그인 없이 이름을 골라 사용(오른쪽 위). 권한·SSO는 이후 단계 |

### 데이터 기준
- **분류 체계·6대 지표·등급 정의**: [backend/src/taxonomy.js](backend/src/taxonomy.js) — 대분류/소분류 추가는 이 파일만 수정
- **6대 지표**: 기대수익 · 안정성 · 유동성 · 실행가능성 · 고객매력도 · 그룹 시너지 (1~5점)
- **등급**: 시트의 '우선순위'와 동일한 A / B+ / B / C. 화면의 이름은 두 가지 — **최종 등급** = 담당자가 자기 딜에 매긴 등급(예전 이름 '담당자 등급'), **심사 등급** = 투표 평균(예전 이름 '합의 등급'). 심사 등급 = 투표 평균(A=4, B+=3, B=2, C=1)을 가장 가까운 등급으로 환산
- **초기 데이터**: 시트 42건 이관(34건 + 2026-12-01 추가 8건) — [backend/db/seed-data.js](backend/db/seed-data.js). 시트의 우선순위는 담당자 본인의 투표로 이관(TBD는 미투표).
  6대 지표는 시트 내용을 근거로 한 **초기 추정치**이며 화면에 '추정치' 배지가 붙고, 담당자가 편집하면 확정값이 됩니다.
- **관리자**: 사용자 '관리자'(`users.is_admin`)는 모든 딜에서 그 딜의 담당자와 같은 권한(상태 변경 · 삭제 · 추진 기록 · 질문 답변 · 첨부 삭제)을 갖습니다. 관리자가 고쳐도 딜의 담당자는 바뀌지 않고, 최종 등급 공개 규칙에는 예외가 없습니다 — [backend/src/lib/auth.js](backend/src/lib/auth.js).
- **최종 등급 비공개**: **심사중**인 딜의 담당자 본인 등급(A/B+/B/C)은 **다른 담당자 3명 이상이 투표**하기 전까지 담당자 본인에게만 보이고,
  다른 사람에게는 '?'로 표시됩니다(API가 값 자체를 내려보내지 않음). 6대 지표 육각형은 항상 공개됩니다. 그동안 심사 등급·투표 수는 담당자 표를 뺀 값입니다.
  **아카이브(마감)에 들어간 딜은 투표 수와 관계없이 최종 등급을 모두에게 공개**합니다 — 시트에서 옮긴 34건은 이미 심사가 끝난 딜이고 시트의 '우선순위'가 담당자가 정한 등급이기 때문입니다.
  그래서 심사중 ↔ 아카이브 상태 변경은 딜 담당자만 할 수 있습니다. 아카이브 딜에도 투표는 계속할 수 있습니다.
  단, 대시보드 '분류별 딜 맵'의 색은 **비공개 등급까지 포함한** 대분류별 최종 등급 평균입니다(API는 평균 등급만 내려보냄). 최종 등급이 1건뿐인 대분류는 그 딜의 등급이 드러납니다.
  대시보드의 A등급 수 · 등급 분포 · 분류별 등급 분포도 투표 평균이 아니라 **담당자 등급(최종 등급) 기준**이고(시트의 등급과 같은 수), 비공개 등급을 건수에 포함합니다 — 서버가 건수만 내려보냅니다. 기준 인원은 [backend/src/lib/visibility.js](backend/src/lib/visibility.js)
- **유사 딜**: 같은 소분류/대분류 + 6대 지표 거리 + 지역 + 비히클 가중합 ([backend/src/lib/similarity.js](backend/src/lib/similarity.js))
- **대시보드2** (`/bi`, 예전 이름 Business Intelligence): 경영진용 종합 뷰. 단계별 건수 · 파이프라인 맵(대분류 × 단계, 점 하나 = 1건) · 우선순위 매트릭스 · 분류 드릴다운 · 6대 지표 닷 플롯 · 담당자별 단계 · 개별 건 목록.
- **Executive BI** (`/exec`): 경영진이 태블릿으로 넘겨 보는 고정 화면(페이지 스크롤 없음, FHD 기준). 좌우로 넘기는 뷰 3개 — 진척 현황 · 우선순위·분류 · 이슈·일정. 이슈·일정에는 담당자가 올린 경영진 이슈가 주제별로 나오고, 이슈마다 thread 가 있어 경영진으로 지정된 사람만 이 화면에서 판단(진행 · 재검토 + 코멘트, 재검토는 사유 필수)을 남기고 담당자는 답글을 답니다. 글마다 파일 · 링크를 붙일 수 있습니다(`exec_issue_files` 표)([frontend/src/screens/ExecBI.jsx](frontend/src/screens/ExecBI.jsx)).
- **차별성**: 딜이 다른 상품과 다른 점과 그 근거(링크 가능)를 담당자가 딜 상세에서 적습니다. Executive BI 의 딜 시트에 나옵니다(`deal_diffs` 표, [backend/src/routes/diffs.js](backend/src/routes/diffs.js)).
- **추진 방식**: 모든 딜은 오리지널 · 파트너 · 큐레이션 세 방식을 다 갖고 시작하고(처음에는 모두 '검토 중'), 담당자(또는 관리자)가 딜 상세에서 방식마다 상태를 바꿔 좁혀 갑니다 — 검토 중 · 유력 · 제외 · 확정. 단계와는 묶지 않습니다. 제외 · 확정에는 사유가 필요하고, 확정은 딜마다 하나이며, 바꿀 때마다 이력이 남습니다(`deal_routes` · `deal_route_log` 표, [backend/src/routes/routes.js](backend/src/routes/routes.js)). 예전의 '소싱 모델' 글 칸을 대신합니다(값이 Original · 파트너 · 큐레이션이던 딜만 기동할 때 '유력'으로 옮김, 글 칸의 값은 DB 에 그대로 둠).
- **외부 파트너 의견**: 심사 단계로 넘어간 딜에 대해 파트너사가 준 의견(긍정 · 중립 · 부정 + 코멘트)을 담당자가 적어 둡니다. 딜 상세와 Executive BI 의 딜 시트에서 내부 심사 의견과 함께 봅니다(`partner_opinions` 표, [backend/src/routes/partners.js](backend/src/routes/partners.js)).
- **이슈 보고** (`/issues`): 선정 이후 단계의 딜마다, 그 딜의 담당자가 경영진에게 올릴 이슈를 주제별(내부업무 · 대관 · 예산 · 계열사 · 인사조직 · 규제)로 작성 · 관리(딜 상세에서도 같은 일을 함). Executive BI 의 이슈·일정에 딜별 타일로 나오고, 경영진 판단은 보기만 하고 답글을 답니다(`exec_issues` · `exec_issue_feedback` 표, [backend/src/routes/exec.js](backend/src/routes/exec.js)). 사용자 "경영진"이 기본 경영진 계정으로 만들어지고, 다른 사람의 경영진 지정 · 해제는 관리자가 담당자 화면에서 합니다(`users.is_exec`).
  위쪽 필터나 차트를 눌러 범위를 좁히고, 점·행을 누르면 개별 건 패널이 열립니다. 차트는 [ECharts](https://echarts.apache.org)([frontend/src/components/EChart.jsx](frontend/src/components/EChart.jsx)).
  - **단계**(아이디어 → 심사 → 선정 → 구조화 → 출시, 보류)는 `deals.stage` 에 저장합니다. 비어 있으면 화면이 자동으로 정합니다 — 최종 등급이 A 이고 다른 담당자 투표가 3건 이상이면 심사, 그 밖에는 모두 아이디어(등록 상태와 무관).
    선정 이후와 보류는 BI 화면의 개별 건 패널에서 지정합니다. 정의는 [backend/src/taxonomy.js](backend/src/taxonomy.js) 의 `STAGES`.
- **슬라이드 업로드**: 상품 등록 화면 왼쪽 '슬라이드 업로드'에 **딜 심사 노트(.pptx, 딜 1건 = 2장)** 를 넣으면 딜마다 임시저장 항목이 만들어집니다.
  기존 임시저장이 있으면 삭제 여부를 묻고, 동의하면 목록을 다시 만듭니다. 임시저장은 서버에 담당자별로 저장되어 다른 기기에서도 본인 것이 보입니다(`drafts` 표, [backend/src/routes/drafts.js](backend/src/routes/drafts.js)). 파일은 브라우저 안에서만 읽습니다([frontend/src/slides.js](frontend/src/slides.js)).
  - 1쪽 'A · 딜 이해' → 상품명, 상품 설명(큰 문장 + 부제), 구조·수익원('쉽게 말하면' + 도식), 해외 사례('딜 개요' + 출처)
  - 2쪽 'B · 한화 실행 심사' → 국내 사례(부제), 리스크('주의할 점'), 순위 선정 사유('작성자 의견'), 비히클('만드는 곳' 메모가 상품 형태일 때),
    그리고 딜 상세의 **상품화 방안** 카드(요약 카드 4개 · 단별 목록 · 작성자 의견)와 **원본 슬라이드 보기**(도형·글을 화면에 다시 그림)
  - 장표에 없는 대분류·소분류·지역·6대 지표·등급·핵심 조건은 비워 두므로 등록 전에 채워야 합니다.
  - 위치·글자 크기·소제목으로 읽기 때문에 **양식이 바뀌면** slides.js 의 규칙을 고쳐야 합니다. 구형 .ppt 와 .pdf 는 읽지 못합니다.
  - (선택) `backend/.env` 에 `ANTHROPIC_API_KEY` 를 넣으면 업로드 타일에 'AI로 분류·지역·태그 추천' 체크가 나타납니다.
    체크한 경우에만 슬라이드 글 내용이 Anthropic API 로 전송됩니다([backend/src/routes/slides.js](backend/src/routes/slides.js)).

## 빠른 시작

```bash
npm install
npm run dev
#   프론트: http://localhost:4699
#   API:    http://localhost:4700/api/health
```

`DATABASE_URL`이 비어 있으면 `backend/.data/pglite`에 내장 DB가 만들어지고, 처음 기동할 때 시트 딜 42건이 자동으로 시드됩니다.

```bash
npm run db:setup -w backend   # 스키마만 적용
npm run db:seed  -w backend   # 스키마 + (비어 있으면) 시드
npm run db:reset -w backend   # 전체 삭제 후 재시드 (주의: 데이터 삭제, API 서버를 먼저 끌 것)
```

## 구조

```
DealArchive/
├── frontend/src/
│   ├── App.jsx · context.jsx · api.js · lib.js · styles.css
│   ├── components/   Shell(사이드바·담당자 선택) · charts(트리맵·레이더·누적바·히트맵) · ui
│   └── screens/      Dashboard · Explorer · DealDetail · DealForm · Review · Feed · People
└── backend/
    ├── db/           schema.sql · seed-data.js · setup.js
    └── src/          index.js · db.js(pg/PGlite) · bootstrap.js · taxonomy.js · routes/ · lib/
```

## API

| 메서드 | 엔드포인트 | 용도 |
|--------|-----------|------|
| GET | `/api/meta` | 분류 체계 · 지표 · 등급 · 지역 |
| GET/POST | `/api/users` | 담당자 목록 / 추가 |
| GET/POST | `/api/deals` | 딜 목록(투표 집계 포함) / 신규 등록 |
| GET | `/api/deals/owner-grades` | 대분류별 최종 등급 평균(비공개 포함, 등급만) |
| GET | `/api/deals/owner-grade-counts` | 담당자 등급(최종 등급)별 딜 수 — 전체 · 대분류별(비공개 포함, 건수만). 대시보드의 A등급 수 · 등급 분포 |
| GET/PUT/DELETE | `/api/deals/:id` | 상세(투표·Q&A·첨부·유사 딜) / 수정 / 삭제(담당자만) |
| PUT/DELETE | `/api/deals/:id/vote` | 등급 투표 / 취소 |
| POST | `/api/deals/:id/questions` · `/api/questions/:qid/answers` | 질문 / 답변(딜 담당자만) |
| POST · GET · DELETE | `/api/deals/:id/attachments` · `/api/attachments/:aid` | 첨부 업로드(15MB) / 다운로드 / 삭제 |
| GET | `/api/activity` | 최근 활동 |
| POST | `/api/slides/suggest` | 슬라이드 글로 분류·지역·태그·조건 추천 (ANTHROPIC_API_KEY 설정 시) |
| GET/POST/PUT/DELETE | `/api/schedule` | 일정(딜소싱 마감일 · 심사일) — 마감일별 등록 완료 담당자 포함 |
| GET/POST/PUT/DELETE | `/api/feed` | 글로벌 딜 피드 |

쓰기 요청은 `X-User-Id` 헤더(화면에서 고른 담당자)를 사용합니다. 로그인 도입 시 이 부분을 세션으로 교체합니다.

## 배포

- 백엔드(클라우드): `main` push → GitHub Actions가 이미지 빌드 → Google Cloud Run 배포 ([deploy/cloud/README.md](deploy/cloud/README.md), 비용 조건 포함).
  저장소 변수 `GCP_PROJECT_ID` 를 넣기 전에는 Cloud Run 단계가 건너뛰어집니다.
- 백엔드(NAS를 쓸 경우): 같은 워크플로가 ghcr.io에도 이미지를 올리고, NAS Watchtower가 자동 교체 ([deploy/nas/README.md](deploy/nas/README.md))
- 운영 DB: `backend.env`의 `DATABASE_URL`에 Supabase 연결 문자열 지정. 기동 시 스키마가 자동 적용되고, 딜 테이블이 비어 있으면 시드됩니다.
  (운영에서 `DATABASE_URL`을 비우면 컨테이너 내부 PGlite를 쓰므로 컨테이너 교체 시 데이터가 사라집니다)
  - 운영 DB는 Barbell 과 같은 Supabase 프로젝트를 쓰고, `DB_SCHEMA=dealarchive` 로 테이블을 전용 스키마에 둡니다(접속도 전용 계정).
    `DB_SCHEMA` 를 넣으면 서버가 그 스키마만 보도록 `search_path` 를 잡으므로 스키마 적용·시드·`db:reset` 이 모두 그 안에서만 동작합니다.
    준비 SQL은 [deploy/cloud/README.md](deploy/cloud/README.md)의 "DB 준비".
- 프론트: `npm run build` → `frontend/dist`. API가 다른 도메인이면 빌드 시 `VITE_API_BASE=https://api.도메인/api` 지정,
  백엔드 `CORS_ORIGIN`에 프론트 도메인을 넣습니다(쉼표로 여러 개).
