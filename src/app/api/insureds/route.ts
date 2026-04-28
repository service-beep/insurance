import { NextRequest, NextResponse } from "next/server";
import { db, schema } from "@/db";
import { eq, and, desc, inArray, gte, lt, sql } from "drizzle-orm";
import { v4 as uuidv4 } from "uuid";
import { syncInsured } from "@/lib/notion-sync";

// GET /api/insureds - list all with org name, support ?organizationId and ?status
export async function GET(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url);
    const organizationId = searchParams.get("organizationId");
    const status = searchParams.get("status");
    const year = searchParams.get("year");

    const conditions = [];
    if (organizationId) {
      conditions.push(eq(schema.insureds.organizationId, organizationId));
    }
    if (status) {
      conditions.push(eq(schema.insureds.status, status));
    }
    // Filter by policy year: year 2026 = policies with effective_date in [2026-01-23, 2027-01-23)
    if (year) {
      const yearStart = `${year}-01-23`;
      const yearEnd = `${parseInt(year) + 1}-01-23`;
      const insuredIdsInYear = db
        .select({ id: schema.policies.insuredId })
        .from(schema.policies)
        .where(
          and(
            gte(schema.policies.effectiveDate, yearStart),
            lt(schema.policies.effectiveDate, yearEnd),
          )
        );
      const idsResult = await insuredIdsInYear;
      const ids = idsResult.map((r) => r.id);
      if (ids.length === 0) {
        return NextResponse.json([]);
      }
      conditions.push(inArray(schema.insureds.id, ids));
    }

    const whereClause = conditions.length > 0 ? and(...conditions) : undefined;

    // Subquery: latest add-policy per insured (most recent effectiveDate)
    const latestPolicy = db
      .select({
        insuredId: schema.policies.insuredId,
        effectiveDate: sql<string>`MAX(${schema.policies.effectiveDate})`.as("latest_effective_date"),
        expiryDate: sql<string>`MAX(${schema.policies.expiryDate})`.as("latest_expiry_date"),
      })
      .from(schema.policies)
      .where(eq(schema.policies.action, "加保"))
      .groupBy(schema.policies.insuredId)
      .as("latest_policy");

    const rows = await db
      .select({
        id: schema.insureds.id,
        serialNo: schema.insureds.serialNo,
        name: schema.insureds.name,
        idNumber: schema.insureds.idNumber,
        birthday: schema.insureds.birthday,
        birthdayOriginal: schema.insureds.birthdayOriginal,
        address: schema.insureds.address,
        phone: schema.insureds.phone,
        email: schema.insureds.email,
        storeOrderNo: schema.insureds.storeOrderNo,
        hasInsuranceCert: schema.insureds.hasInsuranceCert,
        hasLine: schema.insureds.hasLine,
        organizationId: schema.insureds.organizationId,
        organizationName: schema.organizations.name,
        status: schema.insureds.status,
        paymentConfirmedAt: schema.insureds.paymentConfirmedAt,
        documentsUploadedAt: schema.insureds.documentsUploadedAt,
        uploadToken: schema.insureds.uploadToken,
        notes: schema.insureds.notes,
        createdAt: schema.insureds.createdAt,
        effectiveDate: latestPolicy.effectiveDate,
        expiryDate: latestPolicy.expiryDate,
      })
      .from(schema.insureds)
      .leftJoin(schema.organizations, eq(schema.insureds.organizationId, schema.organizations.id))
      .leftJoin(latestPolicy, eq(schema.insureds.id, latestPolicy.insuredId))
      .where(whereClause)
      .orderBy(desc(schema.insureds.createdAt));

    return NextResponse.json(rows);
  } catch (error) {
    return NextResponse.json({ error: "取得保戶列表失敗", detail: String(error) }, { status: 500 });
  }
}

// POST /api/insureds - create
export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const {
      name, idNumber, birthday, birthdayOriginal, address, organizationId, serialNo, notes,
      phone, email, storeOrderNo, hasInsuranceCert, hasLine,
    } = body;

    if (!name || !idNumber) {
      return NextResponse.json({ error: "姓名與身分證字號為必填" }, { status: 400 });
    }

    const id = uuidv4();
    const now = new Date().toISOString();
    const uploadToken = uuidv4();

    await db.insert(schema.insureds)
      .values({
        id,
        serialNo: serialNo || null,
        name,
        idNumber,
        birthday: birthday || null,
        birthdayOriginal: birthdayOriginal || null,
        address: address || null,
        phone: phone || null,
        email: email || null,
        storeOrderNo: storeOrderNo || null,
        hasInsuranceCert: hasInsuranceCert ? 1 : 0,
        hasLine: hasLine ? 1 : 0,
        organizationId: organizationId || null,
        status: "待繳費",
        uploadToken,
        notes: notes || null,
        createdAt: now,
      });

    // Fire-and-forget Notion sync
    if (process.env.NOTION_TOKEN) {
      const orgRow = organizationId
        ? await db
            .select({ name: schema.organizations.name })
            .from(schema.organizations)
            .where(eq(schema.organizations.id, organizationId))
            .get()
        : null;

      syncInsured({
        id,
        name,
        idNumber,
        birthday: birthday || null,
        organizationName: orgRow?.name || null,
        address: address || null,
        status: "待繳費",
        notes: notes || null,
      }).catch((err) => console.error("[Notion sync]", err));
    }

    return NextResponse.json({ id, name, uploadToken, createdAt: now }, { status: 201 });
  } catch (error) {
    return NextResponse.json({ error: "建立保戶失敗", detail: String(error) }, { status: 500 });
  }
}
