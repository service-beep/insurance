import { NextRequest, NextResponse } from "next/server";
import { db, schema } from "@/db";
import { eq } from "drizzle-orm";
import { syncSettlement } from "@/lib/notion-sync";

// PUT /api/settlements/:id - update settlement status
export async function PUT(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;
    const body = await request.json();
    const { status, notes, paidAmount } = body;

    const settlement = await db
      .select()
      .from(schema.settlements)
      .where(eq(schema.settlements.id, id))
      .get();

    if (!settlement) {
      return NextResponse.json({ error: "找不到此結算紀錄" }, { status: 404 });
    }

    const updates: Record<string, unknown> = {};
    if (status !== undefined) updates.status = status;
    if (notes !== undefined) updates.notes = notes;
    if (paidAmount !== undefined) {
      updates.paidAmount = paidAmount;
      updates.balance = settlement.totalAddPremium - settlement.totalRefund - paidAmount;
    }

    if (Object.keys(updates).length > 0) {
      await db.update(schema.settlements)
        .set(updates)
        .where(eq(schema.settlements.id, id));
    }

    // Fire-and-forget Notion sync
    if (process.env.NOTION_TOKEN) {
      const updatedSettlement = await db
        .select()
        .from(schema.settlements)
        .where(eq(schema.settlements.id, id))
        .get();

      if (updatedSettlement) {
        syncSettlement({
          id,
          policyYear: updatedSettlement.policyYear,
          type: updatedSettlement.type,
          headCount: updatedSettlement.headCount,
          totalAddPremium: updatedSettlement.totalAddPremium,
          totalRefund: updatedSettlement.totalRefund,
          paidAmount: updatedSettlement.paidAmount,
          status: updatedSettlement.status,
        }).catch((err) => console.error("[Notion sync]", err));
      }
    }

    return NextResponse.json({ id, ...updates });
  } catch (error) {
    return NextResponse.json({ error: "更新結算紀錄失敗", detail: String(error) }, { status: 500 });
  }
}
