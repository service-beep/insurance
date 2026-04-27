import { NextRequest, NextResponse } from "next/server";
import { db, schema } from "@/db";
import { eq } from "drizzle-orm";

type Params = { params: Promise<{ token: string }> };

function maskName(name: string): string {
  if (!name || name.length <= 1) return name;
  return name[0] + "○".repeat(name.length - 1);
}

const LABEL_TO_KEY: Record<string, string> = {
  "身分證正面": "id_front",
  "身分證反面": "id_back",
  "居服員證": "care_cert",
};

// GET /api/upload/[token] - look up insured by upload token
export async function GET(request: NextRequest, { params }: Params) {
  try {
    const { token } = await params;

    const insured = await db
      .select({
        id: schema.insureds.id,
        name: schema.insureds.name,
        status: schema.insureds.status,
      })
      .from(schema.insureds)
      .where(eq(schema.insureds.uploadToken, token))
      .get();

    if (!insured) {
      return NextResponse.json(
        { error: "連結無效或已過期" },
        { status: 404 }
      );
    }

    // Get already uploaded document types
    const docs = await db
      .select({ type: schema.documents.type })
      .from(schema.documents)
      .where(eq(schema.documents.insuredId, insured.id));

    const documentTypes = docs
      .map((d) => LABEL_TO_KEY[d.type] || d.type)
      .filter(Boolean);

    return NextResponse.json({
      id: insured.id,
      name: maskName(insured.name),
      status: insured.status,
      documents: documentTypes,
    });
  } catch (error) {
    return NextResponse.json(
      { error: "查詢失敗", detail: String(error) },
      { status: 500 }
    );
  }
}
