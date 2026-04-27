import { NextRequest, NextResponse } from "next/server";
import { db, schema } from "@/db";
import { eq } from "drizzle-orm";
import { v4 as uuidv4 } from "uuid";
import { calculateAddPremium } from "@/lib/premium";
import { syncPolicy, syncInsured } from "@/lib/notion-sync";

// POST /api/policies/add - batch add insurance
// Body: { items: [{ insuredId, effectiveDate, expiryDate }], createdBy? }
export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const { items, createdBy } = body;

    if (!Array.isArray(items) || items.length === 0) {
      return NextResponse.json({ error: "請提供加保項目陣列" }, { status: 400 });
    }

    const now = new Date().toISOString();
    const results: Array<{ insuredId: string; policyId: string; days: number; premium: number }> = [];
    const errors: Array<{ insuredId: string; error: string }> = [];

    for (const item of items) {
      const { insuredId, effectiveDate, expiryDate } = item;

      if (!insuredId || !effectiveDate || !expiryDate) {
        errors.push({ insuredId: insuredId || "unknown", error: "缺少必填欄位" });
        continue;
      }

      const insured = await db
        .select()
        .from(schema.insureds)
        .where(eq(schema.insureds.id, insuredId))
        .get();

      if (!insured) {
        errors.push({ insuredId, error: "找不到此保戶" });
        continue;
      }

      const { days, premium } = calculateAddPremium(effectiveDate, expiryDate);
      const policyId = uuidv4();

      await db.insert(schema.policies)
        .values({
          id: policyId,
          insuredId,
          action: "加保",
          effectiveDate,
          expiryDate,
          insuredDays: days,
          premium,
          createdAt: now,
          createdBy: createdBy || null,
        });

      // Credit deduction - only deduct if org has available credit > 0
      if (insured.organizationId) {
        const org = await db
          .select()
          .from(schema.organizations)
          .where(eq(schema.organizations.id, insured.organizationId))
          .get();

        if (org && org.availableCredit > 0) {
          const deduction = Math.min(org.availableCredit, premium);
          const newBalance = org.availableCredit - deduction;
          await db.update(schema.organizations)
            .set({ availableCredit: newBalance })
            .where(eq(schema.organizations.id, insured.organizationId));

          await db.insert(schema.creditTransactions)
            .values({
              id: uuidv4(),
              organizationId: insured.organizationId,
              policyId,
              type: "額度扣抵",
              amount: deduction,
              balanceAfter: newBalance,
              notes: `批次加保 - ${insured.name}（扣抵 ${deduction} 元，需補繳 ${premium - deduction} 元）`,
              createdAt: now,
            });
        }
      }

      // Update insured status
      await db.update(schema.insureds)
        .set({ status: "已生效" })
        .where(eq(schema.insureds.id, insuredId));

      results.push({ insuredId, policyId, days, premium });

      // Fire-and-forget Notion sync
      if (process.env.NOTION_TOKEN) {
        const org = insured.organizationId
          ? await db
              .select({ name: schema.organizations.name })
              .from(schema.organizations)
              .where(eq(schema.organizations.id, insured.organizationId))
              .get()
          : null;

        syncPolicy({
          id: policyId,
          insuredName: insured.name,
          idNumber: insured.idNumber,
          action: "加保",
          organizationName: org?.name || null,
          effectiveDate,
          expiryDate,
          premium,
        }).catch((err) => console.error("[Notion sync]", err));

        syncInsured({
          id: insuredId,
          name: insured.name,
          idNumber: insured.idNumber,
          birthday: insured.birthday,
          address: insured.address,
          organizationName: org?.name || null,
          status: "已生效",
          notes: insured.notes,
        }).catch((err) => console.error("[Notion sync]", err));
      }
    }

    return NextResponse.json({
      success: results.length,
      failed: errors.length,
      results,
      errors,
    }, { status: 201 });
  } catch (error) {
    return NextResponse.json({ error: "批次加保失敗", detail: String(error) }, { status: 500 });
  }
}
