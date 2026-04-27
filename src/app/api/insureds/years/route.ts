import { NextResponse } from "next/server";
import { db, schema } from "@/db";
import { sql } from "drizzle-orm";

// GET /api/insureds/years - get distinct policy years
export async function GET() {
  try {
    const rows = await db
      .select({
        year: sql<string>`DISTINCT substr(${schema.policies.effectiveDate}, 1, 4)`,
      })
      .from(schema.policies)
      .orderBy(sql`1 DESC`);

    const years = rows.map((r) => r.year).filter(Boolean);
    return NextResponse.json(years);
  } catch (error) {
    return NextResponse.json({ error: "取得年度失敗", detail: String(error) }, { status: 500 });
  }
}
