/**
 * 匯入 2026 年度加保清冊
 * 用法: npx tsx scripts/import-roster.ts
 */

import Database from "better-sqlite3";
import ExcelJS from "exceljs";
import { v4 as uuidv4 } from "uuid";
import path from "path";
import fs from "fs";

// ── DB setup ──
const dataDir = path.join(process.cwd(), "data");
if (!fs.existsSync(dataDir)) fs.mkdirSync(dataDir, { recursive: true });

const dbPath = path.join(dataDir, "insurance.db");
const sqlite = new Database(dbPath);
sqlite.pragma("journal_mode = WAL");
sqlite.pragma("foreign_keys = ON");

// ── Birthday parser (same logic as src/lib/birthday.ts) ──
function parseBirthday(raw: string): string | null {
  if (!raw) return null;
  const cleaned = raw.trim();
  const dotMatch = cleaned.match(/^0?(\d{2,3})\.(\d{2})\.(\d{2})$/);
  if (dotMatch) {
    const year = parseInt(dotMatch[1]) + 1911;
    return `${year}-${dotMatch[2]}-${dotMatch[3]}`;
  }
  const slashMatch = cleaned.match(/^0?(\d{2,3})\/(\d{1,2})\/(\d{1,2})$/);
  if (slashMatch) {
    const year = parseInt(slashMatch[1]) + 1911;
    return `${year}-${slashMatch[2].padStart(2, "0")}-${slashMatch[3].padStart(2, "0")}`;
  }
  if (/^\d{7}$/.test(cleaned) && cleaned.startsWith("0")) {
    const year = parseInt(cleaned.slice(0, 3)) + 1911;
    return `${year}-${cleaned.slice(3, 5)}-${cleaned.slice(5, 7)}`;
  }
  if (/^\d{6}$/.test(cleaned)) {
    const year = parseInt(cleaned.slice(0, 2)) + 1911;
    return `${year}-${cleaned.slice(2, 4)}-${cleaned.slice(4, 6)}`;
  }
  const adMatch = cleaned.match(/^(\d{4})[-/](\d{2})[-/](\d{2})$/);
  if (adMatch) return `${adMatch[1]}-${adMatch[2]}-${adMatch[3]}`;
  return null;
}

// ── Extract org name from address parentheses ──
function extractOrg(address: string): string | null {
  const match = address.match(/[（(]([^）)]+)[）)]/);
  return match ? match[1] : null;
}

// ── Strip org name from address for clean storage ──
function cleanAddress(address: string): string {
  return address
    .replace(/^\d{3}/, "") // remove zip code
    .replace(/[（(][^）)]+[）)]/, "") // remove org in parentheses
    .trim();
}

// ── Format date from Excel ──
function formatDate(val: unknown): string | null {
  if (!val) return null;
  if (val instanceof Date) {
    return val.toISOString().split("T")[0];
  }
  const s = String(val);
  const m = s.match(/(\d{4})-(\d{2})-(\d{2})/);
  if (m) return `${m[1]}-${m[2]}-${m[3]}`;
  return null;
}

// ── Get cell result (handles formula cells) ──
function getCellValue(cell: ExcelJS.Cell): unknown {
  const v = cell.value;
  if (v && typeof v === "object" && "result" in v) {
    return (v as { result: unknown }).result;
  }
  return v;
}

async function main() {
  const filePath = "/Users/ning/Downloads/愛長照_投保清冊_2026新年度加保清冊 加退保0320.xlsx";
  if (!fs.existsSync(filePath)) {
    console.error("❌ 找不到檔案:", filePath);
    process.exit(1);
  }

  const wb = new ExcelJS.Workbook();
  await (wb.xlsx as any).load(fs.readFileSync(filePath));
  const ws = wb.worksheets[0];

  // ── Step 1: Clear existing data (disable FK to avoid order issues) ──
  console.log("🗑️  清除現有資料...");
  sqlite.pragma("foreign_keys = OFF");
  sqlite.exec("DELETE FROM policies");
  sqlite.exec("DELETE FROM payments");
  sqlite.exec("DELETE FROM documents");
  sqlite.exec("DELETE FROM credit_transactions");
  sqlite.exec("DELETE FROM settlements");
  sqlite.exec("DELETE FROM export_batches");
  sqlite.exec("DELETE FROM insureds");
  sqlite.exec("DELETE FROM organizations");
  sqlite.pragma("foreign_keys = ON");

  // ── Step 2: Collect and create organizations ──
  const orgMap = new Map<string, string>(); // orgName → orgId
  const now = new Date().toISOString();

  for (let i = 2; i <= ws.rowCount; i++) {
    const row = ws.getRow(i);
    const idNumber = String(row.getCell(4).value || "").trim();
    if (!idNumber || idNumber.length < 10) continue;
    const addr = String(row.getCell(6).value || "");
    const orgName = extractOrg(addr);
    if (orgName && !orgMap.has(orgName)) {
      const orgId = uuidv4();
      orgMap.set(orgName, orgId);
    }
  }

  const insertOrg = sqlite.prepare(
    "INSERT INTO organizations (id, name, created_at) VALUES (?, ?, ?)"
  );
  for (const [name, id] of orgMap) {
    insertOrg.run(id, name, now);
  }
  console.log(`✅ 建立 ${orgMap.size} 個單位：${[...orgMap.keys()].join("、")}`);

  // ── Step 3: Import insureds and policies ──
  const insertInsured = sqlite.prepare(`
    INSERT OR IGNORE INTO insureds (id, serial_no, name, id_number, birthday, birthday_original, address, organization_id, status, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  const insertPolicy = sqlite.prepare(`
    INSERT INTO policies (id, insured_id, action, effective_date, expiry_date, insured_days, premium, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  `);

  // Track unique insureds by idNumber (some may appear in both 加保 and 退保)
  const insuredMap = new Map<string, string>(); // idNumber → insuredId

  let addCount = 0, cancelCount = 0, insuredCount = 0;
  const orgCounts = new Map<string, number>();

  for (let i = 2; i <= ws.rowCount; i++) {
    const row = ws.getRow(i);
    const action = String(row.getCell(1).value || "").trim();
    if (action !== "加保" && action !== "退保") continue;

    const serialNo = Number(row.getCell(2).value) || null;
    const name = String(row.getCell(3).value || "").trim();
    const idNumber = String(row.getCell(4).value || "").trim();
    if (!idNumber || idNumber.length < 10) continue;

    const birthdayRaw = String(row.getCell(5).value || "").trim();
    const birthday = parseBirthday(birthdayRaw);
    const addrRaw = String(row.getCell(6).value || "");
    const orgName = extractOrg(addrRaw);
    const address = cleanAddress(addrRaw);
    const orgId = orgName ? orgMap.get(orgName) || null : null;

    const effectiveDate = formatDate(row.getCell(7).value);
    const expiryDate = formatDate(row.getCell(8).value);
    const days = Number(getCellValue(row.getCell(9))) || 365;
    const premium = Number(getCellValue(row.getCell(10))) || Math.round((days / 365) * 1200);

    if (!effectiveDate || !expiryDate) continue;

    // Create insured if not exists
    let insuredId = insuredMap.get(idNumber);
    if (!insuredId) {
      insuredId = uuidv4();
      insuredMap.set(idNumber, insuredId);

      const status = action === "退保" ? "已退保" : "已生效";
      insertInsured.run(
        insuredId, serialNo, name, idNumber,
        birthday, birthdayRaw, address,
        orgId, status, now
      );
      insuredCount++;

      if (orgName) {
        orgCounts.set(orgName, (orgCounts.get(orgName) || 0) + 1);
      }
    }

    // Create policy
    insertPolicy.run(
      uuidv4(), insuredId, action === "退保" ? "退保" : "加保",
      effectiveDate, expiryDate, days, premium, now
    );

    if (action === "加保") addCount++;
    else cancelCount++;
  }

  // ── Step 4: Update org insured counts (for display) ──
  // Update status for insureds that have both 加保 and 退保 (退保 takes precedence if last action)
  const insuredsWithCancel = sqlite.prepare(`
    SELECT DISTINCT insured_id FROM policies WHERE action = '退保'
  `).all() as { insured_id: string }[];

  for (const row of insuredsWithCancel) {
    sqlite.prepare("UPDATE insureds SET status = '已退保' WHERE id = ?").run(row.insured_id);
  }

  // ── Summary ──
  console.log(`\n📊 匯入結果：`);
  console.log(`   保戶：${insuredCount} 位`);
  console.log(`   加保紀錄：${addCount} 筆`);
  console.log(`   退保紀錄：${cancelCount} 筆`);
  console.log(`\n📋 各單位人數：`);
  for (const [org, count] of [...orgCounts.entries()].sort((a, b) => b[1] - a[1])) {
    console.log(`   ${org}：${count} 人`);
  }

  sqlite.close();
  console.log("\n✅ 匯入完成！");
}

main().catch(console.error);
