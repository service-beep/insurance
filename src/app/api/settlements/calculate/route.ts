import { NextRequest, NextResponse } from "next/server";
import { db, schema } from "@/db";
import { eq, and, sql } from "drizzle-orm";
import { calculatePaymentDueDate } from "@/lib/premium";

// GET /api/settlements/calculate?policyYear=2025-2026&organizationId=xxx
// Auto-calculate settlement from real policy data
export async function GET(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url);
    const policyYear = searchParams.get("policyYear") || "2025-2026";
    const organizationId = searchParams.get("organizationId");

    // Parse year range
    const [startYear] = policyYear.split("-").map(Number);
    const yearStart = `${startYear}-01-23`;
    const yearEnd = `${startYear + 1}-01-23`;

    // Build query conditions for policies within this year
    // Get all add policies
    const addPolicies = await db
      .select({
        insuredId: schema.policies.insuredId,
        insuredName: schema.insureds.name,
        idNumber: schema.insureds.idNumber,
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
          ...(organizationId ? [eq(schema.insureds.organizationId, organizationId)] : [])
        )
      );

    // Get all cancel policies
    const cancelPolicies = await db
      .select({
        insuredId: schema.policies.insuredId,
        insuredName: schema.insureds.name,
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
          ...(organizationId ? [eq(schema.insureds.organizationId, organizationId)] : [])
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
