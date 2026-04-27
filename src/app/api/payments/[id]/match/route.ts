import { NextRequest, NextResponse } from "next/server";
import { db, schema } from "@/db";
import { eq } from "drizzle-orm";
import { syncPayment, syncInsured } from "@/lib/notion-sync";

/**
 * POST /api/payments/[id]/match
 * Body: { insuredId: string }
 *
 * Links a payment record to an insured person.
 * - Sets insuredId and matched=1 on the payment.
 * - If the insured's current status is "待繳費", updates to "已繳費待交件"
 *   and sets paymentConfirmedAt.
 */
export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const { id } = await params;
    const body = await request.json();
    const { insuredId } = body;

    if (!insuredId) {
      return NextResponse.json(
        { error: "請提供 insuredId" },
        { status: 400 },
      );
    }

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

    // Verify insured exists
    const insured = await db
      .select()
      .from(schema.insureds)
      .where(eq(schema.insureds.id, insuredId))
      .get();

    if (!insured) {
      return NextResponse.json(
        { error: "找不到保戶" },
        { status: 404 },
      );
    }

    // Update payment: set insuredId and matched
    await db.update(schema.payments)
      .set({ insuredId, matched: 1 })
      .where(eq(schema.payments.id, id));

    // Update insured status if currently "待繳費"
    if (insured.status === "待繳費") {
      const now = new Date().toISOString();
      await db.update(schema.insureds)
        .set({
          status: "已繳費待交件",
          paymentConfirmedAt: now,
        })
        .where(eq(schema.insureds.id, insuredId));
    }

    // Fire-and-forget Notion sync
    if (process.env.NOTION_TOKEN) {
      let orgName: string | null = null;
      if (insured.organizationId) {
        const org = await db
          .select({ name: schema.organizations.name })
          .from(schema.organizations)
          .where(eq(schema.organizations.id, insured.organizationId))
          .get();
        orgName = org?.name || null;
      }

      syncPayment({
        id,
        orderNo: payment.newebpayOrderNo || null,
        amount: payment.amount,
        paymentDate: payment.paymentDate,
        paymentMethod: payment.paymentMethod || null,
        insuredName: insured.name,
        source: payment.source,
        matched: true,
      }).catch((err) => console.error("[Notion sync]", err));

      if (insured.status === "待繳費") {
        syncInsured({
          id: insuredId,
          name: insured.name,
          idNumber: insured.idNumber,
          birthday: insured.birthday || null,
          address: insured.address || null,
          organizationName: orgName,
          status: "已繳費待交件",
          notes: insured.notes || null,
        }).catch((err) => console.error("[Notion sync]", err));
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
      { error: "配對失敗", detail: String(error) },
      { status: 500 },
    );
  }
}
