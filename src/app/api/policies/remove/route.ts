import { NextRequest, NextResponse } from "next/server";
import { db, schema } from "@/db";
import { eq } from "drizzle-orm";
import { v4 as uuidv4 } from "uuid";
import { calculateRefund } from "@/lib/premium";
import { syncPolicy, syncInsured } from "@/lib/notion-sync";

// POST /api/policies/remove - batch remove insurance
// Body: { items: [{ insuredId, cancelDate, expiryDate, refundType }], createdBy? }
export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const { items, createdBy } = body;

    if (!Array.isArray(items) || items.length === 0) {
      return NextResponse.json({ error: "請提供退保項目陣列" }, { status: 400 });
    }

    const now = new Date().toISOString();
    const results: Array<{ insuredId: string; policyId: string; uninsuredDays: number; refundAmount: number }> = [];
    const errors: Array<{ insuredId: string; error: string }> = [];

    for (const item of items) {
      const { insuredId, cancelDate, expiryDate, refundType } = item;

      if (!insuredId || !cancelDate || !expiryDate) {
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

      const { uninsuredDays, refundAmount } = calculateRefund(cancelDate, expiryDate);
      const policyId = uuidv4();
      const rt = refundType || "退費";

      await db.insert(schema.policies)
        .values({
          id: policyId,
          insuredId,
          action: "退保",
          effectiveDate: cancelDate,
          expiryDate,
          insuredDays: uninsuredDays,
          premium: refundAmount,
          refundType: rt,
          createdAt: now,
          createdBy: createdBy || null,
        });

      // Credit handling
      if (insured.organizationId && rt === "不退費保留額度") {
        const org = await db
          .select()
          .from(schema.organizations)
          .where(eq(schema.organizations.id, insured.organizationId))
          .get();

        if (org) {
          const newBalance = org.availableCredit + refundAmount;
          await db.update(schema.organizations)
            .set({ availableCredit: newBalance })
            .where(eq(schema.organizations.id, insured.organizationId));

          await db.insert(schema.creditTransactions)
            .values({
              id: uuidv4(),
              organizationId: insured.organizationId,
              policyId,
              type: "額度增加",
              amount: refundAmount,
              balanceAfter: newBalance,
              notes: `批次退保 - ${insured.name}`,
              createdAt: now,
            });
        }
      }

      // Update insured status
      await db.update(schema.insureds)
        .set({ status: "已退保" })
        .where(eq(schema.insureds.id, insuredId));

      results.push({ insuredId, policyId, uninsuredDays, refundAmount });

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
          action: "退保",
          organizationName: org?.name || null,
          effectiveDate: cancelDate,
          expiryDate,
          premium: 0,
          refundAmount,
        }).catch((err) => console.error("[Notion sync]", err));

        syncInsured({
          id: insuredId,
          name: insured.name,
          idNumber: insured.idNumber,
          birthday: insured.birthday,
          address: insured.address,
          organizationName: org?.name || null,
          status: "已退保",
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
    return NextResponse.json({ error: "批次退保失敗", detail: String(error) }, { status: 500 });
  }
}
