import { NextRequest, NextResponse } from "next/server";
import { db, schema } from "@/db";
import { eq } from "drizzle-orm";
import { v4 as uuidv4 } from "uuid";

type Params = { params: Promise<{ id: string }> };

// GET /api/insureds/[id]/upload-link - get existing upload token
export async function GET(request: NextRequest, { params }: Params) {
  try {
    const { id } = await params;

    const insured = await db
      .select({
        id: schema.insureds.id,
        uploadToken: schema.insureds.uploadToken,
      })
      .from(schema.insureds)
      .where(eq(schema.insureds.id, id))
      .get();

    if (!insured) {
      return NextResponse.json(
        { error: "找不到此保戶" },
        { status: 404 }
      );
    }

    if (!insured.uploadToken) {
      return NextResponse.json({
        token: null,
        url: null,
      });
    }

    return NextResponse.json({
      token: insured.uploadToken,
      url: `/upload/${insured.uploadToken}`,
    });
  } catch (error) {
    return NextResponse.json(
      { error: "查詢失敗", detail: String(error) },
      { status: 500 }
    );
  }
}

// POST /api/insureds/[id]/upload-link - generate new upload token
export async function POST(request: NextRequest, { params }: Params) {
  try {
    const { id } = await params;

    const insured = await db
      .select({ id: schema.insureds.id })
      .from(schema.insureds)
      .where(eq(schema.insureds.id, id))
      .get();

    if (!insured) {
      return NextResponse.json(
        { error: "找不到此保戶" },
        { status: 404 }
      );
    }

    const token = uuidv4();

    await db.update(schema.insureds)
      .set({ uploadToken: token })
      .where(eq(schema.insureds.id, id));

    return NextResponse.json({
      token,
      url: `/upload/${token}`,
    });
  } catch (error) {
    return NextResponse.json(
      { error: "產生上傳連結失敗", detail: String(error) },
      { status: 500 }
    );
  }
}
