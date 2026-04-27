import { NextRequest, NextResponse } from "next/server";
import { db, schema } from "@/db";
import { eq, desc } from "drizzle-orm";
import { v4 as uuidv4 } from "uuid";
import { syncPayment } from "@/lib/notion-sync";

// GET /api/payments - list all
export async function GET() {
  try {
    const rows = await db
      .select({
        id: schema.payments.id,
        insuredId: schema.payments.insuredId,
        insuredName: schema.insureds.name,
        payerName: schema.payments.payerName,
        amount: schema.payments.amount,
        paymentDate: schema.payments.paymentDate,
        newebpayOrderNo: schema.payments.newebpayOrderNo,
        paymentMethod: schema.payments.paymentMethod,
        matched: schema.payments.matched,
        source: schema.payments.source,
        createdAt: schema.payments.createdAt,
      })
      .from(schema.payments)
      .leftJoin(schema.insureds, eq(schema.payments.insuredId, schema.insureds.id))
      .orderBy(desc(schema.payments.createdAt));

    return NextResponse.json(rows);
  } catch (error) {
    return NextResponse.json({ error: "取得繳費紀錄失敗", detail: String(error) }, { status: 500 });
  }
}

// POST /api/payments - create
export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const { insuredId, payerName, amount, paymentDate, newebpayOrderNo, paymentMethod, source } = body;

    if (!amount || !paymentDate) {
      return NextResponse.json({ error: "金額與繳費日期為必填" }, { status: 400 });
    }

    const id = uuidv4();
    const now = new Date().toISOString();

    await db.insert(schema.payments)
      .values({
        id,
        insuredId: insuredId || null,
        payerName: payerName || null,
        amount,
        paymentDate,
        newebpayOrderNo: newebpayOrderNo || null,
        paymentMethod: paymentMethod || null,
        matched: insuredId ? 1 : 0,
        source: source || "手動輸入",
        createdAt: now,
      });

    // Fire-and-forget Notion sync
    if (process.env.NOTION_TOKEN) {
      let insuredName: string | null = null;
      if (insuredId) {
        const insured = await db
          .select({ name: schema.insureds.name })
          .from(schema.insureds)
          .where(eq(schema.insureds.id, insuredId))
          .get();
        insuredName = insured?.name || null;
      }

      syncPayment({
        id,
        orderNo: newebpayOrderNo || null,
        amount,
        paymentDate,
        paymentMethod: paymentMethod || null,
        insuredName,
        source: source || "手動輸入",
        matched: !!insuredId,
      }).catch((err) => console.error("[Notion sync]", err));
    }

    return NextResponse.json({ id, amount, paymentDate, createdAt: now }, { status: 201 });
  } catch (error) {
    return NextResponse.json({ error: "建立繳費紀錄失敗", detail: String(error) }, { status: 500 });
  }
}
