import { NextRequest, NextResponse } from "next/server";
import { db, schema } from "@/db";
import { eq, and, sql } from "drizzle-orm";
import { calculatePaymentDueDate } from "@/lib/premium";

// GET /api/settlements/calculate
// Optional filters: policyYear, organizationId, fromDate, toDate, fromSerial, toSerial
// - policyYear (e.g. "2025-2026") sets default date window when fromDate/toDate not given
// - fromDate/toDate (yyyy-mm-dd) override the date window — used by 日期範圍 filter
// - fromSerial/toSerial (integer) restrict by insureds.serial_no — used by 保戶序號 filter
export async function GET(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url);
    const policyYear = searchParams.get("policyYear") || "2025-2026";
    const organizationId = searchParams.get("organizationId");
    const fromDate = searchParams.get("fromDate");
    const toDate = searchParams.get("toDate");
    const fromSerial = searchParams.get("fromSerial");
    const toSerial = searchParams.get("toSerial");

    // Parse year range as default window
    const [startYear] = policyYear.split("-").map(Number);
    const defaultStart = `${startYear}-01-23`;
    const defaultEnd = `${startYear + 1}-01-23`;

    // Effective date window: fromDate/toDate override defaults if provided
    const yearStart = fromDate || defaultStart;
    // Treat toDate as inclusive: filter `effectiveDate < toDate+1day`
    const yearEnd = toDate
      ? new Date(new Date(toDate).getTime() + 86400000).toISOString().split("T")[0]
      : defaultEnd;

    const fromSerialNum = fromSerial ? parseInt(fromSerial, 10) : null;
    const toSerialNum = toSerial ? parseInt(toSerial, 10) : null;

    // Build query conditions for policies within this date window
    // Get all add policies
    const addPolicies = await db
      .select({
        insuredId: schema.policies.insuredId,
        insuredName: schema.insureds.name,
        idNumber: schema.insureds.idNumber,
        serialNo: schema.insureds.serialNo,
        organizationId: schema.insureds.organizationId,
        organizationName: schema.organizations.name,
        effectiveDate: schema.policies.effectiveDate,
        expiryDate: schema.policies.expiryDate,
        insuredDays: schema.policies.insuredDays,
        premium: schema.policies.premium,
      })
      .from(schema.policies)
      .innerJoin(schema.insureds, eq(schema.policies.insuredId, schema.insureds.id))
      .leftJoin(schema.organizations, eq(schema.insureds.organizationId, schema.organizations.id))
      .where(
        and(
          eq(schema.policies.action, "加保"),
          sql`${schema.policies.effectiveDate} >= ${yearStart}`,
          sql`${schema.policies.effectiveDate} < ${yearEnd}`,
          ...(organizationId ? [eq(schema.insureds.organizationId, organizationId)] : []),
          ...(fromSerialNum !== null ? [sql`${schema.insureds.serialNo} >= ${fromSerialNum}`] : []),
          ...(toSerialNum !== null ? [sql`${schema.insureds.serialNo} <= ${toSerialNum}`] : []),
        )
      );

    // Get all cancel policies
    const cancelPolicies = await db
      .select({
        insuredId: schema.policies.insuredId,
        insuredName: schema.insureds.name,
        serialNo: schema.insureds.serialNo,
        organizationId: schema.insureds.organizationId,
        organizationName: schema.organizations.name,
        effectiveDate: schema.policies.effectiveDate,
        premium: schema.policies.premium,
        refundType: schema.policies.refundType,
      })
      .from(schema.policies)
      .innerJoin(schema.insureds, eq(schema.policies.insuredId, schema.insureds.id))
      .leftJoin(schema.organizations, eq(schema.insureds.organizationId, schema.organizations.id))
      .where(
        and(
          eq(schema.policies.action, "退保"),
          sql`${schema.policies.effectiveDate} >= ${yearStart}`,
          sql`${schema.policies.effectiveDate} < ${yearEnd}`,
          ...(organizationId ? [eq(schema.insureds.organizationId, organizationId)] : []),
          ...(fromSerialNum !== null ? [sql`${schema.insureds.serialNo} >= ${fromSerialNum}`] : []),
          ...(toSerialNum !== null ? [sql`${schema.insureds.serialNo} <= ${toSerialNum}`] : []),
        )
      );

    // Group by organization
    const orgMap = new Map<string, {
      id: string;
      name: string;
      addCount: number;
      cancelCount: number;
      totalAddPremium: number;
      totalRefund: number;
      addDetails: typeof addPolicies;
      cancelDetails: typeof cancelPolicies;
    }>();

    for (const p of addPolicies) {
      const orgId = p.organizationId || "individual";
      const orgName = p.organizationName || "個人保戶";
      if (!orgMap.has(orgId)) {
        orgMap.set(orgId, {
          id: orgId,
          name: orgName,
          addCount: 0,
          cancelCount: 0,
          totalAddPremium: 0,
          totalRefund: 0,
          addDetails: [],
          cancelDetails: [],
        });
      }
      const org = orgMap.get(orgId)!;
      org.addCount++;
      org.totalAddPremium += p.premium;
      org.addDetails.push(p);
    }

    for (const p of cancelPolicies) {
      const orgId = p.organizationId || "individual";
      const orgName = p.organizationName || "個人保戶";
      if (!orgMap.has(orgId)) {
        orgMap.set(orgId, {
          id: orgId,
          name: orgName,
          addCount: 0,
          cancelCount: 0,
          totalAddPremium: 0,
          totalRefund: 0,
          addDetails: [],
          cancelDetails: [],
        });
      }
      const org = orgMap.get(orgId)!;
      org.cancelCount++;
      org.totalRefund += p.premium;
      org.cancelDetails.push(p);
    }

    // Calculate totals
    const totalAddPremium = addPolicies.reduce((sum, p) => sum + p.premium, 0);
    const totalRefund = cancelPolicies.reduce((sum, p) => sum + p.premium, 0);
    const uniqueInsureds = new Set(addPolicies.map(p => p.insuredId));
    const headPayment = uniqueInsureds.size * 1200;
    const tailPayment = totalAddPremium - totalRefund - headPayment;
    const paymentDueDate = calculatePaymentDueDate(new Date().toISOString());

    const organizations = Array.from(orgMap.values()).map(org => ({
      id: org.id,
      name: org.name,
      addCount: org.addCount,
      cancelCount: org.cancelCount,
      totalAddPremium: org.totalAddPremium,
      totalRefund: org.totalRefund,
      netPremium: org.totalAddPremium - org.totalRefund,
      headPayment: new Set(org.addDetails.map(p => p.insuredId)).size * 1200,
    }));

    return NextResponse.json({
      policyYear,
      yearStart,
      yearEnd,
      filters: {
        fromDate: fromDate || null,
        toDate: toDate || null,
        fromSerial: fromSerialNum,
        toSerial: toSerialNum,
      },
      summary: {
        totalInsureds: uniqueInsureds.size,
        totalAddPolicies: addPolicies.length,
        totalCancelPolicies: cancelPolicies.length,
        totalAddPremium,
        totalRefund,
        headPayment,
        tailPayment,
        netPremium: totalAddPremium - totalRefund,
        paymentDueDate,
      },
      organizations,
    });
  } catch (error) {
    return NextResponse.json({ error: "計算結算失敗", detail: String(error) }, { status: 500 });
  }
}
