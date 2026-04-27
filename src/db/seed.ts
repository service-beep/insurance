import Database from "better-sqlite3";
import { drizzle } from "drizzle-orm/better-sqlite3";
import { organizations, insureds } from "./schema";
import { v4 as uuidv4 } from "uuid";
import path from "path";
import fs from "fs";

const dataDir = path.join(process.cwd(), "data");
if (!fs.existsSync(dataDir)) {
  fs.mkdirSync(dataDir, { recursive: true });
}

const dbPath = path.join(dataDir, "insurance.db");
const sqlite = new Database(dbPath);
sqlite.pragma("journal_mode = WAL");
sqlite.pragma("foreign_keys = ON");

const db = drizzle(sqlite);

// Create tables
sqlite.exec(`
  CREATE TABLE IF NOT EXISTS organizations (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    address TEXT,
    contact_name TEXT,
    contact_phone TEXT,
    contact_line TEXT,
    available_credit INTEGER NOT NULL DEFAULT 0,
    notes TEXT,
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS insureds (
    id TEXT PRIMARY KEY,
    serial_no INTEGER,
    name TEXT NOT NULL,
    id_number TEXT NOT NULL,
    birthday TEXT,
    birthday_original TEXT,
    address TEXT,
    organization_id TEXT REFERENCES organizations(id),
    status TEXT NOT NULL DEFAULT '待繳費',
    payment_confirmed_at TEXT,
    documents_uploaded_at TEXT,
    upload_token TEXT,
    cloud_link TEXT,
    notes TEXT,
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS documents (
    id TEXT PRIMARY KEY,
    insured_id TEXT NOT NULL REFERENCES insureds(id),
    type TEXT NOT NULL,
    file_path TEXT NOT NULL,
    original_filename TEXT,
    ocr_result TEXT,
    verified INTEGER NOT NULL DEFAULT 0,
    verified_by TEXT,
    verified_at TEXT,
    uploaded_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS policies (
    id TEXT PRIMARY KEY,
    insured_id TEXT NOT NULL REFERENCES insureds(id),
    action TEXT NOT NULL,
    effective_date TEXT NOT NULL,
    expiry_date TEXT NOT NULL,
    insured_days INTEGER NOT NULL,
    premium INTEGER NOT NULL,
    refund_type TEXT,
    batch_id TEXT REFERENCES export_batches(id),
    created_at TEXT NOT NULL,
    created_by TEXT
  );

  CREATE TABLE IF NOT EXISTS export_batches (
    id TEXT PRIMARY KEY,
    type TEXT NOT NULL,
    export_date TEXT NOT NULL,
    file_path TEXT,
    record_count INTEGER NOT NULL DEFAULT 0,
    total_premium INTEGER NOT NULL DEFAULT 0,
    sent_to_fubon INTEGER NOT NULL DEFAULT 0,
    sent_at TEXT,
    notes TEXT
  );

  CREATE TABLE IF NOT EXISTS payments (
    id TEXT PRIMARY KEY,
    insured_id TEXT REFERENCES insureds(id),
    payer_name TEXT,
    amount REAL NOT NULL,
    payment_date TEXT NOT NULL,
    newebpay_order_no TEXT,
    payment_method TEXT,
    matched INTEGER NOT NULL DEFAULT 0,
    source TEXT NOT NULL DEFAULT '手動輸入',
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS credit_transactions (
    id TEXT PRIMARY KEY,
    organization_id TEXT NOT NULL REFERENCES organizations(id),
    policy_id TEXT REFERENCES policies(id),
    type TEXT NOT NULL,
    amount INTEGER NOT NULL,
    balance_after INTEGER NOT NULL,
    notes TEXT,
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS settlements (
    id TEXT PRIMARY KEY,
    policy_year TEXT NOT NULL,
    type TEXT NOT NULL,
    head_count INTEGER,
    total_add_premium INTEGER NOT NULL DEFAULT 0,
    total_refund INTEGER NOT NULL DEFAULT 0,
    paid_amount INTEGER NOT NULL DEFAULT 0,
    balance INTEGER NOT NULL DEFAULT 0,
    payment_due_date TEXT,
    status TEXT NOT NULL DEFAULT '待處理',
    notes TEXT,
    created_at TEXT NOT NULL
  );
`);

// Seed organizations
const now = new Date().toISOString();
const orgs = [
  { name: "樂天居家", count: 27 },
  { name: "宥心居家", count: 34 },
  { name: "愛立康", count: 17 },
  { name: "上安居家", count: 12 },
  { name: "禾倉居家", count: 10 },
  { name: "雙連基金會", count: 35 },
  { name: "有本坊股份有限公司", count: 43 },
];

// Check if already seeded
const existing = sqlite.prepare("SELECT COUNT(*) as count FROM organizations").get() as { count: number };
if (existing.count === 0) {
  for (const org of orgs) {
    db.insert(organizations).values({
      id: uuidv4(),
      name: org.name,
      notes: `預設人數：${org.count} 人`,
      createdAt: now,
    }).run();
  }
  console.log(`✅ 已建立 ${orgs.length} 個單位`);
} else {
  console.log(`ℹ️ 單位資料已存在，跳過 seed`);
}

console.log("✅ 資料庫初始化完成");
sqlite.close();
