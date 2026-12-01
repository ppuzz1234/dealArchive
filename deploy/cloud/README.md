# 클라우드 백엔드 배포 가이드 (Google Cloud Run)

NAS 없이 백엔드를 Google Cloud Run 에 올리는 구성입니다. 프론트와 DB는 그대로입니다.

```
[배포]  main push → GitHub Actions 빌드 → Artifact Registry 업로드 → Cloud Run 이미지 교체
[운영]  사용자 → Cloudflare Pages (프론트)
                   └─ Cloud Run: backend → Supabase Postgres
```

백엔드는 파일을 디스크에 남기지 않습니다(첨부파일도 DB에 저장). 그래서 요청이 없을 때 서버를 0대로 내려도 데이터가 사라지지 않습니다.

## 비용

| 항목 | 무료 범위 | 이 프로젝트의 예상 |
|---|---|---|
| Cloud Run 실행 | 매월 vCPU 180,000초 · 메모리 360,000GiB초 · 요청 200만 건 (요청 처리 중에만 과금되는 방식 기준) | 사내 도구 수준이면 무료 범위 안 |
| Artifact Registry 저장 | 0.5GB | 이미지 정리 정책(아래 3번)을 걸면 무료 범위 안 |
| 외부로 나가는 트래픽 | 북미 리전만 월 1GB 무료 | 서울 리전은 무료분이 없어 **소액 과금 가능**(GB당 과금, 응답이 작아 월 수백 원 이하로 예상) |
| GitHub Actions · ghcr.io | 기존과 동일 | 추가 없음 |

- 무료 범위는 결제 계정 단위로 합산됩니다. 같은 결제 계정에 다른 프로젝트가 있으면 나눠 씁니다.
- 서울(asia-northeast3)은 요금 등급이 한 단계 높아 무료분이 실제로는 30%가량 적게 적용됩니다. 그래도 사내 도구 사용량에는 충분합니다.
- **과금을 만드는 설정:** 최소 인스턴스를 1 이상으로 두기, "항상 CPU 할당"(인스턴스 기준 과금) 켜기, 최대 인스턴스를 크게 두기. 아래 명령은 모두 0원이 되는 쪽으로 맞춰 두었습니다.
- 요청이 한동안 없으면 서버가 내려가고, 다음 첫 요청은 수 초 느립니다.
- 위 수치는 2026-11 기준으로 조사한 값입니다. 가입 전 [Cloud Run 요금](https://cloud.google.com/run/pricing) · [Artifact Registry 요금](https://cloud.google.com/artifact-registry/pricing)에서 다시 확인하세요.

**과금이 절대 없어야 한다면** 카드 등록이 필요 없는 Render 무료 플랜이 대안입니다(맨 아래).

## 0. 사전 준비

- Google Cloud 계정과 결제 계정(카드 등록 필요)
- Supabase 연결 문자열 — 바로 아래 "DB 준비" 참고
- 프론트 도메인(Cloudflare Pages)

### DB 준비 — Barbell 의 Supabase 프로젝트를 같이 쓴다

발굴한 딜을 나중에 Barbell 과 연결할 수 있도록 같은 Supabase 프로젝트를 쓰되, 테이블은 전용 스키마 `dealarchive` 에 두고 접속도 전용 계정으로 합니다.
Barbell 의 테이블(`public`)과 섞이지 않고, 이 백엔드는 Barbell 의 회원·투자자 데이터를 읽을 수 없습니다.

Supabase 대시보드 > **SQL Editor** 에서 한 번 실행합니다(비밀번호는 새로 만든 긴 값으로 바꿉니다. 특수문자가 있으면 연결 문자열에 넣을 때 URL 인코딩이 필요하니 영문·숫자만 쓰는 편이 편합니다).

```sql
create schema if not exists dealarchive;
create role dealarchive_app login password '여기에-새-비밀번호';
grant usage, create on schema dealarchive to dealarchive_app;
alter role dealarchive_app set search_path = dealarchive;

-- 확인: 둘 다 false 가 나와야 한다 (Barbell 테이블을 읽지 못함)
select has_table_privilege('dealarchive_app', 'public.user_master', 'select') as can_read_users,
       has_table_privilege('dealarchive_app', 'public.deal', 'select')        as can_read_deals;
```

연결 문자열은 Barbell 이 쓰는 Session pooler(5432) 주소에서 **계정과 비밀번호만** 바꿉니다.

```
postgresql://dealarchive_app.[PROJECT-REF]:[새 비밀번호]@aws-1-ap-northeast-2.pooler.supabase.com:5432/postgres
```

- 호스트 부분(`aws-…pooler.supabase.com`)은 대시보드 상단 **Connect** 에 나오는 값을 그대로 씁니다.
- 테이블은 직접 만들지 않습니다. 백엔드가 처음 기동할 때 `dealarchive` 스키마 안에 만들고, 비어 있으면 시트 34건을 넣습니다.
- 대시보드 > Settings > Data API 의 **Exposed schemas** 에 `dealarchive` 를 추가하지 않습니다(추가하면 Supabase API 키로도 이 테이블에 접근할 수 있게 됩니다).
- 이 SQL 과 전용 계정의 pooler 접속은 아직 실제 Supabase 에서 실행해 보지 않았습니다. 접속이 거부되면 4번에서 Barbell 과 같은 `postgres` 계정 연결 문자열을 넣고 `DB_SCHEMA` 만 지정해도 테이블은 분리됩니다(이 경우 권한 분리는 되지 않습니다).

아래 명령은 Google Cloud 콘솔 오른쪽 위의 **Cloud Shell** 에 붙여 넣으면 됩니다. 첫 세 줄의 값만 바꿉니다.

## 1. 프로젝트와 저장소 만들기

```sh
PROJECT_ID=dealarchive-prod          # 원하는 프로젝트 ID (전 세계에서 유일해야 함)
REPO=<소유자>/<저장소>               # GitHub 저장소 (소유자/이름, 대소문자 그대로)
REGION=asia-northeast3               # 서울

gcloud projects create $PROJECT_ID
gcloud config set project $PROJECT_ID
# 콘솔 > 결제 에서 이 프로젝트에 결제 계정을 연결한 뒤 계속
gcloud services enable run.googleapis.com artifactregistry.googleapis.com iamcredentials.googleapis.com

gcloud artifacts repositories create dealarchive --repository-format=docker --location=$REGION
```

## 2. GitHub Actions 가 배포할 수 있게 권한 주기

키 파일을 만들지 않고, 이 저장소의 워크플로만 배포 계정을 쓸 수 있게 연결합니다.

```sh
PROJECT_NUMBER=$(gcloud projects describe $PROJECT_ID --format='value(projectNumber)')

gcloud iam service-accounts create github-deploy --display-name="GitHub Actions deploy"
SA=github-deploy@$PROJECT_ID.iam.gserviceaccount.com
for ROLE in roles/run.admin roles/artifactregistry.writer roles/iam.serviceAccountUser; do
  gcloud projects add-iam-policy-binding $PROJECT_ID --member="serviceAccount:$SA" --role=$ROLE --condition=None
done

gcloud iam workload-identity-pools create github --location=global
gcloud iam workload-identity-pools providers create-oidc github --location=global --workload-identity-pool=github \
  --issuer-uri="https://token.actions.githubusercontent.com" \
  --attribute-mapping="google.subject=assertion.sub,attribute.repository=assertion.repository" \
  --attribute-condition="assertion.repository=='$REPO'"
gcloud iam service-accounts add-iam-policy-binding $SA --role=roles/iam.workloadIdentityUser \
  --member="principalSet://iam.googleapis.com/projects/$PROJECT_NUMBER/locations/global/workloadIdentityPools/github/attribute.repository/$REPO"

echo "GCP_WORKLOAD_IDENTITY_PROVIDER = projects/$PROJECT_NUMBER/locations/global/workloadIdentityPools/github/providers/github"
echo "GCP_SERVICE_ACCOUNT            = $SA"
```

## 3. 오래된 이미지 자동 삭제 (저장 용량 0.5GB 안에 머물게)

```sh
cat > policy.json <<'EOF'
[
  { "name": "keep-recent", "action": { "type": "Keep" }, "mostRecentVersions": { "keepCount": 3 } },
  { "name": "delete-old", "action": { "type": "Delete" }, "condition": { "olderThan": "1d" } }
]
EOF
gcloud artifacts repositories set-cleanup-policies dealarchive --location=$REGION --policy=policy.json
```

(콘솔 > Artifact Registry > dealarchive > 정리 정책에서도 같은 설정을 할 수 있습니다.)

## 4. Cloud Run 서비스 만들기

처음에는 예시 이미지로 서비스만 만들어 두고, 실제 이미지는 5번의 자동 배포가 넣습니다.

```sh
gcloud run deploy dealarchive-api --region=$REGION \
  --image=us-docker.pkg.dev/cloudrun/container/hello \
  --allow-unauthenticated \
  --min-instances=0 --max-instances=2 --cpu=1 --memory=512Mi --cpu-throttling \
  --set-env-vars=NODE_ENV=production,CORS_ORIGIN=https://프론트-도메인
```

그다음 콘솔 > Cloud Run > dealarchive-api > **컨테이너** 탭 > **변수 및 보안 비밀** 의 **변수 추가**로 환경변수를 넣고, 오른쪽 위 **다시 배포**를 누릅니다
(콘솔 왼쪽 위의 프로젝트가 이 프로젝트인지 먼저 확인합니다. 2026-12 화면 기준 — 예전 화면에서는 "새 버전 수정 및 배포" 버튼이었습니다).

| 이름 | 값 |
|---|---|
| `DATABASE_URL` | 0번 "DB 준비"의 `dealarchive_app` 연결 문자열 |
| `DB_SCHEMA` | `dealarchive` |
| `ANTHROPIC_API_KEY` | (선택) 슬라이드 업로드 AI 추천을 쓸 때만 |

- `PORT` 는 넣지 않습니다. Cloud Run 이 정해 주는 값을 서버가 그대로 씁니다.
- `DB_SCHEMA` 를 빼면 테이블이 `public` 에 만들어져 Barbell 테이블과 섞입니다. 반드시 넣습니다.
- `DATABASE_URL` 을 비워 두면 컨테이너 안의 임시 DB를 쓰게 되어, 서버가 내려갈 때마다 데이터가 사라집니다. 반드시 넣습니다.
- `CORS_ORIGIN` 에 프론트 주소가 여러 개면 콘솔에서 쉼표로 이어 적습니다.

## 5. GitHub 저장소 변수 넣기

GitHub 저장소 > Settings > Secrets and variables > Actions > **Variables** 탭에 추가합니다(비밀 값이 아니라 변수입니다).

| 변수 | 값 |
|---|---|
| `GCP_PROJECT_ID` | 1번의 프로젝트 ID |
| `GCP_WORKLOAD_IDENTITY_PROVIDER` | 2번 마지막에 출력된 값 |
| `GCP_SERVICE_ACCOUNT` | 2번 마지막에 출력된 값 |
| `GCP_REGION` | (선택) 기본값 `asia-northeast3` |
| `GCP_SERVICE` | (선택) 기본값 `dealarchive-api` |

`GCP_PROJECT_ID` 를 넣는 순간부터 `main` 에 `backend/` 변경이 push 되면 Cloud Run 에 자동 배포됩니다.
바로 배포하려면 Actions 탭에서 마지막 `deploy-backend` 실행을 다시 돌립니다.

## 6. 확인과 프론트 연결

```sh
gcloud run services describe dealarchive-api --region=$REGION --format='value(status.url)'
# 출력된 주소 뒤에 /api/health 를 붙여 열어 본다
```

- Cloudflare Pages 빌드 환경변수에 `VITE_API_BASE=https://<Cloud Run 주소>/api` 를 넣고 다시 빌드합니다.
- 서버 로그의 `DB: postgres · schema dealarchive` 를 확인합니다(`pglite` 로 나오면 `DATABASE_URL` 이, `schema …` 가 없으면 `DB_SCHEMA` 가 빠진 것).
- Supabase 대시보드 > Table Editor 에서 스키마를 `dealarchive` 로 바꿔 `deals` 등 8개 테이블이 생겼는지, `public` 에는 새 테이블이 생기지 않았는지 봅니다.

## 7. 과금 알림

콘솔 > 결제 > **예산 및 알림** 에서 월 1,000원 정도의 예산을 만들고 이메일 알림을 켭니다.
알림은 과금을 막아 주지는 않고 알려 주기만 합니다. 과금이 생기면 Cloud Run 의 최소 인스턴스가 0인지, Artifact Registry 용량이 0.5GB 아래인지부터 확인합니다.

## 접근 제한

이 서비스에는 아직 로그인이 없습니다. Cloud Run 주소를 아는 사람은 누구나 API를 읽고 쓸 수 있으므로, 외부에 주소를 알리기 전에 로그인을 붙이거나 접근 제한을 걸어야 합니다.

## 대안: Render 무료 플랜 (카드 등록 없음)

- 무료 웹 서비스 1개를 월 750시간까지 쓸 수 있고, 카드를 등록하지 않으므로 과금이 생길 수 없습니다.
- 15분 동안 요청이 없으면 서버가 잠들고, 다음 첫 접속은 1분 가까이 걸립니다.
- 설정: Render 대시보드 > New > Web Service > **Existing Image** 에 `ghcr.io/<소유자>/dealarchive-backend:latest` 지정(비공개 이미지면 `read:packages` 토큰 등록),
  환경변수는 위 4번과 같습니다. 새 이미지 반영은 대시보드의 수동 배포 또는 Deploy Hook 호출로 합니다.
