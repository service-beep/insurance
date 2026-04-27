import { NextRequest, NextResponse } from "next/server";
import { db, schema } from "@/db";
import { eq, desc } from "drizzle-orm";
import { v4 as uuidv4 } from "uuid";
import { calculateAddPremium, calculateRefund } from "@/lib/premium";

// GET /api/policies - list all with insured name
export async function GET() {
  try {
    const rows = await db
      .select({
        id: schema.policies.id,
        insuredId: schema.policies.insuredId,
        insuredName: schema.insureds.name,
        action: schema.policies.action,
        effectiveDate: schema.policies.effectiveDate,
        expiryDate: schema.policies.expiryDate,
        insuredDays: schema.policies.insuredDays,
        premium: schema.policies.premium,
        refundType: schema.policies.refundType,
        batchId: schema.policies.batchId,
        createdAt: schema.policies.createdAt,
        createdBy: schema.policies.createdBy,
      })
      .from(schema.policies)
      .leftJoin(schema.insureds, eq(schema.policies.insuredId, schema.insureds.id))
      .orderBy(desc(schema.policies.createdAt));

    return NextResponse.json(rows);
  } catch (error) {
    return NextResponse.json({ error: "取得保單列表失敗", detail: String(error) }, { status: 500 });
  }
}

// POST /api/policies - create single policy with premium calculation and credit deduction
export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const { insuredId, action, effectiveDate, expiryDate, refundType, createdBy } = body;

    if (!insuredId || !action || !effectiveDate || !expiryDate) {
      return NextResponse.json({ error: "保戶ID、動作、生效日、到期日為必填" }, { status: 400 });
    }

    // Get insured to find organization
    const insured = await db
      .select()
      .from(schema.insureds)
      .where(eq(schema.insureds.id, insuredId))
      .get();

    if (!insured) {
      return NextResponse.json({ error: "找不到此保戶" }, { status: 404 });
    }

    let days: number;
    let premium: number;

    if (action === "加保") {
      const result = calculateAddPremium(effectiveDate, expiryDate);
      days = result.days;
      premium = result.premium;
    } else if (action === "退保") {
      const result = calculateRefund(effectiveDate, expiryDate);
      days = result.uninsuredDays;
      premium = result.refundAmount;
    } else {
      return NextResponse.json({ error: "動作必須為「加保」或「退保」" }, { status: 400 });
    }

    const id = uuidv4();
    const now = new Date().toISOString();

    await db.insert(schema.policies)
      .values({
        id,
        insuredId,
        action,
        effectiveDate,
        expiryDate,
        insuredDays: days,
        premium,
        refundType: action === "退保" ? (refundType || "退費") : null,
        createdAt: now,
        createdBy: createdBy || null,
      });

    // Handle credit deduction/addition for organizations
    if (insured.organizationId) {
      const org = await db
        .select()
        .from(schema.organizations)
        .where(eq(schema.organizations.id, insured.organizationId))
        .get();

      if (org) {
        let newBalance: number;
        let txType: string;

        if (action === "加保") {
          newBalance = org.availableCredit - premium;
          txType = "額度扣抵";
        } else {
          // refund credit on removal
          if (refundType === "不退費保留額度") {
            newBalance = org.availableCredit + premium;
            txType = "額度增加";
          } else {
            newBalance = org.availableCredit;
            txType = "額度扣抵"; // no credit change for cash refund
          }
        }

        if (newBalance !== org.availableCredit) {
          await db.update(schema.organizations)
            .set({ availableCredit: newBalance })
            .where(eq(schema.organizations.id, insured.organizationId));

          await db.insert(schema.creditTransactions)
            .values({
              id: uuidv4(),
              organizationId: insured.organizationId,
              policyId: id,
              type: txType,
              amount: premium,
              balanceAfter: newBalance,
              notes: `${action} - ${insured.name}`,
              createdAt: now,
            });
        }
      }
    }

    // Update insured status
    if (action === "加保") {
      await db.update(schema.insureds)
        .set({ status: "已生效" })
        .where(eq(schema.insureds.id, insuredId));
    } else if (action === "退保") {
      await db.update(schema.insureds)
        .set({ status: "已退保" })
        .where(eq(schema.insureds.id, insuredId));
    }

    return NextResponse.json({ id, action, days, premium, createdAt: now }, { status: 201 });
  } catch (error) {
    return NextResponse.json({ error: "建立保單失敗", detail: String(error) }, { status: 500 });
  }
}
