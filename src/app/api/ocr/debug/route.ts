import { NextRequest, NextResponse } from "next/server";
import { performOCR } from "@/lib/ocr";
import { v4 as uuidv4 } from "uuid";
import fs from "fs";
import path from "path";

// POST /api/ocr/debug - upload image, return raw OCR text + extraction attempts
export async function POST(request: NextRequest) {
  try {
    const formData = await request.formData();
    const file = formData.get("file");

    if (!file || !(file instanceof File)) {
      return NextResponse.json({ error: "請提供圖片" }, { status: 400 });
    }

    const tempDir = path.join(process.cwd(), "uploads", "_temp");
    fs.mkdirSync(tempDir, { recursive: true });

    const ext = file.type.split("/")[1] === "jpeg" ? "jpg" : file.type.split("/")[1];
    const tempPath = path.join(tempDir, `debug_${uuidv4()}.${ext}`);
    fs.writeFileSync(tempPath, Buffer.from(await file.arrayBuffer()));

    const result = await performOCR(tempPath);

    // Show line-by-line breakdown for debugging
    const lines = result.fullText.split(/\n/).map((l, i) => `[${i}] "${l}"`);

    // Check which lines contain "住" or "址"
    const addressRelated = result.fullText.split(/\n/).map((l, i) => ({
      line: i,
      text: l,
      has住: l.includes("住"),
      has址: l.includes("址"),
      has住址: /住\s*址/.test(l),
    })).filter(x => x.has住 || x.has址);

    // Cleanup temp
    fs.unlinkSync(tempPath);

    return NextResponse.json({
      rawText: result.fullText,
      lines,
      addressRelated,
      extracted: {
        idNumber: result.idNumber,
        name: result.name,
        birthday: result.birthday,
        address: result.address,
      },
    });
  } catch (error) {
    return NextResponse.json({ error: String(error) }, { status: 500 });
  }
}
