import { NextRequest, NextResponse } from "next/server";
import { db, schema } from "@/db";
import { eq, and } from "drizzle-orm";
import { v4 as uuidv4 } from "uuid";
import fs from "fs";
import path from "path";
import { isConfigured, syncDocument } from "@/lib/google-drive";

const DOC_TYPE_MAP: Record<string, string> = {
  id_front: "身分證正面",
  id_back: "身分證反面",
  care_cert: "居服員證",
};

// POST /api/quick-upload/file - file a document to an insured's record
export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const { insuredId, docType, tempFilePath, ocrResult } = body as {
      insuredId: string;
      docType: string; // "id_front" | "id_back" | "care_cert"
      tempFilePath: string;
      ocrResult?: {
        fullText: string;
        idNumber: string | null;
        name: string | null;
      };
    };

    if (!insuredId || !docType || !tempFilePath) {
      return NextResponse.json(
        { error: "缺少必要欄位: insuredId, docType, tempFilePath" },
        { status: 400 }
      );
    }

    const docTypeLabel = DOC_TYPE_MAP[docType];
    if (!docTypeLabel) {
      return NextResponse.json(
        { error: "無效的證件類型" },
        { status: 400 }
      );
    }

    // Verify insured exists
    const insured = await db
      .select({
        id: schema.insureds.id,
        name: schema.insureds.name,
        idNumber: schema.insureds.idNumber,
        status: schema.insureds.status,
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

    // Check temp file exists
    const absTempPath = path.join(process.cwd(), tempFilePath);
    if (!fs.existsSync(absTempPath)) {
      return NextResponse.json(
        { error: "暫存檔案不存在" },
        { status: 404 }
      );
    }

    // Move file to insured's upload directory
    const uploadDir = path.join(process.cwd(), "uploads", insuredId);
    fs.mkdirSync(uploadDir, { recursive: true });

    const ext = path.extname(absTempPath);
    const timestamp = Date.now();
    const filename = `${docType}_${timestamp}${ext}`;
    const destPath = path.join(uploadDir, filename);
    const relativePath = `uploads/${insuredId}/${filename}`;

    fs.copyFileSync(absTempPath, destPath);
    // Clean up temp file
    fs.unlinkSync(absTempPath);

    // Check if a document of same type already exists for this insured
    const existingDoc = await db
      .select({ id: schema.documents.id })
      .from(schema.documents)
      .where(
        and(
          eq(schema.documents.insuredId, insuredId),
          eq(schema.documents.type, docTypeLabel)
        )
      )
      .get();

    let docId: string;

    if (existingDoc) {
      // Update existing document
      docId = existingDoc.id;
      await db.update(schema.documents)
        .set({
          filePath: relativePath,
          ocrResult: ocrResult ? JSON.stringify(ocrResult) : null,
          uploadedAt: new Date().toISOString(),
          verified: 0,
          verifiedAt: null,
          verifiedBy: null,
        })
        .where(eq(schema.documents.id, existingDoc.id));
    } else {
      // Create new document record
      docId = uuidv4();
      await db.insert(schema.documents)
        .values({
          id: docId,
          insuredId,
          type: docTypeLabel,
          filePath: relativePath,
          originalFilename: filename,
          ocrResult: ocrResult ? JSON.stringify(ocrResult) : null,
          uploadedAt: new Date().toISOString(),
        });
    }

    // Update insured status
    const updateData: Record<string, string> = {
      documentsUploadedAt: new Date().toISOString(),
    };

    // Check if all 3 doc types are now uploaded
    const allDocs = await db
      .select({ type: schema.documents.type })
      .from(schema.documents)
      .where(eq(schema.documents.insuredId, insuredId));

    const docTypes = new Set(allDocs.map((d) => d.type));
    const hasAll =
      docTypes.has("身分證正面") &&
      docTypes.has("身分證反面") &&
      docTypes.has("居服員證");

    if (
      hasAll &&
      (insured.status === "已繳費待交件" || insured.status === "待繳費")
    ) {
      updateData.status = "已交件待審核";
    }

    await db.update(schema.insureds)
      .set(updateData)
      .where(eq(schema.insureds.id, insuredId));

    // Fire-and-forget: sync to Google Drive
    if (isConfigured()) {
      syncDocument(
        insuredId,
        insured.name,
        insured.idNumber,
        docTypeLabel,
        relativePath
      ).catch((err) => {
        console.error(`Drive sync failed for ${relativePath}:`, err);
      });
    }

    return NextResponse.json({
      success: true,
      documentId: docId,
      insuredId,
      docType,
      filePath: relativePath,
    });
  } catch (error) {
    return NextResponse.json(
      { error: "歸檔失敗", detail: String(error) },
      { status: 500 }
    );
  }
}
