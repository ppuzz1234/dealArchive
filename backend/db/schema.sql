-- ============================================================
-- DealArchive — Postgres 스키마 (로컬: PGlite 내장 / 운영: Supabase Postgres 공용)
-- idempotent: 서버 기동 시·`npm run db:setup` 시 반복 실행해도 안전하다.
-- 분류(category/subcategory)·지표·등급 정의는 backend/src/taxonomy.js 가 기준.
-- ============================================================

-- 담당자 — 현재는 로그인 없이 이름 선택으로 사용(향후 SSO 연동 시 auth 테이블 추가)
create table if not exists users (
  id          serial primary key,
  name        text not null unique,
  team        text,
  created_at  timestamptz not null default now()
);

-- 딜 — 아카이브(archived)와 신규 심사(review)를 같은 테이블에서 status로 구분
create table if not exists deals (
  id              serial primary key,
  no              integer,                         -- 시트 원본 번호(신규 딜은 null)
  name            text not null,
  summary         text,                            -- 상품 설명
  structure       text,                            -- 구조·수익원 (신규 온보딩 양식)
  cases           text,                            -- 국내외 사례
  risks           text,                            -- 리스크·검토사항
  category        text not null,
  subcategory     text,
  region          text,
  vehicle         text,                            -- 비히클
  sourcing_model  text,                            -- 소싱 모델 (잡화점/Original 등)
  target_return   text,                            -- 기대수익률
  horizon         text,                            -- 투자기간·만기
  liquidity_terms text,                            -- 환매·유동성 조건
  min_ticket      text,                            -- 최소 투자금액
  grade_reason    text,                            -- 순위 선정 사유
  next_action     text,                            -- 검토 필요 사항
  tags            text[] not null default '{}',
  metrics         jsonb not null default '{}',     -- {return, stability, liquidity, feasibility, appeal, synergy}: 1~5
  metrics_estimated boolean not null default false,-- 초기 추정치 여부(담당자가 수정하면 false)
  status          text not null default 'review',  -- review | archived
  owner_id        integer references users(id),
  review_date     date,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);
create index if not exists idx_deals_category on deals(category, subcategory);
create index if not exists idx_deals_status on deals(status);

-- 투표 — 1인 1표(수정 가능), 등급은 A / B+ / B / C
create table if not exists votes (
  id          serial primary key,
  deal_id     integer not null references deals(id) on delete cascade,
  user_id     integer not null references users(id),
  grade       text not null check (grade in ('A','B+','B','C')),
  comment     text,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  unique (deal_id, user_id)
);

-- Q&A — 누구나 질문, 딜 담당자가 답변
create table if not exists questions (
  id          serial primary key,
  deal_id     integer not null references deals(id) on delete cascade,
  user_id     integer not null references users(id),
  body        text not null,
  created_at  timestamptz not null default now()
);
create table if not exists answers (
  id          serial primary key,
  question_id integer not null references questions(id) on delete cascade,
  user_id     integer not null references users(id),
  body        text not null,
  created_at  timestamptz not null default now()
);

-- 질문·답변 수정 시각(작성자가 수정하면 기록 → 화면에 '수정됨' 표시)
alter table questions add column if not exists edited_at timestamptz;
-- 슬라이드 업로드로 등록한 딜: 2쪽(상품화 방안) 요약과 원본 슬라이드 도형 데이터(화면에서 다시 그리는 용도)
alter table deals add column if not exists plan   jsonb;
alter table deals add column if not exists slides jsonb;
alter table answers   add column if not exists edited_at timestamptz;
-- 사업 단계(BI 파이프라인): selected | structuring | launched | hold. null 이면 등록 상태(status)를 따른다 — taxonomy.js STAGES
alter table deals add column if not exists stage text;

-- 첨부파일 — 소규모 팀 사용 기준으로 DB(bytea)에 보관(별도 스토리지 불필요)
create table if not exists attachments (
  id          serial primary key,
  deal_id     integer not null references deals(id) on delete cascade,
  user_id     integer references users(id),
  filename    text not null,
  mime        text,
  size        integer not null,
  data        bytea not null,
  created_at  timestamptz not null default now()
);

-- 일정 — 관리자 메뉴에서 지정하는 딜소싱 마감일(sourcing)·심사일(review). 같은 날 같은 종류는 1건
create table if not exists schedule_events (
  id          serial primary key,
  kind        text not null check (kind in ('sourcing','review')),
  event_date  date not null,
  note        text,
  created_by  integer references users(id),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  unique (kind, event_date)
);

-- 글로벌 딜·시장 피드 — 담당자 수동 등록
create table if not exists market_items (
  id           serial primary key,
  title        text not null,
  url          text,
  source       text,
  region       text,
  category     text,
  summary      text,
  published_on date,
  deal_id      integer references deals(id) on delete set null,
  user_id      integer references users(id),
  created_at   timestamptz not null default now()
);

-- 고객 니즈(BI '전략적 접근') — 딜이 닿는 니즈 id 목록, 첫 번째가 주 접점. 정의는 taxonomy.js NEEDS.
-- null = 아직 한 번도 지정하지 않음(시트 이관 딜은 기동 시 db/needs-seed.js 로 한 번 채운다), '{}' = 사람이 비움
alter table deals add column if not exists needs text[];
-- 중요도 순위(1 = 가장 중요). 화면에 숫자로 보이지는 않고 아카이브의 '중요도' 보기에서 줄 순서로만 쓴다.
-- 비어 있는 딜은 기동할 때 채운다(bootstrap.js initPriority — 처음에는 평가순으로 1번부터). 줄을 끌어다 놓으면 바뀐다(PUT /api/deals/priority)
alter table deals add column if not exists priority integer;
-- 전략관점 키워드(215번) — 주 접점 니즈(needs 의 첫 번째) 아래의 하위 키워드 id (taxonomy.js NEEDS[].subs). null = 미지정
alter table deals add column if not exists need_sub text;
-- 한 번만 돌리는 데이터 이관의 기록(bootstrap.js)
create table if not exists app_migrations (id text primary key, at timestamptz not null default now());

-- 단계별 추진 기록 — 딜이 상품으로 출시될 때까지 단계마다 남기는 의사결정·주요 사항(딜 상세에서 담당자가 관리, BI 세부 패널에 표시)
-- stage 는 taxonomy.js STAGES 의 id, kind 는 decision(의사결정) | note(주요 사항), noted_on 은 그 일이 있었던 날
create table if not exists stage_notes (
  id          serial primary key,
  deal_id     integer not null references deals(id) on delete cascade,
  stage       text not null,
  kind        text not null default 'note' check (kind in ('decision','note')),
  body        text not null,
  noted_on    date not null default current_date,
  user_id     integer references users(id),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
create index if not exists idx_stage_notes_deal on stage_notes(deal_id);

-- 관리자 — 모든 딜에 대해 그 딜의 담당자와 같은 권한(상태 변경·삭제·추진 기록·답변·첨부 삭제)을 갖는다 — src/lib/auth.js
-- 관리자가 고쳐도 딜의 담당자(owner_id)는 바뀌지 않는다. 담당자 등급 공개 규칙(lib/visibility.js)에는 예외를 두지 않는다
alter table users add column if not exists is_admin boolean not null default false;

-- 썸네일(프로필 사진) — 브라우저에서 192px 정사각형으로 줄인 그림의 data URL. 없으면 이름 글자를 쓴다
alter table users add column if not exists avatar text;

-- 임시저장 — 딜 등록 화면에서 쓰다 만 글('임시저장' 버튼 · 슬라이드 업로드로 만든 항목). 본인에게만 내려보낸다 — src/routes/drafts.js
-- id 는 화면이 만든 문자열이라 담당자 안에서만 고유. data 는 등록 양식의 값 그대로(상품화 방안 · 원본 슬라이드 도형 포함)
create table if not exists drafts (
  user_id   integer not null references users(id) on delete cascade,
  id        text not null,
  name      text not null,
  data      jsonb not null,
  saved_at  timestamptz not null default now(),
  primary key (user_id, id)
);

-- 사람이 추가한 분류 — 딜 등록 · 편집 화면에서 대분류 / 소분류에 새 항목을 더한 것. 기본 목록(src/taxonomy.js)에 합쳐 내려보낸다 — src/lib/categories.js
-- code 는 deals.category / subcategory 에 저장되는 id(u_ 로 시작), kind 는 category(대분류) | sub(소분류), parent 는 소분류가 속한 대분류의 id.
-- created_ymdhms(입력 일시, 한국 시간 YYYYMMDDHH24MISS) · created_by · created_by_name(작업자)은 화면에 내려보내지 않고 여기에만 둔다
create table if not exists custom_categories (
  id              serial primary key,
  code            text not null unique,
  kind            text not null check (kind in ('category', 'sub')),
  parent          text,
  name            text not null,
  created_ymdhms  char(14) not null,
  created_by      integer references users(id) on delete set null,
  created_by_name text
);

-- 경영진 이슈 — 딜마다 생기는 보고 건: 그 딜의 담당자가 경영진에게 올리는 이슈와 그에 대한 경영진의 피드백 — src/routes/exec.js
-- category 는 taxonomy.js ISSUE_CATEGORIES 의 id(내부업무 · 대관 · 예산 · 계열사 · 인사조직 · 규제). ask 는 경영진에게 요청하는 것, due_on 은 목표일,
-- deal_id 는 그 이슈가 달린 딜(쓸 때는 필수 — 라우트에서 본다. 딜이 지워지면 null 로 남는다), status 는 open(진행 중) | done(완료)
alter table users add column if not exists is_exec boolean not null default false;  -- 경영진 — 피드백을 남길 수 있는 사람(관리자가 지정)
create table if not exists exec_issues (
  id          serial primary key,
  category    text not null,
  title       text not null,
  body        text not null,
  ask         text,
  due_on      date,
  deal_id     integer references deals(id) on delete set null,
  status      text not null default 'open' check (status in ('open','done')),
  user_id     integer not null references users(id) on delete cascade,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
-- 이슈의 thread — 시간순으로 쌓인다. kind: go(경영진 판단 "진행") | hold("재검토", body 필수) | comment(경영진 코멘트) | reply(담당자 답글).
-- 값은 라우트(src/routes/exec.js)에서 확인한다. 예전의 check("챙기겠습니다")는 go 로 옮긴다
create table if not exists exec_issue_feedback (
  id          serial primary key,
  issue_id    integer not null references exec_issues(id) on delete cascade,
  kind        text not null,
  body        text,
  user_id     integer not null references users(id) on delete cascade,
  created_at  timestamptz not null default now()
);
alter table exec_issue_feedback drop constraint if exists exec_issue_feedback_kind_check;
update exec_issue_feedback set kind = 'go' where kind = 'check';
-- parent_id: 어느 글에 단 답글인지(없으면 맨 위 글). 답글은 한 단계만 — 답글의 답글은 같은 맨 위 글 아래로 모은다
alter table exec_issue_feedback add column if not exists parent_id integer references exec_issue_feedback(id) on delete cascade;
create index if not exists idx_exec_issue_feedback_issue on exec_issue_feedback(issue_id);
-- thread 의 글(판단 · 답글)에 붙는 첨부 — kind: file(파일명 · mime · size · data) | link(url). 글이 지워지면 함께 지워진다
create table if not exists exec_issue_files (
  id          serial primary key,
  feedback_id integer not null references exec_issue_feedback(id) on delete cascade,
  kind        text not null,
  filename    text,
  mime        text,
  size        integer,
  data        bytea,
  url         text,
  created_at  timestamptz not null default now()
);
create index if not exists idx_exec_issue_files_feedback on exec_issue_files(feedback_id);

-- 외부 파트너 의견 — 심사 단계로 넘어간 딜부터 받는다(src/routes/partners.js). 파트너에게 계정이 없어 담당자가 파트너사 이름과 함께 적는다
-- stance: positive(긍정) | neutral(중립) | negative(부정)
create table if not exists partner_opinions (
  id          serial primary key,
  deal_id     integer not null references deals(id) on delete cascade,
  partner     text not null,
  stance      text not null,
  body        text not null,
  user_id     integer references users(id) on delete set null,
  created_at  timestamptz not null default now()
);
create index if not exists idx_partner_opinions_deal on partner_opinions(deal_id);

-- 딜의 차별성 — 담당자가 딜마다 적는 차별점(point) · 근거(basis) · 근거 링크(url). Executive BI 딜 시트에 나온다(src/routes/diffs.js)
create table if not exists deal_diffs (
  id          serial primary key,
  deal_id     integer not null references deals(id) on delete cascade,
  point       text not null,
  basis       text,
  url         text,
  user_id     integer references users(id) on delete set null,
  created_at  timestamptz not null default now()
);
create index if not exists idx_deal_diffs_deal on deal_diffs(deal_id);

-- 추진 방식(오리지널 · 파트너 · 큐레이션) — 딜마다 방식별 한 줄. 줄이 없는 방식은 '검토 중'(open)으로 읽는다.
-- 상태: open 검토 중 · lead 유력 · dropped 제외 · chosen 확정(딜마다 하나 — routes/routes.js 가 지킨다)
create table if not exists deal_routes (
  deal_id     integer not null references deals(id) on delete cascade,
  route       text not null check (route in ('original','partner','curation')),
  status      text not null default 'open' check (status in ('open','lead','dropped','chosen')),
  reason      text,
  user_id     integer references users(id) on delete set null,
  updated_at  timestamptz not null default now(),
  primary key (deal_id, route)
);
-- 추진 방식 변경 이력 — 상태나 사유가 바뀔 때마다 한 줄
create table if not exists deal_route_log (
  id           serial primary key,
  deal_id      integer not null references deals(id) on delete cascade,
  route        text not null,
  from_status  text,
  to_status    text not null,
  reason       text,
  user_id      integer references users(id) on delete set null,
  created_at   timestamptz not null default now()
);
create index if not exists idx_deal_route_log_deal on deal_route_log(deal_id);
