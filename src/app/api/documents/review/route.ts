import { NextResponse } from "next/server";
import { db, schema } from "@/db";
import { eq, desc } from "drizzle-orm";

// GET /api/documents/review - list all insureds with their documents for review
export async function GET() {
  try {
    // Get all insureds with org info
    const allInsureds = await db
      .select({
        id: schema.insureds.id,
        name: schema.insureds.name,
        idNumber: schema.insureds.idNumber,
        organizationId: schema.insureds.organizationId,
        organizationName: schema.organizations.name,
        status: schema.insureds.status,
        uploadToken: schema.insureds.uploadToken,
        cloudLink: schema.insureds.cloudLink,
        documentsUploadedAt: schema.insureds.documentsUploadedAt,
      })
      .from(schema.insureds)
      .leftJoin(schema.organizations, eq(schema.insureds.organizationId, schema.organizations.id))
      .orderBy(desc(schema.insureds.createdAt));

    // Get all documents
    const allDocs = await db
      .select()
      .from(schema.documents)
      .orderBy(desc(schema.documents.uploadedAt));

    // Group documents by insuredId
    const docMap = new Map<string, typeof allDocs>();
    for (const doc of allDocs) {
      const list = docMap.get(doc.insuredId) || [];
      list.push(doc);
      docMap.set(doc.insuredId, list);
    }

    const result = allInsureds.map((ins) => ({
      ...ins,
      documents: docMap.get(ins.id) || [],
    }));

    return NextResponse.json(result);
  } catch (error) {
    return NextResponse.json({ error: "取得證件審核資料失敗", detail: String(error) }, { status: 500 });
  }
}
