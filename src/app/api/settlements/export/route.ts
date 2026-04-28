import { NextRequest, NextResponse } from "next/server";
import { db, schema } from "@/db";
import { eq, and, sql } from "drizzle-orm";
import ExcelJS from "exceljs";
import { isLeapYear } from "@/lib/premium";

// GET /api/settlements/export
// Optional filters: policyYear, fromDate, toDate, fromSerial, toSerial
// 匯出富邦請款明細 Excel（格式對齊富邦投保清冊範本）
export async function GET(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url);
    const policyYear = searchParams.get("policyYear") || "2025-2026";
    const fromDate = searchParams.get("fromDate");
    const toDate = searchParams.get("toDate");
    const fromSerial = searchParams.get("fromSerial");
    const toSerial = searchParams.get("toSerial");

    const [startYear] = policyYear.split("-").map(Number);
    const defaultStart = `${startYear}-01-23`;
    const defaultEnd = `${startYear + 1}-01-23`;
    const daysInYear = isLeapYear(startYear) ? 366 : 365;

    const yearStart = fromDate || defaultStart;
    // Treat toDate as inclusive
    const yearEnd = toDate
      ? new Date(new Date(toDate).getTime() + 86400000).toISOString().split("T")[0]
      : defaultEnd;
    const fromSerialNum = fromSerial ? parseInt(fromSerial, 10) : null;
    const toSerialNum = toSerial ? parseInt(toSerial, 10) : null;

    // Get all policies in the window with insured details
    const allPolicies = await db
      .select({
        action: schema.policies.action,
        insuredName: schema.insureds.name,
        idNumber: schema.insureds.idNumber,
        birthday: schema.insureds.birthdayOriginal,
        address: schema.insureds.address,
        effectiveDate: schema.policies.effectiveDate,
        expiryDate: schema.policies.expiryDate,
        insuredDays: schema.policies.insuredDays,
        premium: schema.policies.premium,
        createdAt: schema.policies.createdAt,
      })
      .from(schema.policies)
      .innerJoin(schema.insureds, eq(schema.policies.insuredId, schema.insureds.id))
      .leftJoin(schema.organizations, eq(schema.insureds.organizationId, schema.organizations.id))
      .where(
        and(
          sql`${schema.policies.effectiveDate} >= ${yearStart}`,
          sql`${schema.policies.effectiveDate} < ${yearEnd}`,
          ...(fromSerialNum !== null ? [sql`${schema.insureds.serialNo} >= ${fromSerialNum}`] : []),
          ...(toSerialNum !== null ? [sql`${schema.insureds.serialNo} <= ${toSerialNum}`] : []),
        )
      )
      .orderBy(schema.policies.effectiveDate);

    const addPolicies = allPolicies.filter(p => p.action === "加保");
    const cancelPolicies = allPolicies.filter(p => p.action === "退保");

    // Create Excel — single sheet matching Fubon format
    const workbook = new ExcelJS.Workbook();
    const sheet = workbook.addWorksheet(`${startYear}投保名冊`);

    // Column definitions: 批改, 序號, 姓名, 身分證字號, 生日, 聯絡地址, 生效日, 到期日, 投保天數, 保險費
    const colDefs = [
      { header: "批改", key: "A", width: 8 },
      { header: "序號", key: "B", width: 8 },
      { header: "姓名", key: "C", width: 12 },
      { header: "身分證字號", key: "D", width: 15 },
      { header: "生日", key: "E", width: 12 },
      { header: "聯絡地址", key: "F", width: 35 },
      { header: "生效日", key: "G", width: 14 },
      { header: "到期日", key: "H", width: 14 },
      { header: "投保天數", key: "I", width: 12 },
      { header: "保險費", key: "J", width: 12 },
    ];
    sheet.columns = colDefs;

    const headerStyle: Partial<ExcelJS.Font> = { bold: true };
    const headerRow = sheet.getRow(1);
    headerRow.font = headerStyle;
    headerRow.alignment = { horizontal: "center" };

    // Helper: format date to "YYYY年M月D日" for display
    function formatDateTW(dateStr: string | null): string {
      if (!dateStr) return "";
      const d = new Date(dateStr);
      return `${d.getFullYear()}年${d.getMonth() + 1}月${d.getDate()}日`;
    }

    // ─── Section 1: 加保 ───
    let rowNum = 2; // row 1 is header
    addPolicies.forEach((p, i) => {
      const row = sheet.getRow(rowNum);
      row.getCell("A").value = "加保";
      row.getCell("B").value = i + 1;
      row.getCell("C").value = p.insuredName;
      row.getCell("D").value = p.idNumber;
      row.getCell("E").value = p.birthday || "";
      row.getCell("F").value = p.address || "";
      row.getCell("G").value = formatDateTW(p.effectiveDate);
      row.getCell("H").value = formatDateTW(p.expiryDate);
      // 投保天數 = 到期日 - 生效日（用公式顯示）
      row.getCell("I").value = p.insuredDays;
      // 保險費 = ROUND(1200 * 投保天數 / 年天數, 0)
      row.getCell("J").value = { formula: `ROUND((1200*I${rowNum}/${daysInYear}),0)`, result: p.premium };
      rowNum++;
    });

    // 加保小計列
    const addSumRow = rowNum;
    const addSumRowObj = sheet.getRow(addSumRow);
    addSumRowObj.getCell("A").value = "";
    addSumRowObj.getCell("C").value = "加保保費";
    addSumRowObj.getCell("J").value = { formula: `SUM(J2:J${addSumRow - 1})`, result: addPolicies.reduce((s, p) => s + p.premium, 0) };
    addSumRowObj.font = headerStyle;
    rowNum++;

    // 空白行分隔
    rowNum += 2;

    // ─── Section 2: 退保 ───
    // 退保 header row
    const cancelHeaderRow = sheet.getRow(rowNum);
    colDefs.forEach((col, ci) => {
      cancelHeaderRow.getCell(ci + 1).value = col.header;
    });
    cancelHeaderRow.font = headerStyle;
    cancelHeaderRow.alignment = { horizontal: "center" };
    rowNum++;

    const cancelStartRow = rowNum;
    cancelPolicies.forEach((p, i) => {
      const row = sheet.getRow(rowNum);
      row.getCell("A").value = "退保";
      row.getCell("B").value = i + 1;
      row.getCell("C").value = p.insuredName;
      row.getCell("D").value = p.idNumber;
      row.getCell("E").value = p.birthday || "";
      row.getCell("F").value = p.address || "";
      row.getCell("G").value = formatDateTW(p.effectiveDate);
      row.getCell("H").value = formatDateTW(p.expiryDate);
      row.getCell("I").value = p.insuredDays;
      row.getCell("J").value = { formula: `ROUND((1200*I${rowNum}/${daysInYear}),0)`, result: p.premium };
      rowNum++;
    });

    // 退保小計列
    if (cancelPolicies.length > 0) {
      const cancelSumRowObj = sheet.getRow(rowNum);
      cancelSumRowObj.getCell("C").value = "退保保費";
      cancelSumRowObj.getCell("J").value = { formula: `SUM(J${cancelStartRow}:J${rowNum - 1})`, result: cancelPolicies.reduce((s, p) => s + p.premium, 0) };
      cancelSumRowObj.font = headerStyle;
      rowNum++;
    }

    // Generate buffer with filter-aware filename
    const buffer = await workbook.xlsx.writeBuffer();
    const filterTag = fromDate || toDate
      ? `_${fromDate || "起"}~${toDate || "迄"}`
      : fromSerialNum !== null || toSerialNum !== null
        ? `_序號${fromSerialNum ?? "起"}-${toSerialNum ?? "迄"}`
        : "";
    const filename = encodeURIComponent(`愛長照_投保清冊_${policyYear}${filterTag}_結算明細.xlsx`);

    return new NextResponse(buffer, {
      headers: {
        "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "Content-Disposition": `attachment; filename="${filename}"`,
      },
    });
  } catch (error) {
    return NextResponse.json({ error: "匯出結算失敗", detail: String(error) }, { status: 500 });
  }
}
