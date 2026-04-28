import { NextRequest, NextResponse } from "next/server";
import { db, schema } from "@/db";
import { eq, desc } from "drizzle-orm";

type Params = { params: Promise<{ id: string }> };

// GET /api/organizations/[id]/audit
// Unified 異動紀錄 feed: organization field edits + credit transactions
// (policy-driven and manual), merged and sorted by date desc.
export async function GET(_request: NextRequest, { params }: Params) {
  try {
    const { id } = await params;

    const fieldChanges = await db
      .select()
      .from(schema.organizationChanges)
      .where(eq(schema.organizationChanges.organizationId, id))
      .orderBy(desc(schema.organizationChanges.createdAt));

    const creditChanges = await db
      .select()
      .from(schema.creditTransactions)
      .where(eq(schema.creditTransactions.organizationId, id))
      .orderBy(desc(schema.creditTransactions.createdAt));

    type Entry = {
      id: string;
      kind: "field" | "credit";
      title: string;
      oldValue?: string | null;
      newValue?: string | null;
      amount?: number;
      balanceAfter?: number;
      notes?: string | null;
      createdAt: string;
    };

    const merged: Entry[] = [
      ...fieldChanges.map((c) => ({
        id: c.id,
        kind: "field" as const,
        title: c.field,
        oldValue: c.oldValue,
        newValue: c.newValue,
        notes: null,
        createdAt: c.createdAt,
      })),
      ...creditChanges.map((c) => ({
        id: c.id,
        kind: "credit" as const,
        title: c.type,
        amount: c.amount,
        balanceAfter: c.balanceAfter,
        notes: c.notes,
        createdAt: c.createdAt,
      })),
    ].sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1));

    return NextResponse.json(merged);
  } catch (error) {
    return NextResponse.json({ error: "取得異動紀錄失敗", detail: String(error) }, { status: 500 });
  }
}
