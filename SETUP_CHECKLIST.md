# UNIDESK 상용화 설정 & 환경변수 체크리스트 (P0 ~ P1)

배포(Vercel 등) 및 로컬 실행(`.env.local`) 시 연결해야 하는 **Supabase SQL**과 **환경변수 전체 목록**입니다.

---

## 1. Supabase SQL 마이그레이션 (1회 실행)

Supabase 대시보드 → **SQL Editor**에서 아래 파일들을 순서대로(아직 실행하지 않은 것만) 복사해 실행하세요.

1. `supabase/migrations/202612150001_unidesk_v2_core.sql` (기본 코어)
2. `supabase/migrations/202612170001_unidesk_p0_security.sql` (API Rate Limit 보안)
3. `supabase/migrations/202612170002_unidesk_cloud_sync_and_kakao.sql` (클라우드 동기화 · PC 카톡 큐)
4. **`supabase/migrations/202612240001_unidesk_p0_p1_billing_and_storage.sql`** (**이번 P0/P1 필수**)
   - 생성 항목:
     - 포인트 지갑 (`unidesk_point_wallets`) & 불변 포인트 원장 (`unidesk_point_ledger`)
     - 계좌이체 충전 신청 (`unidesk_payment_requests`)
     - 정규화 문제은행 (`unidesk_problem_bank`) & 저장 시험지 (`unidesk_saved_exam_papers`)
     - 도형 이미지용 Storage 버킷 (`unidesk-assets`)
     - 포인트 조회·차감·자동환불·원자적 입금승인 RPC 4종

---

## 2. 필수 환경변수 (서비스 기본 구동)

| 환경변수 | 필수 여부 | 설명 | 발급/확인 위치 |
|---|---|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | **필수** | Supabase 프로젝트 URL | Supabase → Project Settings → API |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | **필수** | 클라이언트용 공개 `anon` 키 | Supabase → Project Settings → API |
| `SUPABASE_SERVICE_ROLE_KEY` | **필수 (결제 승인)** | 관리자 승인(`/admin`) · 웹훅 자동승인 전용 서버 키 (**절대 클라이언트 노출 금지**) | Supabase → Project Settings → API (`service_role`) |
| `GEMINI_API_KEY` | **필수 (AI 기능)** | 문제 출제 · OCR · 채점 사진 오답 추출 · 코파일럿 | Google AI Studio |
| `UNIDESK_ALLOW_DEMO_API` | 권장 `false` | 프로덕션에서 Supabase 없이 임시 데모로만 열 때만 `true` | 기본값 `false` |

---

## 3. 계좌이체 결제 · 관리자 승인 환경변수 (P0 필수)

| 환경변수 | 필수 여부 | 설명 | 예시 |
|---|---|---|---|
| `NEXT_PUBLIC_BANK_NAME` | **필수** | 학원 원장님께 표시할 입금 은행명 | `토스뱅크`, `국민은행`, `기업은행` |
| `NEXT_PUBLIC_BANK_ACCOUNT` | **필수** | 입금 계좌번호 | `1000-0000-0000` |
| `NEXT_PUBLIC_BANK_HOLDER` | **필수** | 예금주명 (사업자/법인명) | `유니데스크` |
| `UNIDESK_ADMIN_EMAILS` | **필수** | `/admin` 입금 승인 콘솔 접근 허용 이메일 (쉼표로 복수 지정 가능) | `ceo@academy.kr,ops@academy.kr` |

> **관리자 승인 페이지 경로:** `https://내도메인/admin`  
> 입금 확인 후 **1클릭 승인** 시 포인트가 즉시 지급되며, 우측 상단에서 **세금계산서 발행용 CSV**를 다운로드해 홈택스/팝빌에 업로드할 수 있습니다.

---

## 4. 선택 환경변수 (자동화 · 알림 · 공식 알림톡)

### 4-1. 입금 신청 알림 & 페이액션(PayAction) 무통장 자동입금확인
| 환경변수 | 설명 | 설정 방법 |
|---|---|---|
| `PAYMENT_ALERT_WEBHOOK_URL` | 원장님이 충전 신청 또는 `입금 완료 알림` 클릭 시 대표님께 즉시 알림 전송 | Discord 채널 웹훅 또는 Slack Incoming Webhook URL 입력 |
| `PAYACTION_WEBHOOK_SECRET` | 페이액션(PayAction) 자동 입금 확인 시 위변조 검증용 시크릿 키 | 페이액션 대시보드에서 Webhook URL을 `https://내도메인/api/payments/webhook`으로 등록하고, 헤더(`x-payaction-secret` 또는 `x-webhook-secret`)와 동일한 시크릿 입력 |

### 4-2. 공식 카카오 알림톡 발송 (솔라피 Solapi, P1)
PC 카톡 발송 앱 없이도 학부모 휴대폰 번호로 공식 카카오 알림톡(템플릿 미등록 시 LMS/SMS 폴백)을 보낼 때 설정합니다.

| 환경변수 | 설명 | 발급 위치 |
|---|---|---|
| `SOLAPI_API_KEY` | 솔라피 API Key | Solapi 콘솔 → API Key 관리 |
| `SOLAPI_API_SECRET` | 솔라피 API Secret | Solapi 콘솔 → API Key 관리 |
| `SOLAPI_SENDER_PHONE` | 사전 등록된 발신번호 (숫자만 또는 하이픈 포함) | Solapi 콘솔 → 발신번호 관리 |
| `SOLAPI_PF_ID` | 카카오 비즈니스 채널 PFID (`KA01PF...`) | Solapi 콘솔 → 카카오 채널 연동 |
| `SOLAPI_TEMPLATE_ID` | 검수 승인된 알림톡 템플릿 ID (비워두면 문자 LMS/SMS로 자동 발송) | Solapi 콘솔 → 알림톡 템플릿 |

### 4-3. AI 모델 & PC 브리지 오버라이드 (기본값 사용 시 생략 가능)
| 환경변수 | 기본값 | 설명 |
|---|---|---|
| `GEMINI_4_REASONING_MODEL` | `gemini-4-neon` | 수학 문제 출제 · 2-Pass 검산용 최상위 추론 모델 |
| `GEMINI_4_FAST_MODEL` | `gemini-4-hydrogen` | 일반 리포트 · 비전 추출 모델 |
| `NANOBANANA_3_MODEL` | `gemini-3.1-flash-image-preview` | 템플릿 배경 · 일러스트 생성 모델 |
| `KAKAO_BRIDGE_MODE` | `queue_pull` | `queue_pull` (클라우드 권장) 또는 `local_push` |
| `KAKAO_LOCAL_BRIDGE_URL` | `http://127.0.0.1:5005` | 로컬 PC 브리지 직접 호출 주소 |

---

## 5. `.env.local` 복붙용 템플릿

```env
# === 1. Supabase (필수) ===
NEXT_PUBLIC_SUPABASE_URL=https://xxxx.supabase.co
NEXT_PUBLIC_SUPABASE_ANON_KEY=eyJhbGciOi...
SUPABASE_SERVICE_ROLE_KEY=eyJhbGciOi...
UNIDESK_ALLOW_DEMO_API=false

# === 2. Google Gemini AI (필수) ===
GEMINI_API_KEY=AIza...

# === 3. 계좌이체 결제 & 관리자 승인 (필수) ===
NEXT_PUBLIC_BANK_NAME=토스뱅크
NEXT_PUBLIC_BANK_ACCOUNT=1000-0000-0000
NEXT_PUBLIC_BANK_HOLDER=유니데스크
UNIDESK_ADMIN_EMAILS=대표님이메일@example.com

# === 4. 입금 알림 & 페이액션 자동 승인 (선택) ===
PAYMENT_ALERT_WEBHOOK_URL=
PAYACTION_WEBHOOK_SECRET=

# === 5. 공식 카카오 알림톡 Solapi (선택) ===
SOLAPI_API_KEY=
SOLAPI_API_SECRET=
SOLAPI_SENDER_PHONE=
SOLAPI_PF_ID=
SOLAPI_TEMPLATE_ID=
```
