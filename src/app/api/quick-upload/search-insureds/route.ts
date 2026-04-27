import { NextRequest, NextResponse } from "next/server";
import { db, schema } from "@/db";
import { eq, like, or } from "drizzle-orm";

// GET /api/quick-upload/search-insureds?q=keyword - search insureds by name or ID number
export async function GET(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url);
    const q = searchParams.get("q");

    if (!q || q.length < 1) {
      return NextResponse.json([]);
    }

    const rows = await db
      .select({
        id: schema.insureds.id,
        name: schema.insureds.name,
        idNumber: schema.insureds.idNumber,
        organizationName: schema.organizations.name,
      })
      .from(schema.insureds)
      .leftJoin(
        schema.organizations,
        eq(schema.insureds.organizationId, schema.organizations.id)
      )
      .where(
        or(
          like(schema.insureds.name, `%${q}%`),
          like(schema.insureds.idNumber, `%${q}%`)
        )
      )
      .limit(20);

    return NextResponse.json(rows);
  } catch (error) {
    return NextResponse.json(
      { error: "搜尋失敗", detail: String(error) },
      { status: 500 }
    );
  }
}
