export interface BillingProduct {
  code: string;
  name: string;
  kind: "subscription" | "topup";
  priceSupplyKrw: number; // VAT 별도
  priceTotalKrw: number; // VAT 10% 포함 실제 입금액
  points: number;
  badge?: string;
  description: string;
}

export const BILLING_PRODUCTS: BillingProduct[] = [
  {
    code: "starter_monthly",
    name: "Starter 월 구독 (1인 공부방·교습소)",
    kind: "subscription",
    priceSupplyKrw: 49_000,
    priceTotalKrw: 53_900,
    points: 400,
    description: "월 400P 포함 · 학생 30명 · 기본 기능 무제한",
  },
  {
    code: "pro_monthly",
    name: "Pro 월 구독 (중소형 학원 주력)",
    kind: "subscription",
    priceSupplyKrw: 99_000,
    priceTotalKrw: 108_900,
    points: 1_200,
    badge: "인기",
    description: "월 1,200P 포함 · 학생 100명 · 강사 5명",
  },
  {
    code: "academy_monthly",
    name: "Academy 월 구독 (중대형 학원)",
    kind: "subscription",
    priceSupplyKrw: 199_000,
    priceTotalKrw: 218_900,
    points: 3_000,
    description: "월 3,000P 포함 · 학생 300명 · 강사 무제한",
  },
  {
    code: "topup_500",
    name: "500P 추가 충전팩",
    kind: "topup",
    priceSupplyKrw: 39_000,
    priceTotalKrw: 42_900,
    points: 500,
    description: "78원/P · 시험기간 긴급 충전용",
  },
  {
    code: "topup_1500",
    name: "1,500P 추가 충전팩",
    kind: "topup",
    priceSupplyKrw: 99_000,
    priceTotalKrw: 108_900,
    points: 1_500,
    badge: "시험기간 추천",
    description: "66원/P · 내신 대비 1개월 집중 사용",
  },
  {
    code: "topup_5000",
    name: "5,000P 대량 충전팩",
    kind: "topup",
    priceSupplyKrw: 290_000,
    priceTotalKrw: 319_000,
    points: 5_000,
    description: "58원/P · 중대형 학원·다강사 최저 단가",
  },
];

export function getBillingProduct(code: string): BillingProduct | undefined {
  return BILLING_PRODUCTS.find(p => p.code === code);
}

export function getPublicBankInfo() {
  return {
    bankName: process.env.NEXT_PUBLIC_BANK_NAME?.trim() || "입금 계좌 미설정",
    accountNumber: process.env.NEXT_PUBLIC_BANK_ACCOUNT?.trim() || "환경변수에 계좌번호를 등록해 주세요",
    accountHolder: process.env.NEXT_PUBLIC_BANK_HOLDER?.trim() || "유니데스크",
    configured: Boolean(
      process.env.NEXT_PUBLIC_BANK_NAME?.trim() && process.env.NEXT_PUBLIC_BANK_ACCOUNT?.trim()
    ),
  };
}

export function isAdminEmail(email?: string | null): boolean {
  if (!email) return false;
  const raw = process.env.UNIDESK_ADMIN_EMAILS || "";
  const allowed = raw
    .split(",")
    .map(s => s.trim().toLowerCase())
    .filter(Boolean);
  if (allowed.length === 0) return process.env.NODE_ENV !== "production";
  return allowed.includes(email.trim().toLowerCase());
}

export interface PaymentRequestRow {
  id: string;
  owner_id: string;
  owner_email: string;
  academy_id?: string | null;
  academy_name: string;
  plan_code: string;
  plan_name: string;
  is_subscription: boolean;
  amount_krw: number;
  points_granted: number;
  depositor_name: string;
  deposit_code: string;
  receipt_type: "none" | "tax_invoice" | "cash_receipt";
  business_number: string;
  business_name: string;
  receipt_email: string;
  receipt_phone: string;
  status: "pending" | "notified" | "approved" | "rejected" | "canceled";
  admin_note: string;
  approved_by?: string | null;
  approved_at?: string | null;
  created_at: string;
}

export interface PointLedgerRow {
  id: string;
  delta: number;
  balance_after: number;
  kind: "charge" | "consume" | "refund" | "bonus";
  action: string;
  reference_id?: string | null;
  memo: string;
  created_at: string;
}
