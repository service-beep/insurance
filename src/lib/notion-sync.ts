import { Client } from "@notionhq/client";
import { db, schema } from "@/db";
import { eq } from "drizzle-orm";

// ---------------------------------------------------------------------------
// Configuration
// ---------------------------------------------------------------------------

const NOTION_TOKEN = process.env.NOTION_TOKEN || "";

const DB_IDS = {
  insureds: "1a9c0ab9-f643-451b-b531-27eeb1c9ea5c", // 保戶名冊備份
  policies: "df3fbf98-8487-4518-9638-3cdf812e75ee", // 保單紀錄備份
  payments: "02ff24d6-654c-4078-8162-702ff3a9f5a2", // 繳費紀錄備份
  settlements: "40689eb7-01e8-411b-aa49-8564166c9720", // 結算紀錄備份
} as const;

type TableName = keyof typeof DB_IDS;

function getClient(): Client | null {
  if (!NOTION_TOKEN) return null;
  return new Client({ auth: NOTION_TOKEN });
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function title(value: string) {
  return { title: [{ text: { content: value || "" } }] };
}

function richText(value: string | null | undefined) {
  return { rich_text: [{ text: { content: value || "" } }] };
}

function selectProp(value: string | null | undefined) {
  if (!value) return { select: null };
  return { select: { name: value } };
}

function numberProp(value: number | null | undefined) {
  return { number: value ?? null };
}

/** Small delay to respect Notion rate limits (3 req/s) */
function delay(ms: number = 350) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Find a Notion page in a database by 系統ID property.
 * Returns the page id if found, null otherwise.
 */
async function findPageBySystemId(
  client: Client,
  databaseId: string,
  systemId: string,
): Promise<string | null> {
  try {
    const response = await client.dataSources.query({
      data_source_id: databaseId,
      filter: {
        property: "系統ID",
        rich_text: { equals: systemId },
      },
      page_size: 1,
    });
    if (response.results.length > 0) {
      return response.results[0].id;
    }
    return null;
  } catch (err) {
    console.error("[Notion sync] findPageBySystemId error:", err);
    return null;
  }
}

// ---------------------------------------------------------------------------
// Sync: 保戶名冊
// ---------------------------------------------------------------------------

interface InsuredSyncData {
  id: string;
  name: string;
  idNumber: string;
  birthday?: string | null;
  organizationName?: string | null;
  address?: string | null;
  status: string;
  notes?: string | null;
}

export async function syncInsured(data: InsuredSyncData): Promise<void> {
  const client = getClient();
  if (!client) return;

  const properties: Record<string, unknown> = {
    姓名: title(data.name),
    身分證字號: richText(data.idNumber),
    生日: richText(data.birthday),
    所屬單位: richText(data.organizationName),
    地址: richText(data.address),
    狀態: selectProp(data.status),
    系統ID: richText(data.id),
    備註: richText(data.notes),
  };

  try {
    const existingPageId = await findPageBySystemId(
      client,
      DB_IDS.insureds,
      data.id,
    );
    await delay();

    if (existingPageId) {
      await client.pages.update({
        page_id: existingPageId,
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        properties: properties as any,
      });
    } else {
      await client.pages.create({
        parent: { data_source_id: DB_IDS.insureds },
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        properties: properties as any,
      });
    }
  } catch (err) {
    console.error("[Notion sync] syncInsured error:", err);
  }
}

// ---------------------------------------------------------------------------
// Sync: 保單紀錄
// ---------------------------------------------------------------------------

interface PolicySyncData {
  id: string;
  insuredName: string;
  idNumber: string;
  action: string;
  organizationName?: string | null;
  effectiveDate: string;
  expiryDate: string;
  premium: number;
  refundAmount?: number | null;
}

export async function syncPolicy(data: PolicySyncData): Promise<void> {
  const client = getClient();
  if (!client) return;

  const properties: Record<string, unknown> = {
    保戶姓名: title(data.insuredName),
    身分證字號: richText(data.idNumber),
    動作: selectProp(data.action),
    所屬單位: richText(data.organizationName),
    生效日: richText(data.effectiveDate),
    到期日: richText(data.expiryDate),
    保費: numberProp(data.premium),
    退費: numberProp(data.refundAmount ?? 0),
    系統ID: richText(data.id),
  };

  try {
    const existingPageId = await findPageBySystemId(
      client,
      DB_IDS.policies,
      data.id,
    );
    await delay();

    if (existingPageId) {
      await client.pages.update({
        page_id: existingPageId,
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        properties: properties as any,
      });
    } else {
      await client.pages.create({
        parent: { data_source_id: DB_IDS.policies },
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        properties: properties as any,
      });
    }
  } catch (err) {
    console.error("[Notion sync] syncPolicy error:", err);
  }
}

// ---------------------------------------------------------------------------
// Sync: 繳費紀錄
// ---------------------------------------------------------------------------

interface PaymentSyncData {
  id: string;
  orderNo?: string | null;
  amount: number;
  paymentDate: string;
  paymentMethod?: string | null;
  insuredName?: string | null;
  source: string;
  matched: boolean;
}

export async function syncPayment(data: PaymentSyncData): Promise<void> {
  const client = getClient();
  if (!client) return;

  const properties: Record<string, unknown> = {
    訂單編號: title(data.orderNo || data.id.slice(0, 8)),
    金額: numberProp(data.amount),
    繳費日期: richText(data.paymentDate),
    付款方式: richText(data.paymentMethod),
    配對保戶: richText(data.insuredName),
    來源: selectProp(data.source === "藍新匯入" ? "藍新匯入" : "手動輸入"),
    配對狀態: selectProp(data.matched ? "已配對" : "未配對"),
    系統ID: richText(data.id),
  };

  try {
    const existingPageId = await findPageBySystemId(
      client,
      DB_IDS.payments,
      data.id,
    );
    await delay();

    if (existingPageId) {
      await client.pages.update({
        page_id: existingPageId,
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        properties: properties as any,
      });
    } else {
      await client.pages.create({
        parent: { data_source_id: DB_IDS.payments },
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        properties: properties as any,
      });
    }
  } catch (err) {
    console.error("[Notion sync] syncPayment error:", err);
  }
}

// ---------------------------------------------------------------------------
// Sync: 結算紀錄
// ---------------------------------------------------------------------------

interface SettlementSyncData {
  id: string;
  policyYear: string;
  type: string;
  headCount?: number | null;
  totalAddPremium: number;
  totalRefund: number;
  paidAmount: number;
  status: string;
}

export async function syncSettlement(data: SettlementSyncData): Promise<void> {
  const client = getClient();
  if (!client) return;

  const properties: Record<string, unknown> = {
    保險年度: title(data.policyYear),
    類型: selectProp(data.type),
    投保人數: numberProp(data.headCount ?? 0),
    加保總額: numberProp(data.totalAddPremium),
    退費總額: numberProp(data.totalRefund),
    金額: numberProp(data.paidAmount),
    狀態: selectProp(data.status),
    系統ID: richText(data.id),
  };

  try {
    const existingPageId = await findPageBySystemId(
      client,
      DB_IDS.settlements,
      data.id,
    );
    await delay();

    if (existingPageId) {
      await client.pages.update({
        page_id: existingPageId,
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        properties: properties as any,
      });
    } else {
      await client.pages.create({
        parent: { data_source_id: DB_IDS.settlements },
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        properties: properties as any,
      });
    }
  } catch (err) {
    console.error("[Notion sync] syncSettlement error:", err);
  }
}

// ---------------------------------------------------------------------------
// Clear Database (archive all pages)
// ---------------------------------------------------------------------------

export async function clearDatabase(tableName?: TableName): Promise<{ table: string; deleted: number }[]> {
  const client = getClient();
  if (!client) throw new Error("NOTION_TOKEN 未設定");

  const tables = tableName ? [tableName] : (Object.keys(DB_IDS) as TableName[]);
  const results: { table: string; deleted: number }[] = [];

  for (const key of tables) {
    let deleted = 0;
    try {
      let cursor: string | null = null;
      let hasMore = true;

      while (hasMore) {
        const response = await client.dataSources.query({
          data_source_id: DB_IDS[key],
          page_size: 100,
          ...(cursor ? { start_cursor: cursor } : {}),
        });

        for (const page of response.results) {
          try {
            await client.pages.update({
              page_id: page.id,
              archived: true,
            });
            deleted++;
            if (deleted % 10 === 0) await delay(200);
          } catch (err) {
            console.error(`[Notion clear] Failed to archive page ${page.id}:`, err);
          }
        }

        hasMore = !!response.has_more;
        cursor = response.next_cursor ?? null;
        await delay();
      }
    } catch (err) {
      console.error(`[Notion clear] Error clearing ${key}:`, err);
    }
    results.push({ table: key, deleted });
  }

  return results;
}

// ---------------------------------------------------------------------------
// Full Sync
// ---------------------------------------------------------------------------

export interface SyncResult {
  table: string;
  total: number;
  created: number;
  updated: number;
  errors: number;
}

async function syncTableGeneric<T>(
  client: Client,
  databaseId: string,
  tableName: string,
  records: T[],
  getSystemId: (r: T) => string,
  toProperties: (r: T) => Record<string, unknown>,
  skipDuplicateCheck: boolean = false,
): Promise<SyncResult> {
  const result: SyncResult = {
    table: tableName,
    total: records.length,
    created: 0,
    updated: 0,
    errors: 0,
  };

  for (const record of records) {
    try {
      const systemId = getSystemId(record);
      const properties = toProperties(record);

      if (skipDuplicateCheck) {
        // After clear, always create new
        await client.pages.create({
          parent: { data_source_id: databaseId },
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          properties: properties as any,
        });
        result.created++;
      } else {
        const existingPageId = await findPageBySystemId(
          client,
          databaseId,
          systemId,
        );
        await delay();

        if (existingPageId) {
          await client.pages.update({
            page_id: existingPageId,
            // eslint-disable-next-line @typescript-eslint/no-explicit-any
            properties: properties as any,
          });
          result.updated++;
        } else {
          await client.pages.create({
            parent: { data_source_id: databaseId },
            // eslint-disable-next-line @typescript-eslint/no-explicit-any
            properties: properties as any,
          });
          result.created++;
        }
      }
      await delay();
    } catch (err) {
      console.error(`[Notion sync] ${tableName} error:`, err);
      result.errors++;
    }
  }

  return result;
}

export async function fullSync(
  tableFilter?: TableName,
  skipDuplicateCheck: boolean = false,
): Promise<SyncResult[]> {
  const client = getClient();
  if (!client) {
    throw new Error("NOTION_TOKEN 未設定");
  }

  const results: SyncResult[] = [];

  // --- 保戶名冊 ---
  if (!tableFilter || tableFilter === "insureds") {
    const rows = await db
      .select({
        id: schema.insureds.id,
        name: schema.insureds.name,
        idNumber: schema.insureds.idNumber,
        birthday: schema.insureds.birthday,
        address: schema.insureds.address,
        organizationId: schema.insureds.organizationId,
        organizationName: schema.organizations.name,
        status: schema.insureds.status,
        notes: schema.insureds.notes,
      })
      .from(schema.insureds)
      .leftJoin(
        schema.organizations,
        eq(
          schema.insureds.organizationId,
          schema.organizations.id,
        ),
      );

    const r = await syncTableGeneric(
      client,
      DB_IDS.insureds,
      "保戶名冊",
      rows,
      (row) => row.id,
      (row) => ({
        姓名: title(row.name),
        身分證字號: richText(row.idNumber),
        生日: richText(row.birthday),
        所屬單位: richText(row.organizationName),
        地址: richText(row.address),
        狀態: selectProp(row.status),
        系統ID: richText(row.id),
        備註: richText(row.notes),
      }),
      skipDuplicateCheck,
    );
    results.push(r);
  }

  // --- 保單紀錄 ---
  if (!tableFilter || tableFilter === "policies") {
    const rows = await db
      .select({
        id: schema.policies.id,
        insuredName: schema.insureds.name,
        idNumber: schema.insureds.idNumber,
        action: schema.policies.action,
        organizationName: schema.organizations.name,
        effectiveDate: schema.policies.effectiveDate,
        expiryDate: schema.policies.expiryDate,
        premium: schema.policies.premium,
      })
      .from(schema.policies)
      .innerJoin(
        schema.insureds,
        eq(schema.policies.insuredId, schema.insureds.id),
      )
      .leftJoin(
        schema.organizations,
        eq(schema.insureds.organizationId, schema.organizations.id),
      );

    const r = await syncTableGeneric(
      client,
      DB_IDS.policies,
      "保單紀錄",
      rows,
      (row) => row.id,
      (row) => ({
        保戶姓名: title(row.insuredName),
        身分證字號: richText(row.idNumber),
        動作: selectProp(row.action),
        所屬單位: richText(row.organizationName),
        生效日: richText(row.effectiveDate),
        到期日: richText(row.expiryDate),
        保費: numberProp(row.premium),
        退費: numberProp(row.action === "退保" ? row.premium : 0),
        系統ID: richText(row.id),
      }),
      skipDuplicateCheck,
    );
    results.push(r);
  }

  // --- 繳費紀錄 ---
  if (!tableFilter || tableFilter === "payments") {
    const rows = await db
      .select({
        id: schema.payments.id,
        insuredName: schema.insureds.name,
        amount: schema.payments.amount,
        paymentDate: schema.payments.paymentDate,
        newebpayOrderNo: schema.payments.newebpayOrderNo,
        paymentMethod: schema.payments.paymentMethod,
        matched: schema.payments.matched,
        source: schema.payments.source,
      })
      .from(schema.payments)
      .leftJoin(
        schema.insureds,
        eq(schema.payments.insuredId, schema.insureds.id),
      );

    const r = await syncTableGeneric(
      client,
      DB_IDS.payments,
      "繳費紀錄",
      rows,
      (row) => row.id,
      (row) => ({
        訂單編號: title(row.newebpayOrderNo || row.id.slice(0, 8)),
        金額: numberProp(row.amount),
        繳費日期: richText(row.paymentDate),
        付款方式: richText(row.paymentMethod),
        配對保戶: richText(row.insuredName),
        來源: selectProp(
          row.source === "藍新匯入" ? "藍新匯入" : "手動輸入",
        ),
        配對狀態: selectProp(row.matched ? "已配對" : "未配對"),
        系統ID: richText(row.id),
      }),
      skipDuplicateCheck,
    );
    results.push(r);
  }

  // --- 結算紀錄 ---
  if (!tableFilter || tableFilter === "settlements") {
    const rows = await db.select().from(schema.settlements);

    const r = await syncTableGeneric(
      client,
      DB_IDS.settlements,
      "結算紀錄",
      rows,
      (row) => row.id,
      (row) => ({
        保險年度: title(row.policyYear),
        類型: selectProp(row.type),
        投保人數: numberProp(row.headCount ?? 0),
        加保總額: numberProp(row.totalAddPremium),
        退費總額: numberProp(row.totalRefund),
        金額: numberProp(row.paidAmount),
        狀態: selectProp(row.status),
        系統ID: richText(row.id),
      }),
      skipDuplicateCheck,
    );
    results.push(r);
  }

  return results;
}

// ---------------------------------------------------------------------------
// Sync Status
// ---------------------------------------------------------------------------

export interface NotionSyncStatus {
  connected: boolean;
  tokenSet: boolean;
  databases: Record<
    TableName,
    { name: string; databaseId: string; recordCount: number }
  >;
  lastChecked: string;
}

export async function getNotionSyncStatus(): Promise<NotionSyncStatus> {
  const tokenSet = !!NOTION_TOKEN;
  const client = getClient();
  const now = new Date().toISOString();

  const status: NotionSyncStatus = {
    connected: false,
    tokenSet,
    databases: {
      insureds: {
        name: "保戶名冊備份",
        databaseId: DB_IDS.insureds,
        recordCount: 0,
      },
      policies: {
        name: "保單紀錄備份",
        databaseId: DB_IDS.policies,
        recordCount: 0,
      },
      payments: {
        name: "繳費紀錄備份",
        databaseId: DB_IDS.payments,
        recordCount: 0,
      },
      settlements: {
        name: "結算紀錄備份",
        databaseId: DB_IDS.settlements,
        recordCount: 0,
      },
    },
    lastChecked: now,
  };

  if (!client) return status;

  try {
    // Test connection by querying each database for count
    for (const key of Object.keys(DB_IDS) as TableName[]) {
      try {
        const response = await client.dataSources.query({
          data_source_id: DB_IDS[key],
          page_size: 1,
        });
        // Use the has_more + results to estimate. Notion doesn't give total count easily.
        // We query with page_size=100 to count pages (up to a reasonable limit).
        let count = response.results.length;
        let cursor = response.has_more ? response.next_cursor : null;

        // Count up to 500 records
        while (cursor && count < 500) {
          const next = await client.dataSources.query({
            data_source_id: DB_IDS[key],
            page_size: 100,
            start_cursor: cursor,
          });
          count += next.results.length;
          cursor = next.has_more ? next.next_cursor : null;
          await delay();
        }

        status.databases[key].recordCount = count;
        await delay();
      } catch (err) {
        console.error(`[Notion sync] Status check for ${key}:`, err);
      }
    }

    status.connected = true;
  } catch (err) {
    console.error("[Notion sync] Status check error:", err);
  }

  return status;
}
