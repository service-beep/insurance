import { NextRequest, NextResponse } from "next/server";
import { db, schema } from "@/db";
import { eq } from "drizzle-orm";

// POST /api/documents/approve-all - approve all documents for an insured and update status
export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const { insuredId } = body;

    if (!insuredId) {
      return NextResponse.json({ error: "請提供保戶 ID" }, { status: 400 });
    }

    const insured = await db
      .select()
      .from(schema.insureds)
      .where(eq(schema.insureds.id, insuredId))
      .get();

    if (!insured) {
      return NextResponse.json({ error: "找不到此保戶" }, { status: 404 });
    }

    const now = new Date().toISOString();

    // Approve all documents for this insured
    const docs = await db
      .select()
      .from(schema.documents)
      .where(eq(schema.documents.insuredId, insuredId));

    for (const doc of docs) {
      await db.update(schema.documents)
        .set({
          verified: 1,
          verifiedAt: now,
          verifiedBy: "admin",
        })
        .where(eq(schema.documents.id, doc.id));
    }

    // Update insured status to 待加保
    if (insured.status === "已交件待審核") {
      await db.update(schema.insureds)
        .set({ status: "待加保" })
        .where(eq(schema.insureds.id, insuredId));
    }

    return NextResponse.json({
      insuredId,
      documentsApproved: docs.length,
      newStatus: "待加保",
    });
  } catch (error) {
    return NextResponse.json({ error: "全部審核操作失敗", detail: String(error) }, { status: 500 });
  }
}
