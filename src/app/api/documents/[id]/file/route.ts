import { NextRequest, NextResponse } from "next/server";
import { db, schema } from "@/db";
import { eq } from "drizzle-orm";
import fs from "fs";
import path from "path";

// GET /api/documents/:id/file - serve the document file
export async function GET(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;

    const doc = await db
      .select()
      .from(schema.documents)
      .where(eq(schema.documents.id, id))
      .get();

    if (!doc) {
      return NextResponse.json({ error: "找不到此證件" }, { status: 404 });
    }

    const filePath = path.join(process.cwd(), doc.filePath);

    if (!fs.existsSync(filePath)) {
      return NextResponse.json({ error: "檔案不存在" }, { status: 404 });
    }

    const fileBuffer = fs.readFileSync(filePath);
    const ext = path.extname(filePath).toLowerCase();

    let contentType = "application/octet-stream";
    if (ext === ".jpg" || ext === ".jpeg") contentType = "image/jpeg";
    else if (ext === ".png") contentType = "image/png";
    else if (ext === ".webp") contentType = "image/webp";
    else if (ext === ".pdf") contentType = "application/pdf";

    return new NextResponse(fileBuffer, {
      headers: {
        "Content-Type": contentType,
        "Cache-Control": "private, max-age=3600",
      },
    });
  } catch (error) {
    return NextResponse.json({ error: "取得檔案失敗", detail: String(error) }, { status: 500 });
  }
}
