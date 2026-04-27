/**
 * 保費計算引擎
 * 年費 = 1200 元/人（富邦產險按天計算）
 * 公式 = ROUND(1200 × 投保天數 ÷ 該保單年度天數, 0)
 * 閏年 366 天，平年 365 天
 */

const ANNUAL_PREMIUM = 1200;

/** 判斷是否為閏年 */
export function isLeapYear(year: number): boolean {
  return (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
}

/** 取得保單年度天數（依生效日所屬年度判斷閏年） */
export function getDaysInPolicyYear(effectiveDate: string): number {
  const year = new Date(effectiveDate).getFullYear();
  return isLeapYear(year) ? 366 : 365;
}

/** 計算兩個日期之間的天數 */
export function daysBetween(startDate: string, endDate: string): number {
  const start = new Date(startDate);
  const end = new Date(endDate);
  const diffMs = end.getTime() - start.getTime();
  return Math.round(diffMs / (1000 * 60 * 60 * 24));
}

/** 加保保費計算：生效日到到期日的天數 */
export function calculateAddPremium(effectiveDate: string, expiryDate: string): {
  days: number;
  premium: number;
} {
  const days = daysBetween(effectiveDate, expiryDate);
  const daysInYear = getDaysInPolicyYear(effectiveDate);
  const premium = Math.round((ANNUAL_PREMIUM * days / daysInYear));
  return { days, premium };
}

/** 退保退費計算：退保日到到期日「未保天數」的金額 */
export function calculateRefund(cancelDate: string, expiryDate: string): {
  uninsuredDays: number;
  refundAmount: number;
} {
  const uninsuredDays = daysBetween(cancelDate, expiryDate);
  const daysInYear = getDaysInPolicyYear(cancelDate);
  const refundAmount = Math.round((ANNUAL_PREMIUM * uninsuredDays / daysInYear));
  return { uninsuredDays, refundAmount };
}

/** 結算尾款 = 全年加保總保費 − 全年退保總退費 − 已付頭款 */
export function calculateBalance(
  totalAddPremium: number,
  totalRefund: number,
  paidAmount: number
): number {
  return totalAddPremium - totalRefund - paidAmount;
}

/** 計算付款日（下下週三） */
export function calculatePaymentDueDate(requestDate: string): string {
  const date = new Date(requestDate);
  // 找到下週三
  const dayOfWeek = date.getDay();
  const daysUntilNextWed = ((3 - dayOfWeek + 7) % 7) || 7;
  // 下下週三 = 下週三 + 7天
  const dueDate = new Date(date);
  dueDate.setDate(date.getDate() + daysUntilNextWed + 7);
  return dueDate.toISOString().split("T")[0];
}
