import { NextRequest, NextResponse } from "next/server";
import { db, schema } from "@/db";
import { eq, desc } from "drizzle-orm";

type Params = { params: Promise<{ id: string }> };

// GET /api/insureds/[id] - single with policies
export async function GET(request: NextRequest, { params }: Params) {
  try {
    const { id } = await params;

    const insured = await db
      .select({
        id: schema.insureds.id,
        serialNo: schema.insureds.serialNo,
        name: schema.insureds.name,
        idNumber: schema.insureds.idNumber,
        birthday: schema.insureds.birthday,
        birthdayOriginal: schema.insureds.birthdayOriginal,
        address: schema.insureds.address,
        phone: schema.insureds.phone,
        email: schema.insureds.email,
        storeOrderNo: schema.insureds.storeOrderNo,
        hasInsuranceCert: schema.insureds.hasInsuranceCert,
        hasLine: schema.insureds.hasLine,
        organizationId: schema.insureds.organizationId,
        organizationName: schema.organizations.name,
        status: schema.insureds.status,
        paymentConfirmedAt: schema.insureds.paymentConfirmedAt,
        documentsUploadedAt: schema.insureds.documentsUploadedAt,
        uploadToken: schema.insureds.uploadToken,
        cloudLink: schema.insureds.cloudLink,
        notes: schema.insureds.notes,
        createdAt: schema.insureds.createdAt,
      })
      .from(schema.insureds)
      .leftJoin(schema.organizations, eq(schema.insureds.organizationId, schema.organizations.id))
      .where(eq(schema.insureds.id, id))
      .get();

    if (!insured) {
      return NextResponse.json({ error: "找不到此保戶" }, { status: 404 });
    }

    const policies = await db
      .select()
      .from(schema.policies)
      .where(eq(schema.policies.insuredId, id))
      .orderBy(desc(schema.policies.createdAt));

    const documents = await db
      .select()
      .from(schema.documents)
      .where(eq(schema.documents.insuredId, id));

    return NextResponse.json({ ...insured, policies, documents });
  } catch (error) {
    return NextResponse.json({ error: "取得保戶資料失敗", detail: String(error) }, { status: 500 });
  }
}

// PUT /api/insureds/[id] - update
export async function PUT(request: NextRequest, { params }: Params) {
  try {
    const { id } = await params;
    const body = await request.json();

    const existing = await db
      .select()
      .from(schema.insureds)
      .where(eq(schema.insureds.id, id))
      .get();

    if (!existing) {
      return NextResponse.json({ error: "找不到此保戶" }, { status: 404 });
    }

    await db.update(schema.insureds)
      .set({
        serialNo: body.serialNo ?? existing.serialNo,
        name: body.name ?? existing.name,
        idNumber: body.idNumber ?? existing.idNumber,
        birthday: body.birthday ?? existing.birthday,
        birthdayOriginal: body.birthdayOriginal ?? existing.birthdayOriginal,
        address: body.address ?? existing.address,
        phone: body.phone !== undefined ? body.phone : existing.phone,
        email: body.email !== undefined ? body.email : existing.email,
        storeOrderNo: body.storeOrderNo !== undefined ? body.storeOrderNo : existing.storeOrderNo,
        hasInsuranceCert: body.hasInsuranceCert !== undefined ? (body.hasInsuranceCert ? 1 : 0) : existing.hasInsuranceCert,
        hasLine: body.hasLine !== undefined ? (body.hasLine ? 1 : 0) : existing.hasLine,
        organizationId: body.organizationId ?? existing.organizationId,
        status: body.status ?? existing.status,
        paymentConfirmedAt: body.paymentConfirmedAt ?? existing.paymentConfirmedAt,
        documentsUploadedAt: body.documentsUploadedAt !== undefined ? body.documentsUploadedAt : existing.documentsUploadedAt,
        cloudLink: body.cloudLink !== undefined ? body.cloudLink : existing.cloudLink,
        notes: body.notes ?? existing.notes,
      })
      .where(eq(schema.insureds.id, id));

    return NextResponse.json({ success: true });
  } catch (error) {
    return NextResponse.json({ error: "更新保戶失敗", detail: String(error) }, { status: 500 });
  }
}

// DELETE /api/insureds/[id]
export async function DELETE(request: NextRequest, { params }: Params) {
  try {
    const { id } = await params;

    const existing = await db
      .select()
      .from(schema.insureds)
      .where(eq(schema.insureds.id, id))
      .get();

    if (!existing) {
      return NextResponse.json({ error: "找不到此保戶" }, { status: 404 });
    }

    await db.delete(schema.insureds)
      .where(eq(schema.insureds.id, id));

    return NextResponse.json({ success: true });
  } catch (error) {
    return NextResponse.json({ error: "刪除保戶失敗", detail: String(error) }, { status: 500 });
  }
}
