import { NextRequest, NextResponse } from "next/server";
import { db, schema } from "@/db";
import { eq } from "drizzle-orm";

/**
 * POST /api/payments/[id]/unmatch
 *
 * Unlinks a payment record from its insured person.
 * - Sets insuredId=null and matched=0 on the payment.
 * - If the insured's current status is "已繳費待交件", reverts to "待繳費"
 *   and clears paymentConfirmedAt.
 */
export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const { id } = await params;

    // Verify payment exists
    const payment = await db
      .select()
      .from(schema.payments)
      .where(eq(schema.payments.id, id))
      .get();

    if (!payment) {
      return NextResponse.json(
        { error: "找不到繳費紀錄" },
        { status: 404 },
      );
    }

    const previousInsuredId = payment.insuredId;

    // Update payment: clear insuredId and matched
    await db.update(schema.payments)
      .set({ insuredId: null, matched: 0 })
      .where(eq(schema.payments.id, id));

    // Revert insured status if it was "已繳費待交件"
    if (previousInsuredId) {
      const insured = await db
        .select()
        .from(schema.insureds)
        .where(eq(schema.insureds.id, previousInsuredId))
        .get();

      if (insured && insured.status === "已繳費待交件") {
        await db.update(schema.insureds)
          .set({
            status: "待繳費",
            paymentConfirmedAt: null,
          })
          .where(eq(schema.insureds.id, previousInsuredId));
      }
    }

    // Return updated payment
    const updated = await db
      .select()
      .from(schema.payments)
      .where(eq(schema.payments.id, id))
      .get();

    return NextResponse.json(updated);
  } catch (error) {
    return NextResponse.json(
      { error: "取消配對失敗", detail: String(error) },
      { status: 500 },
    );
  }
}
