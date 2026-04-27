import { NextRequest, NextResponse } from "next/server";
import { db, schema } from "@/db";
import { eq, and, gte, lte } from "drizzle-orm";

// GET /api/renewals?days=60 - list policies expiring within N days
export async function GET(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url);
    const days = parseInt(searchParams.get("days") || "60", 10);

    const today = new Date();
    const todayStr = today.toISOString().split("T")[0];

    const futureDate = new Date(today);
    futureDate.setDate(futureDate.getDate() + days);
    const futureDateStr = futureDate.toISOString().split("T")[0];

    // Get all active 加保 policies expiring within the range
    const rows = await db
      .select({
        policyId: schema.policies.id,
        insuredId: schema.insureds.id,
        insuredName: schema.insureds.name,
        idNumber: schema.insureds.idNumber,
        expiryDate: schema.policies.expiryDate,
        organizationId: schema.organizations.id,
        organizationName: schema.organizations.name,
        notes: schema.insureds.notes,
      })
      .from(schema.policies)
      .innerJoin(schema.insureds, eq(schema.policies.insuredId, schema.insureds.id))
      .leftJoin(schema.organizations, eq(schema.insureds.organizationId, schema.organizations.id))
      .where(
        and(
          eq(schema.policies.action, "加保"),
          gte(schema.policies.expiryDate, todayStr),
          lte(schema.policies.expiryDate, futureDateStr)
        )
      );

    // Group by organization
    const orgMap = new Map<string, {
      id: string;
      name: string;
      insureds: Array<{
        id: string;
        name: string;
        idNumber: string;
        expiryDate: string;
        daysUntilExpiry: number;
        renewalStatus: string;
      }>;
    }>();

    let withinWeek = 0;
    let withinMonth = 0;

    for (const row of rows) {
      const expiry = new Date(row.expiryDate);
      const diffMs = expiry.getTime() - today.getTime();
      const daysUntilExpiry = Math.ceil(diffMs / (1000 * 60 * 60 * 24));

      if (daysUntilExpiry <= 7) withinWeek++;
      if (daysUntilExpiry <= 30) withinMonth++;

      // Parse renewal status from notes field
      let renewalStatus = "未處理";
      if (row.notes) {
        const match = row.notes.match(/\[續保狀態:(.*?)\]/);
        if (match) renewalStatus = match[1];
      }

      const orgId = row.organizationId || "individual";
      const orgName = row.organizationName || "個人保戶";

      if (!orgMap.has(orgId)) {
        orgMap.set(orgId, {
          id: orgId,
          name: orgName,
          insureds: [],
        });
      }

      orgMap.get(orgId)!.insureds.push({
        id: row.insuredId,
        name: row.insuredName,
        idNumber: row.idNumber,
        expiryDate: row.expiryDate,
        daysUntilExpiry,
        renewalStatus,
      });
    }

    // Sort insureds by expiry date within each org
    const organizations = Array.from(orgMap.values()).map((org) => {
      org.insureds.sort((a, b) => a.daysUntilExpiry - b.daysUntilExpiry);
      return {
        ...org,
        expiringCount: org.insureds.length,
        earliestExpiry: org.insureds[0]?.expiryDate || "",
      };
    });

    // Sort organizations by earliest expiry
    organizations.sort((a, b) => a.earliestExpiry.localeCompare(b.earliestExpiry));

    return NextResponse.json({
      summary: {
        totalExpiring: rows.length,
        organizations: orgMap.size,
        withinWeek,
        withinMonth,
      },
      organizations,
    });
  } catch (error) {
    return NextResponse.json(
      { error: "取得續約提醒失敗", detail: String(error) },
      { status: 500 }
    );
  }
}

// POST /api/renewals - update renewal status for an insured
export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const { insuredId, status } = body;

    if (!insuredId || !status) {
      return NextResponse.json(
        { error: "insuredId 和 status 為必填" },
        { status: 400 }
      );
    }

    const validStatuses = ["未處理", "已通知", "已續保", "不續保"];
    if (!validStatuses.includes(status)) {
      return NextResponse.json(
        { error: `status 必須為：${validStatuses.join("、")}` },
        { status: 400 }
      );
    }

    // Get current insured
    const insured = await db
      .select()
      .from(schema.insureds)
      .where(eq(schema.insureds.id, insuredId))
      .get();

    if (!insured) {
      return NextResponse.json({ error: "找不到此保戶" }, { status: 404 });
    }

    // Update notes field with renewal status tag
    let notes = insured.notes || "";
    // Remove existing renewal status tag if present
    notes = notes.replace(/\[續保狀態:.*?\]\s*/g, "").trim();
    // Add new status tag
    notes = `[續保狀態:${status}]${notes ? " " + notes : ""}`;

    await db.update(schema.insureds)
      .set({ notes })
      .where(eq(schema.insureds.id, insuredId));

    return NextResponse.json({ success: true, insuredId, status });
  } catch (error) {
    return NextResponse.json(
      { error: "更新續保狀態失敗", detail: String(error) },
      { status: 500 }
    );
  }
}
