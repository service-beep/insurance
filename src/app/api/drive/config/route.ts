import { NextRequest, NextResponse } from "next/server";
import fs from "fs";
import path from "path";
import { getBackupStatus } from "@/lib/google-drive";

const CONFIG_DIR = path.join(process.cwd(), "config");
const CONFIG_PATH = path.join(CONFIG_DIR, "google-service-account.json");

// GET /api/drive/config - returns current config status
export async function GET() {
  try {
    const status = getBackupStatus();
    return NextResponse.json(status);
  } catch (error) {
    return NextResponse.json(
      { error: "無法取得設定狀態", detail: String(error) },
      { status: 500 }
    );
  }
}

// POST /api/drive/config - save service account key
export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const { serviceAccountKey } = body;

    if (!serviceAccountKey || typeof serviceAccountKey !== "object") {
      return NextResponse.json(
        { error: "請提供有效的 Service Account 金鑰 JSON" },
        { status: 400 }
      );
    }

    // Basic validation
    if (!serviceAccountKey.client_email || !serviceAccountKey.private_key) {
      return NextResponse.json(
        { error: "金鑰缺少必要欄位 (client_email, private_key)" },
        { status: 400 }
      );
    }

    // Ensure config directory exists
    fs.mkdirSync(CONFIG_DIR, { recursive: true });

    // Write config file
    fs.writeFileSync(CONFIG_PATH, JSON.stringify(serviceAccountKey, null, 2), "utf-8");

    return NextResponse.json({
      success: true,
      clientEmail: serviceAccountKey.client_email,
    });
  } catch (error) {
    return NextResponse.json(
      { error: "儲存設定失敗", detail: String(error) },
      { status: 500 }
    );
  }
}
