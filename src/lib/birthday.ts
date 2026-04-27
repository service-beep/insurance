/**
 * 生日格式解析器
 * 支援多種民國年格式：
 * - 381001（6碼民國年月日）
 * - 0750509（7碼民國年月日，前補零）
 * - 094.06.17（含小數點民國年）
 * - 75/9/20 或 84/02/21（含斜線民國年，月日可不補零）
 * - 1990-01-01（西元年）
 */

/** 將民國年轉換為西元年 */
function rocToAD(rocYear: number): number {
  return rocYear + 1911;
}

/** 解析各種生日格式，回傳 YYYY-MM-DD */
export function parseBirthday(raw: string): string | null {
  if (!raw) return null;
  const cleaned = raw.trim();

  // 格式：094.06.17 或 94.06.17（含小數點的民國年）
  const dotMatch = cleaned.match(/^0?(\d{2,3})\.(\d{2})\.(\d{2})$/);
  if (dotMatch) {
    const year = rocToAD(parseInt(dotMatch[1]));
    return `${year}-${dotMatch[2]}-${dotMatch[3]}`;
  }

  // 格式：75/9/20 或 84/02/21（含斜線的民國年，月日可不補零）
  const slashMatch = cleaned.match(/^0?(\d{2,3})\/(\d{1,2})\/(\d{1,2})$/);
  if (slashMatch) {
    const year = rocToAD(parseInt(slashMatch[1]));
    const month = slashMatch[2].padStart(2, "0");
    const day = slashMatch[3].padStart(2, "0");
    return `${year}-${month}-${day}`;
  }

  // 格式：0750509（7碼，0+民國年2碼+月2碼+日2碼）
  if (/^\d{7}$/.test(cleaned) && cleaned.startsWith("0")) {
    const rocYear = parseInt(cleaned.slice(0, 3));
    const month = cleaned.slice(3, 5);
    const day = cleaned.slice(5, 7);
    const year = rocToAD(rocYear);
    return `${year}-${month}-${day}`;
  }

  // 格式：381001（6碼，民國年2碼+月2碼+日2碼）
  if (/^\d{6}$/.test(cleaned)) {
    const rocYear = parseInt(cleaned.slice(0, 2));
    const month = cleaned.slice(2, 4);
    const day = cleaned.slice(4, 6);
    const year = rocToAD(rocYear);
    return `${year}-${month}-${day}`;
  }

  // 格式：西元年 YYYY-MM-DD 或 YYYY/MM/DD
  const adMatch = cleaned.match(/^(\d{4})[-/](\d{2})[-/](\d{2})$/);
  if (adMatch) {
    return `${adMatch[1]}-${adMatch[2]}-${adMatch[3]}`;
  }

  return null;
}

/** 將 YYYY-MM-DD 轉為民國年格式顯示 */
export function formatToROC(isoDate: string): string {
  if (!isoDate) return "";
  const parts = isoDate.split("-");
  if (parts.length !== 3) return isoDate;
  const rocYear = parseInt(parts[0]) - 1911;
  return `民國 ${rocYear} 年 ${parseInt(parts[1])} 月 ${parseInt(parts[2])} 日`;
}
