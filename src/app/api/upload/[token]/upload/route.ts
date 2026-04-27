import { NextRequest, NextResponse } from "next/server";
import { db, schema } from "@/db";
import { eq } from "drizzle-orm";
import { v4 as uuidv4 } from "uuid";
import fs from "fs";
import path from "path";
import { performOCR } from "@/lib/ocr";
import { isConfigured, syncDocument } from "@/lib/google-drive";

type Params = { params: Promise<{ token: string }> };

const VALID_TYPES = ["id_front", "id_back", "care_cert"];
const TYPE_LABELS: Record<string, string> = {
  id_front: "身分證正面",
  id_back: "身分證反面",
  care_cert: "居服員證",
};
const MAX_FILE_SIZE = 10 * 1024 * 1024; // 10MB
const ACCEPTED_MIME_TYPES = [
  "image/jpeg",
  "image/png",
  "image/webp",
  "application/pdf",
];

function getExtension(mimeType: string): string {
  const map: Record<string, string> = {
    "image/jpeg": "jpg",
    "image/png": "png",
    "image/webp": "webp",
    "application/pdf": "pdf",
  };
  return map[mimeType] || "bin";
}

// POST /api/upload/[token]/upload - upload document files
export async function POST(request: NextRequest, { params }: Params) {
  try {
    const { token } = await params;

    // Validate token
    const insured = await db
      .select({
        id: schema.insureds.id,
        name: schema.insureds.name,
        idNumber: schema.insureds.idNumber,
        status: schema.insureds.status,
      })
      .from(schema.insureds)
      .where(eq(schema.insureds.uploadToken, token))
      .get();

    if (!insured) {
      return NextResponse.json(
        { error: "連結無效或已過期" },
        { status: 404 }
      );
    }

    const formData = await request.formData();

    // Prepare upload directory
    const uploadDir = path.join(
      process.cwd(),
      "uploads",
      insured.id
    );
    fs.mkdirSync(uploadDir, { recursive: true });

    const uploaded: { type: string; filePath: string }[] = [];

    for (const type of VALID_TYPES) {
      const file = formData.get(type);
      if (!file || !(file instanceof File)) continue;

      // Validate mime type
      if (!ACCEPTED_MIME_TYPES.includes(file.type)) {
        return NextResponse.json(
          { error: `${TYPE_LABELS[type]}：不支援的檔案格式` },
          { status: 400 }
        );
      }

      // Validate file size
      if (file.size > MAX_FILE_SIZE) {
        return NextResponse.json(
          { error: `${TYPE_LABELS[type]}：檔案大小超過 10MB 限制` },
          { status: 400 }
        );
      }

      const timestamp = Date.now();
      const ext = getExtension(file.type);
      const filename = `${type}_${timestamp}.${ext}`;
      const filePath = path.join(uploadDir, filename);

      // Write file to disk
      const buffer = Buffer.from(await file.arrayBuffer());
      fs.writeFileSync(filePath, buffer);

      // Relative path for DB storage
      const relativePath = `uploads/${insured.id}/${filename}`;

      // Insert document record
      const docId = uuidv4();
      await db.insert(schema.documents)
        .values({
          id: docId,
          insuredId: insured.id,
          type: TYPE_LABELS[type],
          filePath: relativePath,
          originalFilename: file.name,
          uploadedAt: new Date().toISOString(),
        });

      uploaded.push({ type, filePath: relativePath });

      // Trigger OCR asynchronously (don't block the upload response)
      if (file.type.startsWith("image/")) {
        const ocrDocId = docId;
        const ocrFilePath = filePath;
        performOCR(ocrFilePath)
          .then(async (ocrResult) => {
            const ocrJson = JSON.stringify(ocrResult);
            await db.update(schema.documents)
              .set({ ocrResult: ocrJson })
              .where(eq(schema.documents.id, ocrDocId));
          })
          .catch((err) => {
            console.error(`OCR failed for document ${ocrDocId}:`, err);
          });
      }
    }

    if (uploaded.length === 0) {
      return NextResponse.json(
        { error: "請至少上傳一個檔案" },
        { status: 400 }
      );
    }

    // Update insured record
    const updateData: Record<string, string> = {
      documentsUploadedAt: new Date().toISOString(),
    };

    // If status is "已繳費待交件", change to "已交件待審核"
    if (insured.status === "已繳費待交件") {
      updateData.status = "已交件待審核";
    }

    await db.update(schema.insureds)
      .set(updateData)
      .where(eq(schema.insureds.id, insured.id));

    // Fire-and-forget: sync uploaded files to Google Drive (if configured)
    if (isConfigured()) {
      for (const u of uploaded) {
        syncDocument(
          insured.id,
          insured.name,
          insured.idNumber,
          TYPE_LABELS[u.type] || u.type,
          u.filePath
        ).catch((err) => {
          console.error(`Drive sync failed for ${u.filePath}:`, err);
        });
      }
    }

    return NextResponse.json({
      success: true,
      uploaded: uploaded.map((u) => u.type),
    });
  } catch (error) {
    return NextResponse.json(
      { error: "上傳失敗", detail: String(error) },
      { status: 500 }
    );
  }
}
