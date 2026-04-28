import { NextRequest, NextResponse } from "next/server";
import { db, schema } from "@/db";
import { eq } from "drizzle-orm";
import { v4 as uuidv4 } from "uuid";

type Params = { params: Promise<{ id: string }> };

// Fields tracked in 異動紀錄 with human-readable labels.
// Credit changes are logged separately to creditTransactions.
const TRACKED_FIELDS = [
  { key: "name", label: "單位名稱" },
  { key: "address", label: "地址" },
  { key: "contactName", label: "聯絡人" },
  { key: "contactPhone", label: "電話" },
  { key: "contactLine", label: "LINE ID" },
  { key: "notes", label: "備註" },
] as const;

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

    const updated = {
      name: body.name ?? existing.name,
      address: body.address ?? existing.address,
      contactName: body.contactName ?? existing.contactName,
      contactPhone: body.contactPhone ?? existing.contactPhone,
      contactLine: body.contactLine ?? existing.contactLine,
      availableCredit: body.availableCredit ?? existing.availableCredit,
      notes: body.notes ?? existing.notes,
    };

    await db.update(schema.organizations)
      .set(updated)
      .where(eq(schema.organizations.id, id));

    // Log field-level changes for 異動紀錄. Manual credit edits log to creditTransactions
    // (with policyId=null) so the same audit feed merges policy-driven and manual changes.
    const now = new Date().toISOString();
    const changedBy = body.changedBy || null;

    for (const { key, label } of TRACKED_FIELDS) {
      const oldVal = existing[key] ?? null;
      const newVal = updated[key] ?? null;
      if (String(oldVal) !== String(newVal)) {
        await db.insert(schema.organizationChanges).values({
          id: uuidv4(),
          organizationId: id,
          field: label,
          oldValue: oldVal === null ? null : String(oldVal),
          newValue: newVal === null ? null : String(newVal),
          changedBy,
          createdAt: now,
        });
      }
    }

    if (existing.availableCredit !== updated.availableCredit) {
      const delta = updated.availableCredit - existing.availableCredit;
      await db.insert(schema.creditTransactions).values({
        id: uuidv4(),
        organizationId: id,
        policyId: null,
        type: delta >= 0 ? "額度增加" : "額度扣抵",
        amount: Math.abs(delta),
        balanceAfter: updated.availableCredit,
        notes: "手動調整可用額度",
        createdAt: now,
      });
    }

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
