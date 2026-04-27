import { NextRequest, NextResponse } from "next/server";
import { isConfigured, syncAllDocuments, syncDocument, getBackupStatus } from "@/lib/google-drive";
import { db, schema } from "@/db";
import { eq } from "drizzle-orm";

// GET /api/drive/sync - returns sync status
export async function GET() {
  try {
    const status = getBackupStatus();

    // Get total documents count from DB
    const totalDocsResult = await db
      .select({ id: schema.documents.id })
      .from(schema.documents);
    const totalDocs = totalDocsResult.length;

    return NextResponse.json({
      ...status,
      totalDocuments: totalDocs,
    });
  } catch (error) {
    return NextResponse.json(
      { error: "無法取得同步狀態", detail: String(error) },
      { status: 500 }
    );
  }
}

// POST /api/drive/sync - trigger sync
export async function POST(request: NextRequest) {
  try {
    if (!isConfigured()) {
      return NextResponse.json(
        { error: "Google Drive 尚未設定，請先上傳 Service Account 金鑰" },
        { status: 400 }
      );
    }

    const body = await request.json().catch(() => ({}));
    const { insuredId } = body as { insuredId?: string };

    if (insuredId) {
      // Sync specific insured's documents
      const insured = await db
        .select({
          id: schema.insureds.id,
          name: schema.insureds.name,
          idNumber: schema.insureds.idNumber,
        })
        .from(schema.insureds)
        .where(eq(schema.insureds.id, insuredId))
        .get();

      if (!insured) {
        return NextResponse.json(
          { error: "找不到該保戶" },
          { status: 404 }
        );
      }

      const docs = await db
        .select({
          id: schema.documents.id,
          type: schema.documents.type,
          filePath: schema.documents.filePath,
        })
        .from(schema.documents)
        .where(eq(schema.documents.insuredId, insuredId));

      let synced = 0;
      let failed = 0;
      const errors: string[] = [];

      for (const doc of docs) {
        try {
          await syncDocument(
            insured.id,
            insured.name,
            insured.idNumber,
            doc.type,
            doc.filePath
          );
          synced++;
        } catch (err) {
          failed++;
          errors.push(`${doc.type}: ${String(err)}`);
        }
      }

      return NextResponse.json({ synced, failed, errors });
    }

    // Full sync
    const result = await syncAllDocuments();
    return NextResponse.json(result);
  } catch (error) {
    return NextResponse.json(
      { error: "同步失敗", detail: String(error) },
      { status: 500 }
    );
  }
}
