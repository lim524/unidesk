# UNIDESK v2 — AI-First 학원 보조 데스크

**Gemini 4 + Nano Banana 3** 기반의 올인원 AI 학원 보조 워크스페이스 MVP입니다.

## 주요 기능
1. **랜딩페이지 (`/`)**: 심플한 UNIDESK 심볼 로고, Framer Motion 인터랙티브 AI 데스크 프리뷰, 4대 워크스페이스 소개
2. **오늘의 데스크 (`/desk`)**: 오늘 수업 반, 미입력 학생, 오답 클리닉 필요 학생, 카톡 발송 대기를 AI 1클릭 제안으로 처리
3. **학생 · 수업 통합 시트 (`/students`)**: 출결·숙제·오답·시험성적·교재 진도 단일 뷰 + AI 한 줄 일괄 입력
4. **만능 AI 템플릿 · 리포트 · 카톡 스튜디오 (`/studio`)**:
   - 구조화 블록 모드(학생 성장 리포트, 내신 시험지 DNA 분석) + 자유 레이어 모드(추석 명절 인사, 휴원·특강 안내 포스터)
   - 참조 이미지 업로드 → Gemini 4 Vision 시각 분해 + Nano Banana 3 비주얼 생성 + Visual Self-Critique 보정
   - 자동 생성 입력 양식 + 고화질 PNG 저장 + 카카오톡 발송 큐
5. **AI 문제 · 쌍둥이 시험지 스튜디오 (`/problems`)**: 학생 오답 연동 1:1 쌍둥이·변형 출제, 2-Pass 수학 검산, KaTeX 수식·SVG 도형, 2단 수능형 인쇄 조판
6. **전역 AI 코파일럿 + 3단계 권한/Undo**: 모든 화면에서 편집 전권 실행(Tier 1 즉시 반영+되돌리기 / Tier 2 배치 승인 / Tier 3 삭제·카톡 실제 발송 필수 승인)

## 실행 방법
```bash
cp .env.example .env.local
# GEMINI_API_KEY 및 Supabase 환경변수 설정 (미설정 시에도 로컬 데모 모드로 전체 기능 즉시 체험 가능)
npm install
npm run dev
```

## Supabase 스키마 적용
`supabase/migrations/202612150001_unidesk_v2_core.sql`을 Supabase SQL Editor 또는 CLI로 적용하세요.
