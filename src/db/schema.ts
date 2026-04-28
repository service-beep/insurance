import { sqliteTable, text, integer, real } from "drizzle-orm/sqlite-core";

// 單位（長照機構）
export const organizations = sqliteTable("organizations", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  address: text("address"),
  contactName: text("contact_name"),
  contactPhone: text("contact_phone"),
  contactLine: text("contact_line"),
  availableCredit: integer("available_credit").notNull().default(0),
  notes: text("notes"),
  createdAt: text("created_at").notNull(),
});

// 保戶 / 被保險人
export const insureds = sqliteTable("insureds", {
  id: text("id").primaryKey(),
  serialNo: integer("serial_no"),
  name: text("name").notNull(),
  idNumber: text("id_number").notNull(),
  birthday: text("birthday"),
  birthdayOriginal: text("birthday_original"), // 保留原始格式
  address: text("address"),
  phone: text("phone"),
  email: text("email"),
  storeOrderNo: text("store_order_no"), // 商店訂單編號
  hasInsuranceCert: integer("has_insurance_cert").notNull().default(0), // 加保證明單
  hasLine: integer("has_line").notNull().default(0), // 有無加 LINE
  organizationId: text("organization_id").references(() => organizations.id),
  status: text("status").notNull().default("待繳費"),
  // 狀態：待繳費 / 已繳費待交件 / 已交件待審核 / 待加保 / 已生效 / 已退保
  paymentConfirmedAt: text("payment_confirmed_at"),
  documentsUploadedAt: text("documents_uploaded_at"),
  uploadToken: text("upload_token"), // 專屬上傳連結的 token
  cloudLink: text("cloud_link"), // 雲端連結（Google Drive, Dropbox 等）
  notes: text("notes"),
  createdAt: text("created_at").notNull(),
});

// 證件檔案
export const documents = sqliteTable("documents", {
  id: text("id").primaryKey(),
  insuredId: text("insured_id").notNull().references(() => insureds.id),
  type: text("type").notNull(), // 身分證正面 / 身分證反面 / 居服員證
  filePath: text("file_path").notNull(),
  originalFilename: text("original_filename"),
  ocrResult: text("ocr_result"), // JSON string
  verified: integer("verified").notNull().default(0),
  verifiedBy: text("verified_by"),
  verifiedAt: text("verified_at"),
  uploadedAt: text("uploaded_at").notNull(),
});

// 保單紀錄（加保/退保）
export const policies = sqliteTable("policies", {
  id: text("id").primaryKey(),
  insuredId: text("insured_id").notNull().references(() => insureds.id),
  action: text("action").notNull(), // 加保 / 退保
  effectiveDate: text("effective_date").notNull(),
  expiryDate: text("expiry_date").notNull(),
  insuredDays: integer("insured_days").notNull(),
  premium: integer("premium").notNull(),
  refundType: text("refund_type"), // 退費 / 不退費保留額度（僅退保適用）
  batchId: text("batch_id").references(() => exportBatches.id),
  createdAt: text("created_at").notNull(),
  createdBy: text("created_by"),
});

// 匯出批次
export const exportBatches = sqliteTable("export_batches", {
  id: text("id").primaryKey(),
  type: text("type").notNull(), // 加保名冊 / 退保名冊
  exportDate: text("export_date").notNull(),
  filePath: text("file_path"),
  recordCount: integer("record_count").notNull().default(0),
  totalPremium: integer("total_premium").notNull().default(0),
  sentToFubon: integer("sent_to_fubon").notNull().default(0),
  sentAt: text("sent_at"),
  notes: text("notes"),
});

// 繳費紀錄
export const payments = sqliteTable("payments", {
  id: text("id").primaryKey(),
  insuredId: text("insured_id").references(() => insureds.id),
  payerName: text("payer_name"),
  amount: real("amount").notNull(),
  paymentDate: text("payment_date").notNull(),
  newebpayOrderNo: text("newebpay_order_no"),
  paymentMethod: text("payment_method"), // 信用卡 / 超商代碼繳費 / ATM轉帳
  matched: integer("matched").notNull().default(0),
  source: text("source").notNull().default("手動輸入"), // 手動輸入 / 藍新匯入 / API同步
  createdAt: text("created_at").notNull(),
});

// 單位額度異動紀錄
export const creditTransactions = sqliteTable("credit_transactions", {
  id: text("id").primaryKey(),
  organizationId: text("organization_id").notNull().references(() => organizations.id),
  policyId: text("policy_id").references(() => policies.id),
  type: text("type").notNull(), // 額度增加 / 額度扣抵
  amount: integer("amount").notNull(),
  balanceAfter: integer("balance_after").notNull(),
  notes: text("notes"),
  createdAt: text("created_at").notNull(),
});

// 單位資料異動紀錄（姓名、地址、聯絡人等欄位變更）
export const organizationChanges = sqliteTable("organization_changes", {
  id: text("id").primaryKey(),
  organizationId: text("organization_id").notNull().references(() => organizations.id),
  field: text("field").notNull(), // name / address / contact_name / contact_phone / contact_line / notes
  oldValue: text("old_value"),
  newValue: text("new_value"),
  changedBy: text("changed_by"),
  createdAt: text("created_at").notNull(),
});

// 結算紀錄
export const settlements = sqliteTable("settlements", {
  id: text("id").primaryKey(),
  policyYear: text("policy_year").notNull(), // e.g. "2026-2027"
  type: text("type").notNull(), // 頭款 / 尾款
  headCount: integer("head_count"),
  totalAddPremium: integer("total_add_premium").notNull().default(0),
  totalRefund: integer("total_refund").notNull().default(0),
  paidAmount: integer("paid_amount").notNull().default(0),
  balance: integer("balance").notNull().default(0),
  paymentDueDate: text("payment_due_date"),
  status: text("status").notNull().default("待處理"), // 待處理 / 已請款 / 已付款
  notes: text("notes"),
  createdAt: text("created_at").notNull(),
});
