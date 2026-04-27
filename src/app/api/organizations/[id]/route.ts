import { NextRequest, NextResponse } from "next/server";
import { db, schema } from "@/db";
import { eq } from "drizzle-orm";

type Params = { params: Promise<{ id: string }> };

// GET /api/organizations/[id] - single with insureds list
export async function GET(request: NextRequest, { params }: Params) {
  try {
    const { id } = await params;

    const org = await db
      .select()
      .from(schema.organizations)
      .where(eq(schema.organizations.id, id))
      .get();

    if (!org) {
      return NextResponse.json({ error: "找不到此單位" }, { status: 404 });
    }

    const insureds = await db
      .select()
      .from(schema.insureds)
      .where(eq(schema.insureds.organizationId, id));

    return NextResponse.json({ ...org, insureds });
  } catch (error) {
    return NextResponse.json({ error: "取得單位資料失敗", detail: String(error) }, { status: 500 });
  }
}

// PUT /api/organizations/[id] - update
export async function PUT(request: NextRequest, { params }: Params) {
  try {
    const { id } = await params;
    const body = await request.json();

    const existing = await db
      .select()
      .from(schema.organizations)
      .where(eq(schema.organizations.id, id))
      .get();

    if (!existing) {
      return NextResponse.json({ error: "找不到此單位" }, { status: 404 });
    }

    await db.update(schema.organizations)
      .set({
        name: body.name ?? existing.name,
        address: body.address ?? existing.address,
        contactName: body.contactName ?? existing.contactName,
        contactPhone: body.contactPhone ?? existing.contactPhone,
        contactLine: body.contactLine ?? existing.contactLine,
        availableCredit: body.availableCredit ?? existing.availableCredit,
        notes: body.notes ?? existing.notes,
      })
      .where(eq(schema.organizations.id, id));

    return NextResponse.json({ success: true });
  } catch (error) {
    return NextResponse.json({ error: "更新單位失敗", detail: String(error) }, { status: 500 });
  }
}

// DELETE /api/organizations/[id]
export async function DELETE(request: NextRequest, { params }: Params) {
  try {
    const { id } = await params;

    const existing = await db
      .select()
      .from(schema.organizations)
      .where(eq(schema.organizations.id, id))
      .get();

    if (!existing) {
      return NextResponse.json({ error: "找不到此單位" }, { status: 404 });
    }

    await db.delete(schema.organizations)
      .where(eq(schema.organizations.id, id));

    return NextResponse.json({ success: true });
  } catch (error) {
    return NextResponse.json({ error: "刪除單位失敗", detail: String(error) }, { status: 500 });
  }
}
