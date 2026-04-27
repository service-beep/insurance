import { NextRequest, NextResponse } from "next/server";
import { db, schema } from "@/db";
import { eq, sql } from "drizzle-orm";
import { v4 as uuidv4 } from "uuid";

// GET /api/organizations - list all with insured count
export async function GET() {
  try {
    const rows = await db
      .select({
        id: schema.organizations.id,
        name: schema.organizations.name,
        address: schema.organizations.address,
        contactName: schema.organizations.contactName,
        contactPhone: schema.organizations.contactPhone,
        contactLine: schema.organizations.contactLine,
        availableCredit: schema.organizations.availableCredit,
        notes: schema.organizations.notes,
        createdAt: schema.organizations.createdAt,
        insuredCount: sql<number>`count(${schema.insureds.id})`.as("insured_count"),
      })
      .from(schema.organizations)
      .leftJoin(schema.insureds, eq(schema.organizations.id, schema.insureds.organizationId))
      .groupBy(schema.organizations.id);

    return NextResponse.json(rows);
  } catch (error) {
    return NextResponse.json({ error: "取得單位列表失敗", detail: String(error) }, { status: 500 });
  }
}

// POST /api/organizations - create
export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const { name, address, contactName, contactPhone, contactLine, availableCredit, notes } = body;

    if (!name) {
      return NextResponse.json({ error: "單位名稱為必填" }, { status: 400 });
    }

    const id = uuidv4();
    const now = new Date().toISOString();

    await db.insert(schema.organizations)
      .values({
        id,
        name,
        address: address || null,
        contactName: contactName || null,
        contactPhone: contactPhone || null,
        contactLine: contactLine || null,
        availableCredit: availableCredit || 0,
        notes: notes || null,
        createdAt: now,
      });

    return NextResponse.json({ id, name, createdAt: now }, { status: 201 });
  } catch (error) {
    return NextResponse.json({ error: "建立單位失敗", detail: String(error) }, { status: 500 });
  }
}
