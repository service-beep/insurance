import { NextRequest, NextResponse } from "next/server";
import {
  fullSync,
  clearDatabase,
  getNotionSyncStatus,
  type SyncResult,
} from "@/lib/notion-sync";

// GET /api/sync/notion - return sync status
export async function GET() {
  try {
    const status = await getNotionSyncStatus();
    return NextResponse.json(status);
  } catch (error) {
    return NextResponse.json(
      { error: "取得 Notion 同步狀態失敗", detail: String(error) },
      { status: 500 },
    );
  }
}

// DELETE /api/sync/notion - clear Notion databases then re-sync
// Body (optional): { table: 'insureds' | 'policies' | 'payments' | 'settlements' }
export async function DELETE(request: NextRequest) {
  try {
    let tableFilter: "insureds" | "policies" | "payments" | "settlements" | undefined;
    try {
      const body = await request.json();
      if (body.table && ["insureds", "policies", "payments", "settlements"].includes(body.table)) {
        tableFilter = body.table;
      }
    } catch { /* no body */ }

    // Step 1: Clear
    const cleared = await clearDatabase(tableFilter);

    // Step 2: Re-sync (skip duplicate check since we just cleared)
    const synced = await fullSync(tableFilter, true);

    return NextResponse.json({
      cleared: cleared.reduce((s, r) => s + r.deleted, 0),
      clearedDetail: cleared,
      synced: synced.reduce((s, r) => s + r.created + r.updated, 0),
      syncDetail: synced,
    });
  } catch (error) {
    return NextResponse.json(
      { error: "清空重新同步失敗", detail: String(error) },
      { status: 500 },
    );
  }
}

// POST /api/sync/notion - trigger full sync or table-specific sync
// Body (optional): { table: 'insureds' | 'policies' | 'payments' | 'settlements' }
export async function POST(request: NextRequest) {
  try {
    let tableFilter: "insureds" | "policies" | "payments" | "settlements" | undefined;

    try {
      const body = await request.json();
      if (
        body.table &&
        ["insureds", "policies", "payments", "settlements"].includes(body.table)
      ) {
        tableFilter = body.table;
      }
    } catch {
      // No body or invalid JSON — do full sync
    }

    const results: SyncResult[] = await fullSync(tableFilter);

    const summary = {
      synced: results.reduce((s, r) => s + r.created + r.updated, 0),
      created: results.reduce((s, r) => s + r.created, 0),
      updated: results.reduce((s, r) => s + r.updated, 0),
      errors: results.reduce((s, r) => s + r.errors, 0),
      tables: results,
    };

    return NextResponse.json(summary);
  } catch (error) {
    return NextResponse.json(
      { error: "Notion 同步失敗", detail: String(error) },
      { status: 500 },
    );
  }
}
