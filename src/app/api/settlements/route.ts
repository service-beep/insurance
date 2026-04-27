import { NextRequest, NextResponse } from "next/server";
import { db, schema } from "@/db";
import { eq, and, desc, sql } from "drizzle-orm";
import { v4 as uuidv4 } from "uuid";
import { calculatePaymentDueDate } from "@/lib/premium";
import { syncSettlement } from "@/lib/notion-sync";

// GET /api/settlements - list all
export async function GET() {
  try {
    const rows = await db
      .select()
      .from(schema.settlements)
      .orderBy(desc(schema.settlements.createdAt));

    return NextResponse.json(rows);
  } catch (error) {
    return NextResponse.json({ error: "取得結算紀錄失敗", detail: String(error) }, { status: 500 });
  }
}

// POST /api/settlements - auto-create from policy data
export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const { policyYear, type, organizationId, notes } = body;

    const py = policyYear || "2025-2026";
    const settlementType = type || "頭款";

    const [startYear] = py.split("-").map(Number);
    const yearStart = `${startYear}-01-23`;
    const yearEnd = `${startYear + 1}-01-23`;

    // Build org filter
    const orgFilter = organizationId
      ? [eq(schema.insureds.organizationId, organizationId)]
      : [];

    // Get add policies
    const addPolicies = await db
      .select({
        insuredId: schema.policies.insuredId,
        premium: schema.policies.premium,
      })
      .from(schema.policies)
      .innerJoin(schema.insureds, eq(schema.policies.insuredId, schema.insureds.id))
      .where(
        and(
          eq(schema.policies.action, "加保"),
          sql`${schema.policies.effectiveDate} >= ${yearStart}`,
          sql`${schema.policies.effectiveDate} < ${yearEnd}`,
          ...orgFilter
        )
      );

    // Get cancel policies
    const cancelPolicies = await db
      .select({
        premium: schema.policies.premium,
      })
      .from(schema.policies)
      .innerJoin(schema.insureds, eq(schema.policies.insuredId, schema.insureds.id))
      .where(
        and(
          eq(schema.policies.action, "退保"),
          sql`${schema.policies.effectiveDate} >= ${yearStart}`,
          sql`${schema.policies.effectiveDate} < ${yearEnd}`,
          ...orgFilter
        )
      );

    const totalAddPremium = addPolicies.reduce((sum, p) => sum + p.premium, 0);
    const totalRefund = cancelPolicies.reduce((sum, p) => sum + p.premium, 0);
    const uniqueInsureds = new Set(addPolicies.map(p => p.insuredId));
    const headCount = uniqueInsureds.size;

    let paidAmount = 0;
    let balance = 0;

    if (settlementType === "頭款") {
      paidAmount = headCount * 1200;
      balance = paidAmount; // Head payment = count × 1200
    } else {
      // 尾款: total add - total refund - head payment already made
      const existingHead = await db
        .select({ paidAmount: schema.settlements.paidAmount })
        .from(schema.settlements)
        .where(
          and(
            eq(schema.settlements.policyYear, py),
            eq(schema.settlements.type, "頭款")
          )
        );
      const totalHeadPaid = existingHead.reduce((sum, s) => sum + s.paidAmount, 0);
      balance = totalAddPremium - totalRefund - totalHeadPaid;
      paidAmount = 0;
    }

    const paymentDueDate = calculatePaymentDueDate(new Date().toISOString());
    const id = uuidv4();
    const now = new Date().toISOString();

    await db.insert(schema.settlements)
      .values({
        id,
        policyYear: py,
        type: settlementType,
        headCount,
        totalAddPremium,
        totalRefund,
        paidAmount,
        balance,
        paymentDueDate,
        status: "待處理",
        notes: notes || null,
        createdAt: now,
      });

    // Fire-and-forget Notion sync
    if (process.env.NOTION_TOKEN) {
      syncSettlement({
        id,
        policyYear: py,
        type: settlementType,
        headCount,
        totalAddPremium,
        totalRefund,
        paidAmount,
        status: "待處理",
      }).catch((err) => console.error("[Notion sync]", err));
    }

    return NextResponse.json({
      id,
      policyYear: py,
      type: settlementType,
      headCount,
      totalAddPremium,
      totalRefund,
      paidAmount,
      balance,
      paymentDueDate,
      createdAt: now,
    }, { status: 201 });
  } catch (error) {
    return NextResponse.json({ error: "建立結算紀錄失敗", detail: String(error) }, { status: 500 });
  }
}
