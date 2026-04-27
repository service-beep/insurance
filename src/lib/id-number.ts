/**
 * 台灣身分證字號驗證
 * 格式：1 碼英文 + 9 碼數字
 * 第 2 碼：1=男、2=女
 * 第 10 碼：檢查碼（加權合計 mod 10 == 0）
 */

const LETTER_MAP: Record<string, number> = {
  A: 10, B: 11, C: 12, D: 13, E: 14, F: 15, G: 16, H: 17,
  I: 34, J: 18, K: 19, L: 20, M: 21, N: 22, O: 35, P: 23,
  Q: 24, R: 25, S: 26, T: 27, U: 28, V: 29, W: 32, X: 30,
  Y: 31, Z: 33,
};

export function validateIdNumber(idNumber: string): {
  valid: boolean;
  error?: string;
} {
  if (!idNumber || idNumber.length !== 10) {
    return { valid: false, error: "身分證字號必須為 10 碼" };
  }

  const upper = idNumber.toUpperCase();
  const letter = upper[0];
  const digits = upper.slice(1);

  if (!/^[A-Z]$/.test(letter)) {
    return { valid: false, error: "第一碼必須為英文字母" };
  }

  if (!/^\d{9}$/.test(digits)) {
    return { valid: false, error: "後九碼必須為數字" };
  }

  const gender = parseInt(digits[0]);
  if (gender !== 1 && gender !== 2) {
    return { valid: false, error: "第二碼必須為 1（男）或 2（女）" };
  }

  // 驗證檢查碼
  const letterValue = LETTER_MAP[letter];
  const n1 = Math.floor(letterValue / 10);
  const n2 = letterValue % 10;

  const weights = [1, 9, 8, 7, 6, 5, 4, 3, 2, 1];
  let sum = n1 + n2 * 9;

  for (let i = 0; i < 9; i++) {
    sum += parseInt(digits[i]) * weights[i + 1];
  }

  if (sum % 10 !== 0) {
    return { valid: false, error: "身分證字號檢查碼不正確" };
  }

  return { valid: true };
}

/** 從身分證字號判斷性別 */
export function getGenderFromId(idNumber: string): "男" | "女" | null {
  if (!idNumber || idNumber.length < 2) return null;
  const code = idNumber[1];
  if (code === "1") return "男";
  if (code === "2") return "女";
  return null;
}
