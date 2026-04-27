import { NextRequest, NextResponse } from "next/server";
import { db, schema } from "@/db";
import { eq } from "drizzle-orm";
import { v4 as uuidv4 } from "uuid";
import { parseBirthday } from "@/lib/birthday";
import { calculateAddPremium, calculateRefund } from "@/lib/premium";
import ExcelJS from "exceljs";

// POST /api/import/roster - import historical insurance roster from Excel
export async function POST(request: NextRequest) {
  try {
    const formData = await request.formData();
    const file = formData.get("file") as File | null;
    const organizationId = formData.get("organizationId") as string | null;

    if (!file) {
      return NextResponse.json({ error: "請上傳 Excel 檔案" }, { status: 400 });
    }

    const arrayBuffer = await file.arrayBuffer();
    const workbook = new ExcelJS.Workbook();
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    await (workbook.xlsx as any).load(arrayBuffer);

    const worksheet = workbook.worksheets[0];
    if (!worksheet) {
      return NextResponse.json({ error: "找不到工作表" }, { status: 400 });
    }

    const now = new Date().toISOString();
    const results = {
      insureds: { created: 0, updated: 0, skipped: 0 },
      policies: { added: 0, removed: 0 },
      errors: [] as { row: number; error: string }[],
    };

    // Parse header row to find column indices
    const headerRow = worksheet.getRow(1);
    const headers: Record<string, number> = {};
    headerRow.eachCell((cell, colNumber) => {
      const val = String(cell.value || "").trim();
      headers[val] = colNumber;
    });

    // Expected columns from real data:
    // 編號, 姓名, 連絡電話, ID, 生日, 地址, 單位名稱, 送件日, 生效日, 金額, 內部備註, 退保應退金額, 需繳金額

    const colName = headers["姓名"] || 2;
    const colIdNumber = headers["ID"] || 4;
    const colBirthday = headers["生日"] || 5;
    const colAddress = headers["地址"] || 6;
    const colSubmitDate = headers["送件日"] || 8;
    const colEffectiveDate = headers["生效日"] || 9;
    const colAmount = headers["金額"] || 10;
    const colNotes = headers["內部備註"] || 11;
    const colRefundAmount = headers["退保應退金額"] || 12;

    // Collect all data rows first (eachRow is synchronous)
    const dataRows: Array<{ row: ExcelJS.Row; rowNum: number }> = [];
    worksheet.eachRow((row, rowNum) => {
      if (rowNum === 1) return; // Skip header
      dataRows.push({ row, rowNum });
    });

    // Process each data row asynchronously
    for (const { row, rowNum } of dataRows) {
      try {
        const name = String(row.getCell(colName).value || "").trim();
        if (!name) continue; // Skip empty rows

        const idNumber = String(row.getCell(colIdNumber).value || "").trim();
        if (!idNumber) {
          results.errors.push({ row: rowNum, error: `${name}: 缺少身分證字號` });
          continue;
        }

        const birthdayRaw = String(row.getCell(colBirthday).value || "").trim();
        const address = String(row.getCell(colAddress).value || "").trim();
        const notes = String(row.getCell(colNotes).value || "").trim();
        const amount = Number(row.getCell(colAmount).value) || 0;
        const refundAmount = Number(row.getCell(colRefundAmount).value) || 0;

        // Parse dates
        const effectiveDateRaw = row.getCell(colEffectiveDate).value;
        let effectiveDate = "";
        if (effectiveDateRaw instanceof Date) {
          effectiveDate = effectiveDateRaw.toISOString().split("T")[0];
        } else if (typeof effectiveDateRaw === "string") {
          effectiveDate = effectiveDateRaw.split("T")[0];
        }

        const submitDateRaw = row.getCell(colSubmitDate).value;
        let submitDate = "";
        if (submitDateRaw instanceof Date) {
          submitDate = submitDateRaw.toISOString().split("T")[0];
        } else if (typeof submitDateRaw === "string") {
          submitDate = submitDateRaw.split("T")[0];
        }

        // Parse birthday
        const birthday = parseBirthday(birthdayRaw);

        // Check if insured already exists by ID number
        const existing = await db
          .select()
          .from(schema.insureds)
          .where(eq(schema.insureds.idNumber, idNumber))
          .get();

        let insuredId: string;

        if (existing) {
          insuredId = existing.id;
          // Update if we have new info
          const updates: Record<string, unknown> = {};
          if (birthday && !existing.birthday) updates.birthday = birthday;
          if (birthdayRaw && !existing.birthdayOriginal) updates.birthdayOriginal = birthdayRaw;
          if (address && !existing.address) updates.address = address;
          if (organizationId && !existing.organizationId) updates.organizationId = organizationId;

          if (Object.keys(updates).length > 0) {
            await db.update(schema.insureds)
              .set(updates)
              .where(eq(schema.insureds.id, insuredId));
            results.insureds.updated++;
          } else {
            results.insureds.skipped++;
          }
        } else {
          // Create new insured
          insuredId = uuidv4();
          const hasRefund = refundAmount > 0 || (notes && notes.includes("退保"));
          const status = hasRefund ? "已退保" : "已生效";

          await db.insert(schema.insureds)
            .values({
              id: insuredId,
              name,
              idNumber,
              birthday: birthday || null,
              birthdayOriginal: birthdayRaw || null,
              address: address || null,
              organizationId: organizationId || null,
              status,
              uploadToken: uuidv4(),
              notes: notes || null,
              createdAt: now,
            });
          results.insureds.created++;
        }

        // Create add policy if we have effective date and amount
        if (effectiveDate && amount > 0) {
          // Calculate expiry date (effective date + 365 days = next year same date)
          const effDate = new Date(effectiveDate);
          const expDate = new Date(effDate);
          expDate.setFullYear(expDate.getFullYear() + 1);
          const expiryDate = expDate.toISOString().split("T")[0];

          const { days, premium } = calculateAddPremium(effectiveDate, expiryDate);

          await db.insert(schema.policies)
            .values({
              id: uuidv4(),
              insuredId,
              action: "加保",
              effectiveDate,
              expiryDate,
              insuredDays: days,
              premium: amount, // Use actual amount from Excel, not calculated
              createdAt: submitDate ? new Date(submitDate).toISOString() : now,
              createdBy: "Excel匯入",
            });
          results.policies.added++;

          // Create cancel policy if refund amount exists
          if (refundAmount > 0 && notes) {
            // Parse cancel date from notes (e.g., "3/1退保生效", "4/17 退保生效應退1350")
            const cancelMatch = notes.match(/(\d{1,2})\/(\d{1,2})\s*退保/);
            if (cancelMatch) {
              const year = effDate.getFullYear();
              const month = cancelMatch[1].padStart(2, "0");
              const day = cancelMatch[2].padStart(2, "0");
              const cancelDate = `${year}-${month}-${day}`;

              await db.insert(schema.policies)
                .values({
                  id: uuidv4(),
                  insuredId,
                  action: "退保",
                  effectiveDate: cancelDate,
                  expiryDate,
                  insuredDays: 0,
                  premium: refundAmount,
                  refundType: "退費",
                  createdAt: now,
                  createdBy: "Excel匯入",
                });
              results.policies.removed++;
            }
          }
        }
      } catch (err) {
        results.errors.push({ row: rowNum, error: String(err) });
      }
    }

    return NextResponse.json(results, { status: 201 });
  } catch (error) {
    return NextResponse.json({ error: "匯入失敗", detail: String(error) }, { status: 500 });
  }
}
