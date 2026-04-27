import { NextResponse } from "next/server";
import { db, schema } from "@/db";
import { eq, and, sql, gte, lt, lte } from "drizzle-orm";

// GET /api/dashboard/stats - return dashboard statistics
export async function GET() {
  try {
    const today = new Date().toISOString().split("T")[0];
    const thisMonthStart = today.slice(0, 7) + "-01"; // e.g. "2026-04-01"
    // Next month start
    const d = new Date(thisMonthStart);
    d.setMonth(d.getMonth() + 1);
    const nextMonthStart = d.toISOString().split("T")[0];

    // 在保人數：有加保保單且生效日 <= 今天 且 到期日 > 今天（不重複人數）
    const activeInsureds = await db
      .select({ count: sql<number>`count(DISTINCT ${schema.policies.insuredId})` })
      .from(schema.policies)
      .where(
        and(
          eq(schema.policies.action, "加保"),
          lte(schema.policies.effectiveDate, today),
          sql`${schema.policies.expiryDate} > ${today}`
        )
      )
      .get();

    // 有效保單：生效日 <= 今天 且 到期日 > 今天 的加保保單數
    const activePolicies = await db
      .select({ count: sql<number>`count(*)` })
      .from(schema.policies)
      .where(
        and(
          eq(schema.policies.action, "加保"),
          lte(schema.policies.effectiveDate, today),
          sql`${schema.policies.expiryDate} > ${today}`
        )
      )
      .get();

    // 本月加保：本月生效的加保保單數
    const monthlyAdd = await db
      .select({ count: sql<number>`count(*)` })
      .from(schema.policies)
      .where(
        and(
          eq(schema.policies.action, "加保"),
          gte(schema.policies.effectiveDate, thisMonthStart),
          lt(schema.policies.effectiveDate, nextMonthStart)
        )
      )
      .get();

    // 本月退保：本月生效的退保保單數
    const monthlyCancel = await db
      .select({ count: sql<number>`count(*)` })
      .from(schema.policies)
      .where(
        and(
          eq(schema.policies.action, "退保"),
          gte(schema.policies.effectiveDate, thisMonthStart),
          lt(schema.policies.effectiveDate, nextMonthStart)
        )
      )
      .get();

    // 近期加退保紀錄（最近 10 筆）
    const recentPolicies = await db
      .select({
        action: schema.policies.action,
        insuredName: schema.insureds.name,
        effectiveDate: schema.policies.effectiveDate,
        premium: schema.policies.premium,
        createdAt: schema.policies.createdAt,
      })
      .from(schema.policies)
      .innerJoin(schema.insureds, eq(schema.policies.insuredId, schema.insureds.id))
      .orderBy(sql`${schema.policies.effectiveDate} DESC`)
      .limit(10);

    // 待處理事項
    const pendingPayments = await db
      .select({ count: sql<number>`count(*)` })
      .from(schema.insureds)
      .where(eq(schema.insureds.status, "待繳費"))
      .get();

    const pendingDocs = await db
      .select({ count: sql<number>`count(*)` })
      .from(schema.insureds)
      .where(eq(schema.insureds.status, "已繳費待交件"))
      .get();

    const pendingReview = await db
      .select({ count: sql<number>`count(*)` })
      .from(schema.insureds)
      .where(eq(schema.insureds.status, "已交件待審核"))
      .get();

    const pendingSettlements = await db
      .select({ count: sql<number>`count(*)` })
      .from(schema.settlements)
      .where(eq(schema.settlements.status, "待處理"))
      .get();

    return NextResponse.json({
      activeInsureds: activeInsureds?.count || 0,
      activePolicies: activePolicies?.count || 0,
      monthlyAdd: monthlyAdd?.count || 0,
      monthlyCancel: monthlyCancel?.count || 0,
      recentPolicies,
      pending: {
        payments: pendingPayments?.count || 0,
        docs: pendingDocs?.count || 0,
        review: pendingReview?.count || 0,
        settlements: pendingSettlements?.count || 0,
      },
    });
  } catch (error) {
    return NextResponse.json({ error: "取得統計資料失敗", detail: String(error) }, { status: 500 });
  }
}
