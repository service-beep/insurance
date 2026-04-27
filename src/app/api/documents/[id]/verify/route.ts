import { NextRequest, NextResponse } from "next/server";
import { db, schema } from "@/db";
import { eq } from "drizzle-orm";

// POST /api/documents/:id/verify - verify or reject a document
export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;
    const body = await request.json();
    const { verified } = body; // true = pass, false = fail

    const doc = await db
      .select()
      .from(schema.documents)
      .where(eq(schema.documents.id, id))
      .get();

    if (!doc) {
      return NextResponse.json({ error: "找不到此證件" }, { status: 404 });
    }

    const now = new Date().toISOString();

    await db.update(schema.documents)
      .set({
        verified: verified ? 1 : -1,
        verifiedAt: now,
        verifiedBy: "admin",
      })
      .where(eq(schema.documents.id, id));

    return NextResponse.json({ id, verified: verified ? 1 : -1, verifiedAt: now });
  } catch (error) {
    return NextResponse.json({ error: "審核操作失敗", detail: String(error) }, { status: 500 });
  }
}
