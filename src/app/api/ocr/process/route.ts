import { NextRequest, NextResponse } from "next/server";
import { db, schema } from "@/db";
import { eq } from "drizzle-orm";
import { performOCR } from "@/lib/ocr";
import path from "path";
import fs from "fs";

// POST /api/ocr/process - process OCR for a single document or all documents for an insured
export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const { documentId, insuredId } = body as {
      documentId?: string;
      insuredId?: string;
    };

    if (!documentId && !insuredId) {
      return NextResponse.json(
        { error: "請提供 documentId 或 insuredId" },
        { status: 400 }
      );
    }

    // Get documents to process
    let docs;
    if (documentId) {
      const doc = await db
        .select()
        .from(schema.documents)
        .where(eq(schema.documents.id, documentId))
        .get();
      if (!doc) {
        return NextResponse.json(
          { error: "找不到指定的證件" },
          { status: 404 }
        );
      }
      docs = [doc];
    } else {
      docs = await db
        .select()
        .from(schema.documents)
        .where(eq(schema.documents.insuredId, insuredId!));
    }

    const results: { docId: string; type: string; ocrResult: string }[] = [];

    for (const doc of docs) {
      const absolutePath = path.join(process.cwd(), doc.filePath);

      // Check if file exists
      if (!fs.existsSync(absolutePath)) {
        console.warn(`File not found: ${absolutePath}`);
        continue;
      }

      // Skip PDF files (Tesseract can only handle images)
      if (doc.filePath.endsWith(".pdf")) {
        continue;
      }

      const ocrResult = await performOCR(absolutePath);
      const ocrJson = JSON.stringify(ocrResult);

      // Update document record
      await db.update(schema.documents)
        .set({ ocrResult: ocrJson })
        .where(eq(schema.documents.id, doc.id));

      results.push({
        docId: doc.id,
        type: doc.type,
        ocrResult: ocrJson,
      });
    }

    return NextResponse.json({
      success: true,
      processed: results.length,
      results,
    });
  } catch (error) {
    return NextResponse.json(
      { error: "OCR 處理失敗", detail: String(error) },
      { status: 500 }
    );
  }
}
