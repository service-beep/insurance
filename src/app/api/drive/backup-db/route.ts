import { NextResponse } from "next/server";
import { isConfigured, backupDatabase } from "@/lib/google-drive";

// POST /api/drive/backup-db - upload database to Drive
export async function POST() {
  try {
    if (!isConfigured()) {
      return NextResponse.json(
        { error: "Google Drive 尚未設定，請先上傳 Service Account 金鑰" },
        { status: 400 }
      );
    }

    const driveId = await backupDatabase();

    return NextResponse.json({
      success: true,
      driveFileId: driveId,
      backedUpAt: new Date().toISOString(),
    });
  } catch (error) {
    return NextResponse.json(
      { error: "資料庫備份失敗", detail: String(error) },
      { status: 500 }
    );
  }
}
