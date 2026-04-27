import { NextRequest, NextResponse } from "next/server";
import { db, schema } from "@/db";
import { eq } from "drizzle-orm";
import { v4 as uuidv4 } from "uuid";
import { syncPayment } from "@/lib/notion-sync";

/**
 * POST /api/payments/import-csv
 * Import real NewebPay CSV format (22 columns, comma-separated).
 *
 * Key columns (1-indexed):
 *  4  商店訂單編號 → newebpayOrderNo
 *  5  主支付方式   → paymentMethod
 *  9  主支付金額   → fallback amount
 * 12  訂單總金額   → primary amount
 * 14  支付日期     → paymentDate (datetime string, we extract date part)
 * 16  訂單支付狀態 → only import rows where this equals "已付款"
 *
 * Accepts multipart/form-data with "file" field, or JSON body with "csvContent".
 */
export async function POST(request: NextRequest) {
  try {
    let csvContent: string;

    const contentType = request.headers.get("content-type") || "";

    if (contentType.includes("multipart/form-data")) {
      const formData = await request.formData();
      const file = formData.get("file") as File | null;
      if (!file) {
        return NextResponse.json({ error: "請上傳 CSV 檔案" }, { status: 400 });
      }
      csvContent = await file.text();
    } else {
      const body = await request.json();
      csvContent = body.csvContent;
      if (!csvContent) {
        return NextResponse.json({ error: "請提供 csvContent" }, { status: 400 });
      }
    }

    const lines = csvContent.trim().split("\n");
    if (lines.length < 2) {
      return NextResponse.json(
        { error: "CSV 至少需要標題列和一筆資料" },
        { status: 400 },
      );
    }

    // Skip header row (line 0)
    const now = new Date().toISOString();
    let imported = 0;
    let skipped = 0;
    let total = 0;

    for (let i = 1; i < lines.length; i++) {
      const line = lines[i].trim();
      if (!line) continue;

      const cols = parseCsvLine(line);
      total++;

      // Column indices are 0-based internally
      const orderNo = stripQuotes(cols[3] ?? "");
      const paymentMethodRaw = stripQuotes(cols[4] ?? "");
      const subAmountStr = stripQuotes(cols[8] ?? "");
      const totalAmountStr = stripQuotes(cols[11] ?? "");
      const paymentDatetime = stripQuotes(cols[13] ?? "");
      const paymentStatus = stripQuotes(cols[15] ?? "");

      // Only import paid rows
      if (paymentStatus !== "已付款") {
        skipped++;
        continue;
      }

      // Determine amount: prefer 訂單總金額, fallback to 主支付金額
      const amount = parseAmount(totalAmountStr) ?? parseAmount(subAmountStr);
      if (amount === null || !orderNo) {
        skipped++;
        continue;
      }

      // Extract date part from "2026-03-27 10:01:03"
      const paymentDate = paymentDatetime.split(" ")[0] || "";
      if (!paymentDate) {
        skipped++;
        continue;
      }

      // Check for duplicate by newebpayOrderNo
      const existing = await db
        .select({ id: schema.payments.id })
        .from(schema.payments)
        .where(eq(schema.payments.newebpayOrderNo, orderNo))
        .get();

      if (existing) {
        skipped++;
        continue;
      }

      const id = uuidv4();

      await db.insert(schema.payments)
        .values({
          id,
          insuredId: null,
          payerName: null,
          amount,
          paymentDate,
          newebpayOrderNo: orderNo,
          paymentMethod: paymentMethodRaw || null,
          matched: 0,
          source: "藍新匯入",
          createdAt: now,
        });

      imported++;

      // Fire-and-forget Notion sync
      if (process.env.NOTION_TOKEN) {
        syncPayment({
          id,
          orderNo: orderNo,
          amount,
          paymentDate,
          paymentMethod: paymentMethodRaw || null,
          insuredName: null,
          source: "藍新匯入",
          matched: false,
        }).catch((err) => console.error("[Notion sync]", err));
      }
    }

    return NextResponse.json({ imported, skipped, total }, { status: 201 });
  } catch (error) {
    return NextResponse.json(
      { error: "匯入 CSV 失敗", detail: String(error) },
      { status: 500 },
    );
  }
}

/** Strip surrounding double-quotes */
function stripQuotes(s: string): string {
  return s.replace(/^"|"$/g, "").trim();
}

/** Parse a number string to integer, return null if invalid */
function parseAmount(s: string): number | null {
  if (!s) return null;
  const n = parseInt(s, 10);
  return isNaN(n) ? null : n;
}

/**
 * Simple CSV line parser that handles quoted fields containing commas.
 * Does NOT handle escaped quotes within quoted fields (not needed for NewebPay).
 */
function parseCsvLine(line: string): string[] {
  const result: string[] = [];
  let current = "";
  let inQuotes = false;

  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      inQuotes = !inQuotes;
      current += ch;
    } else if (ch === "," && !inQuotes) {
      result.push(current);
      current = "";
    } else {
      current += ch;
    }
  }
  result.push(current);
  return result;
}
