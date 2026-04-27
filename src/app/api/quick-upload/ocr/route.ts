import { NextRequest, NextResponse } from "next/server";
import { db, schema } from "@/db";
import { eq } from "drizzle-orm";
import { performOCR, classifyDocumentType } from "@/lib/ocr";
import { v4 as uuidv4 } from "uuid";
import fs from "fs";
import path from "path";

// POST /api/quick-upload/ocr - process a single image for quick upload
export async function POST(request: NextRequest) {
  try {
    const formData = await request.formData();
    const file = formData.get("file");

    if (!file || !(file instanceof File)) {
      return NextResponse.json(
        { error: "請提供圖片檔案" },
        { status: 400 }
      );
    }

    // Only accept images
    if (!file.type.startsWith("image/")) {
      return NextResponse.json(
        { error: "僅支援圖片檔案" },
        { status: 400 }
      );
    }

    // Save to temp location
    const tempDir = path.join(process.cwd(), "uploads", "_temp");
    fs.mkdirSync(tempDir, { recursive: true });

    const ext = file.type.split("/")[1] === "jpeg" ? "jpg" : file.type.split("/")[1];
    const tempFilename = `quick_${uuidv4()}.${ext}`;
    const tempFilePath = path.join(tempDir, tempFilename);

    const buffer = Buffer.from(await file.arrayBuffer());
    fs.writeFileSync(tempFilePath, buffer);

    // Run OCR
    const ocrResult = await performOCR(tempFilePath);

    // Classify document type (now also returns birthday/address)
    const classification = classifyDocumentType(ocrResult.fullText, !!ocrResult.idNumber);

    // Use birthday/address from classification if available, fall back to OCR result
    const birthday = classification.birthday || ocrResult.birthday;
    const address = classification.address || ocrResult.address;

    // Try to find matching insured by ID number
    let matchedInsured: {
      id: string;
      name: string;
      idNumber: string;
      organizationName: string | null;
    } | null = null;

    if (ocrResult.idNumber) {
      const row = await db
        .select({
          id: schema.insureds.id,
          name: schema.insureds.name,
          idNumber: schema.insureds.idNumber,
          organizationName: schema.organizations.name,
        })
        .from(schema.insureds)
        .leftJoin(
          schema.organizations,
          eq(schema.insureds.organizationId, schema.organizations.id)
        )
        .where(eq(schema.insureds.idNumber, ocrResult.idNumber))
        .get();

      if (row) {
        matchedInsured = {
          id: row.id,
          name: row.name,
          idNumber: row.idNumber,
          organizationName: row.organizationName,
        };
      }
    }

    return NextResponse.json({
      ocrText: ocrResult.fullText,
      idNumber: ocrResult.idNumber,
      name: ocrResult.name,
      birthday,
      address,
      suggestedType: classification.type,
      matchedInsured,
      tempFilePath: `uploads/_temp/${tempFilename}`,
    });
  } catch (error) {
    return NextResponse.json(
      { error: "OCR 處理失敗", detail: String(error) },
      { status: 500 }
    );
  }
}
