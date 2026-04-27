import { NextRequest, NextResponse } from "next/server";
import { db, schema } from "@/db";
import { eq, and } from "drizzle-orm";
import { v4 as uuidv4 } from "uuid";
import { calculateAddPremium } from "@/lib/premium";
import { syncPolicy, syncInsured } from "@/lib/notion-sync";
import fs from "fs";
import path from "path";

interface DocumentEntry {
  type: "id_front" | "id_back" | "care_cert";
  tempFilePath: string;
  ocrResult?: string;
}

interface EntryPayload {
  name: string;
  idNumber: string;
  birthday?: string | null;
  address?: string | null;
  organizationId?: string | null;
  effectiveDate: string;
  expiryDate: string;
  documents?: DocumentEntry[];
}

const DOC_TYPE_MAP: Record<string, string> = {
  id_front: "身分證正面",
  id_back: "身分證反面",
  care_cert: "居服員證",
};

// POST /api/policies/add-with-insured
// Combined endpoint: upsert insured + create policy + file documents
export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const { entries } = body as { entries: EntryPayload[] };

    if (!Array.isArray(entries) || entries.length === 0) {
      return NextResponse.json({ error: "請提供加保項目陣列" }, { status: 400 });
    }

    const now = new Date().toISOString();
    const results: Array<{
      insuredId: string;
      policyId: string;
      days: number;
      premium: number;
      isNew: boolean;
    }> = [];
    const errors: Array<{ idNumber: string; error: string }> = [];

    for (const entry of entries) {
      const { name, idNumber, birthday, address, organizationId, effectiveDate, expiryDate, documents } = entry;

      if (!name || !idNumber || !effectiveDate || !expiryDate) {
        errors.push({ idNumber: idNumber || "unknown", error: "缺少必填欄位（姓名、身分證字號、生效日、到期日）" });
        continue;
      }

      try {
        // 1. Check if insured exists
        let insured = await db
          .select()
          .from(schema.insureds)
          .where(eq(schema.insureds.idNumber, idNumber))
          .get();

        let insuredId: string;
        let isNew = false;

        if (insured) {
          // Update existing insured
          insuredId = insured.id;
          const updateData: Record<string, string | null> = { name };
          if (birthday !== undefined) updateData.birthday = birthday || null;
          if (address !== undefined) updateData.address = address || null;
          if (organizationId !== undefined) updateData.organizationId = organizationId || null;

          await db.update(schema.insureds)
            .set(updateData)
            .where(eq(schema.insureds.id, insuredId));
        } else {
          // Create new insured
          insuredId = uuidv4();
          isNew = true;

          await db.insert(schema.insureds)
            .values({
              id: insuredId,
              name,
              idNumber,
              birthday: birthday || null,
              address: address || null,
              organizationId: organizationId || null,
              status: "待加保",
              createdAt: now,
            });
        }

        // 2. Create add policy record
        const { days, premium } = calculateAddPremium(effectiveDate, expiryDate);
        const policyId = uuidv4();

        await db.insert(schema.policies)
          .values({
            id: policyId,
            insuredId,
            action: "加保",
            effectiveDate,
            expiryDate,
            insuredDays: days,
            premium,
            createdAt: now,
          });

        // Credit deduction
        const actualOrgId = organizationId || insured?.organizationId;
        if (actualOrgId) {
          const org = await db
            .select()
            .from(schema.organizations)
            .where(eq(schema.organizations.id, actualOrgId))
            .get();

          if (org && org.availableCredit > 0) {
            const deduction = Math.min(org.availableCredit, premium);
            const newBalance = org.availableCredit - deduction;
            await db.update(schema.organizations)
              .set({ availableCredit: newBalance })
              .where(eq(schema.organizations.id, actualOrgId));

            await db.insert(schema.creditTransactions)
              .values({
                id: uuidv4(),
                organizationId: actualOrgId,
                policyId,
                type: "額度扣抵",
                amount: deduction,
                balanceAfter: newBalance,
                notes: `加保 - ${name}（扣抵 ${deduction} 元，需補繳 ${premium - deduction} 元）`,
                createdAt: now,
              });
          }
        }

        // 3. Move document files and create records
        if (documents && documents.length > 0) {
          const uploadDir = path.join(process.cwd(), "uploads", insuredId);
          fs.mkdirSync(uploadDir, { recursive: true });

          for (const doc of documents) {
            const docTypeLabel = DOC_TYPE_MAP[doc.type];
            if (!docTypeLabel) continue;

            const absTempPath = path.join(process.cwd(), doc.tempFilePath);
            if (!fs.existsSync(absTempPath)) continue;

            const ext = path.extname(absTempPath);
            const timestamp = Date.now();
            const filename = `${doc.type}_${timestamp}${ext}`;
            const destPath = path.join(uploadDir, filename);
            const relativePath = `uploads/${insuredId}/${filename}`;

            fs.copyFileSync(absTempPath, destPath);
            fs.unlinkSync(absTempPath);

            // Upsert document record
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

            if (existingDoc) {
              await db.update(schema.documents)
                .set({
                  filePath: relativePath,
                  ocrResult: doc.ocrResult || null,
                  uploadedAt: now,
                  verified: 0,
                  verifiedAt: null,
                  verifiedBy: null,
                })
                .where(eq(schema.documents.id, existingDoc.id));
            } else {
              await db.insert(schema.documents)
                .values({
                  id: uuidv4(),
                  insuredId,
                  type: docTypeLabel,
                  filePath: relativePath,
                  originalFilename: filename,
                  ocrResult: doc.ocrResult || null,
                  uploadedAt: now,
                });
            }
          }
        }

        // 4. Update insured status to "已生效"
        await db.update(schema.insureds)
          .set({ status: "已生效" })
          .where(eq(schema.insureds.id, insuredId));

        results.push({ insuredId, policyId, days, premium, isNew });

        // Fire-and-forget Notion sync
        if (process.env.NOTION_TOKEN) {
          const orgRow = actualOrgId
            ? await db
                .select({ name: schema.organizations.name })
                .from(schema.organizations)
                .where(eq(schema.organizations.id, actualOrgId))
                .get()
            : null;

          syncPolicy({
            id: policyId,
            insuredName: name,
            idNumber,
            action: "加保",
            organizationName: orgRow?.name || null,
            effectiveDate,
            expiryDate,
            premium,
          }).catch((err) => console.error("[Notion sync]", err));

          syncInsured({
            id: insuredId,
            name,
            idNumber,
            birthday: birthday || null,
            address: address || null,
            organizationName: orgRow?.name || null,
            status: "已生效",
            notes: null,
          }).catch((err) => console.error("[Notion sync]", err));
        }
      } catch (entryError) {
        errors.push({ idNumber, error: String(entryError) });
      }
    }

    return NextResponse.json(
      {
        success: results.length,
        failed: errors.length,
        results,
        errors,
      },
      { status: 201 }
    );
  } catch (error) {
    return NextResponse.json(
      { error: "加保作業失敗", detail: String(error) },
      { status: 500 }
    );
  }
}
