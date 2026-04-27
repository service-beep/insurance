import { NextResponse } from "next/server";
import { db, schema } from "@/db";
import { eq, and, isNull } from "drizzle-orm";

// GET /api/follow-up - list insureds who paid but haven't uploaded documents
export async function GET() {
  try {
    // Get insureds with status "已繳費待交件"
    const rows = await db
      .select({
        id: schema.insureds.id,
        name: schema.insureds.name,
        idNumber: schema.insureds.idNumber,
        organizationId: schema.insureds.organizationId,
        organizationName: schema.organizations.name,
        status: schema.insureds.status,
        paymentConfirmedAt: schema.insureds.paymentConfirmedAt,
        documentsUploadedAt: schema.insureds.documentsUploadedAt,
        uploadToken: schema.insureds.uploadToken,
        createdAt: schema.insureds.createdAt,
      })
      .from(schema.insureds)
      .leftJoin(schema.organizations, eq(schema.insureds.organizationId, schema.organizations.id))
      .where(
        and(
          eq(schema.insureds.status, "已繳費待交件"),
          isNull(schema.insureds.documentsUploadedAt)
        )
      );

    // Calculate days since payment confirmed
    const now = new Date();
    const result = rows.map((row) => {
      let daysSincePayment = 0;
      if (row.paymentConfirmedAt) {
        const paid = new Date(row.paymentConfirmedAt);
        daysSincePayment = Math.floor((now.getTime() - paid.getTime()) / (1000 * 60 * 60 * 24));
      }
      return {
        ...row,
        daysSincePayment,
      };
    });

    // Sort by days since payment (most urgent first)
    result.sort((a, b) => b.daysSincePayment - a.daysSincePayment);

    return NextResponse.json(result);
  } catch (error) {
    return NextResponse.json({ error: "取得催件清單失敗", detail: String(error) }, { status: 500 });
  }
}
