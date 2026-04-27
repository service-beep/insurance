import fs from "fs";

export interface OcrResult {
  fullText: string;
  idNumber: string | null;
  name: string | null;
  birthday: string | null;
  address: string | null;
}

// ---------------------------------------------------------------------------
// Google Cloud Vision API — via API Key (fast, no Service Account needed)
// ---------------------------------------------------------------------------

const VISION_API_KEY = process.env.GOOGLE_VISION_API_KEY || "";
const VISION_API_URL = "https://vision.googleapis.com/v1/images:annotate";

function isVisionConfigured(): boolean {
  return !!VISION_API_KEY;
}

async function visionOCR(imagePath: string): Promise<string> {
  const imageBuffer = fs.readFileSync(imagePath);
  const base64Image = imageBuffer.toString("base64");

  const body = {
    requests: [
      {
        image: { content: base64Image },
        features: [{ type: "TEXT_DETECTION" }],
        imageContext: {
          languageHints: ["zh-TW", "en"],
        },
      },
    ],
  };

  const res = await fetch(`${VISION_API_URL}?key=${VISION_API_KEY}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });

  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`Vision API error ${res.status}: ${errText}`);
  }

  const data = await res.json();
  const annotations = data.responses?.[0]?.textAnnotations;
  if (!annotations || annotations.length === 0) return "";
  return annotations[0].description || "";
}

// ---------------------------------------------------------------------------
// Taiwan ID number extraction
// ---------------------------------------------------------------------------

function extractIdNumber(text: string): string | null {
  // Standard pattern: A123456789 (1 uppercase letter + 1 or 2 + 8 digits)
  const match = text.match(/[A-Z][12]\d{8}/);
  if (match) return match[0];

  // Sometimes OCR misreads: O→0, I→1, l→1, S→5
  const fuzzyMatch = text.match(/[A-Z][Il1l2]\d{7,8}/);
  if (fuzzyMatch) {
    let fixed = fuzzyMatch[0];
    fixed = fixed.replace(/^([A-Z])[Il]/, "$11");
    if (/[A-Z][12]\d{8}/.test(fixed)) return fixed;
  }

  return null;
}

// ---------------------------------------------------------------------------
// Name extraction from OCR text
// ---------------------------------------------------------------------------

function extractName(text: string): string | null {
  // Pattern 1: "姓名" followed by Chinese characters
  const nameMatch = text.match(/姓\s*名[\s:：]*([一-龥\u4e00-\u9fff]{2,5})/);
  if (nameMatch) return nameMatch[1].trim();

  // Pattern 2: Line-by-line search
  const lines = text.split(/\n/);
  for (const line of lines) {
    if (line.includes("姓名") || line.includes("姓 名")) {
      const m = line.match(/(?:姓\s*名[\s:：]*)([一-龥\u4e00-\u9fff]{2,5})/);
      if (m) return m[1].trim();
    }
  }

  return null;
}

// ---------------------------------------------------------------------------
// Birthday extraction from Taiwan ID card front
// ---------------------------------------------------------------------------

function extractBirthday(text: string): string | null {
  // Pattern 1: "民國 57 年 6 月 5 日" (with or without spaces)
  const patterns = [
    /出\s*生[^民]*民國\s*(\d{1,3})\s*年\s*(\d{1,2})\s*月\s*(\d{1,2})\s*日/,
    /民國\s*(\d{1,3})\s*年\s*(\d{1,2})\s*月\s*(\d{1,2})\s*日/,
  ];

  for (const pattern of patterns) {
    const match = text.match(pattern);
    if (match) {
      const rocYear = parseInt(match[1], 10);
      const month = parseInt(match[2], 10);
      const day = parseInt(match[3], 10);
      const westernYear = rocYear + 1911;
      const mm = String(month).padStart(2, "0");
      const dd = String(day).padStart(2, "0");
      return `${westernYear}-${mm}-${dd}`;
    }
  }

  return null;
}

// ---------------------------------------------------------------------------
// Address extraction from Taiwan ID card back
// ---------------------------------------------------------------------------

function extractAddress(text: string): string | null {
  const lines = text.split(/\n/).map((l) => l.trim()).filter(Boolean);
  const labelPattern = /^(父|母|丹|配\s*偶|役\s*別|出\s*生|發\s*證|住\s*址|[\d|]{6,})/;

  // Strategy 1: Find "住址" label, then collect address from BOTH above and below
  // Google Vision OCR on Taiwan ID back often outputs:
  //   [6] "臺北市內湖區葫洲里1鄰"    ← address part 1 (ABOVE the label!)
  //   [7] "住址"                       ← label alone on its own line
  //   [8] "民權東路六段283巷165弄218號"  ← address part 2 (below)
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (!/住\s*址/.test(line)) continue;

    // Extract text after "住址" on the same line (if any)
    const afterLabel = line.replace(/.*住\s*址\s*[：:\s]*/, "").trim();

    // --- Collect lines ABOVE the label (address part that OCR placed before) ---
    // Google Vision sometimes puts the address content ABOVE the "住址" label
    let aboveParts: string[] = [];
    for (let j = i - 1; j >= 0; j--) {
      const prevLine = lines[j].trim();
      // Stop if we hit another field label
      if (labelPattern.test(prevLine)) break;
      // If the line BEFORE this one is a known label, this line is that label's value — skip
      if (j > 0 && labelPattern.test(lines[j - 1].trim())) break;
      // Must look like a real address fragment: has 區/鄉/鎮/里/鄰/路/街/巷/弄/號/樓
      // (not just a city name like "臺北市")
      if (!/[區鄉鎮村里鄰路街巷弄段號樓]/.test(prevLine)) break;
      aboveParts.unshift(prevLine);
    }

    // --- Collect lines BELOW the label ---
    let belowParts: string[] = [];
    for (let j = i + 1; j < lines.length; j++) {
      const nextLine = lines[j].trim();
      if (labelPattern.test(nextLine)) break;
      if (!/[\u4e00-\u9fff\d]/.test(nextLine)) break;
      belowParts.push(nextLine);
      if (/[號樓]/.test(nextLine)) break;
    }

    // Combine: above parts + same-line text + below parts
    const allParts = [...aboveParts, afterLabel, ...belowParts].filter(Boolean);
    const address = allParts.join("").replace(/\s+/g, "");

    if (address.length >= 6 && /[\u4e00-\u9fff]/.test(address)) {
      return address;
    }
  }

  // Strategy 2: Look for Taiwan address pattern anywhere in the full text
  const fullText = text.replace(/\s+/g, "");
  const addrMatch = fullText.match(
    /([\u4e00-\u9fff]{1,3}[市縣][\u4e00-\u9fff\d巷弄號樓之鄰里路街段區鎮鄉村]+[號樓][\u4e00-\u9fff\d]*)/
  );
  if (addrMatch && addrMatch[1].length >= 8) return addrMatch[1];

  return null;
}

// ---------------------------------------------------------------------------
// Document type classification
// ---------------------------------------------------------------------------

export function classifyDocumentType(
  ocrText: string,
  hasIdNumber: boolean
): {
  type: "身分證正面" | "身分證反面" | "居服員證" | null;
  birthday: string | null;
  address: string | null;
} {
  const text = ocrText.replace(/\s+/g, "");

  // Care worker certificate
  if (
    text.includes("照顧服務") ||
    text.includes("居家服務") ||
    text.includes("居服員") ||
    text.includes("照服員") ||
    text.includes("結業證書") ||
    text.includes("訓練證明")
  ) {
    return { type: "居服員證", birthday: null, address: null };
  }

  // ID card front: has title, name, birthday
  if (
    text.includes("國民身分證") ||
    text.includes("身分證") ||
    (text.includes("姓名") && text.includes("出生"))
  ) {
    const birthday = extractBirthday(ocrText);
    return { type: "身分證正面", birthday, address: null };
  }

  // ID card back: has address, military service
  if (
    text.includes("役別") ||
    text.includes("住址") ||
    text.includes("配偶") ||
    text.includes("戶籍地址")
  ) {
    const address = extractAddress(ocrText);
    return { type: "身分證反面", birthday: null, address };
  }

  // Fallback: if has ID number, assume front
  if (hasIdNumber) {
    const birthday = extractBirthday(ocrText);
    return { type: "身分證正面", birthday, address: null };
  }

  return { type: null, birthday: null, address: null };
}

// ---------------------------------------------------------------------------
// Main OCR function — Google Vision (fast) with Tesseract fallback
// ---------------------------------------------------------------------------

/**
 * Perform OCR on an image file.
 * Uses Google Cloud Vision API if configured (< 1 second).
 * Falls back to Tesseract.js (slow, ~30+ seconds).
 */
export async function performOCR(imagePath: string): Promise<OcrResult> {
  try {
    let fullText = "";

    if (isVisionConfigured()) {
      // === Google Cloud Vision — fast path ===
      console.log("[OCR] Using Google Cloud Vision API");
      fullText = await visionOCR(imagePath);
    } else {
      // === Tesseract.js fallback — slow path ===
      console.log("[OCR] Google Vision not configured, using Tesseract.js (slow)");
      const { createWorker } = await import("tesseract.js");
      const worker = await createWorker("eng");
      try {
        const { data } = await worker.recognize(imagePath);
        fullText = data.text;
      } finally {
        await worker.terminate();
      }
    }

    const idNumber = extractIdNumber(fullText);
    const name = extractName(fullText);
    const birthday = extractBirthday(fullText);
    const address = extractAddress(fullText);

    return { fullText, idNumber, name, birthday, address };
  } catch (error) {
    console.error("[OCR] Processing failed:", error);
    return { fullText: "", idNumber: null, name: null, birthday: null, address: null };
  }
}

/**
 * Full OCR with Chinese support (Google Vision handles this natively).
 * For Tesseract fallback, loads chi_tra model (very slow).
 */
export async function performFullOCR(imagePath: string): Promise<OcrResult> {
  // Google Vision already returns Chinese text, so same as performOCR
  if (isVisionConfigured()) {
    return performOCR(imagePath);
  }

  // Tesseract with Chinese — very slow, avoid if possible
  try {
    const { createWorker } = await import("tesseract.js");
    const worker = await createWorker("eng+chi_tra");
    try {
      const { data } = await worker.recognize(imagePath);
      const fullText = data.text;
      const idNumber = extractIdNumber(fullText);
      const name = extractName(fullText);
      const birthday = extractBirthday(fullText);
      const address = extractAddress(fullText);
      return { fullText, idNumber, name, birthday, address };
    } finally {
      await worker.terminate();
    }
  } catch (error) {
    console.error("[OCR] Full processing failed:", error);
    return { fullText: "", idNumber: null, name: null, birthday: null, address: null };
  }
}
