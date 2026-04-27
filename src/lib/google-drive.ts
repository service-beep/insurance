import { google, drive_v3 } from "googleapis";
import fs from "fs";
import path from "path";

const CONFIG_PATH = path.join(process.cwd(), "config", "google-service-account.json");
const SYNC_DATA_PATH = path.join(process.cwd(), "data", "drive-sync.json");
const DOCS_FOLDER_NAME = "證件";
const DB_BACKUP_FOLDER_NAME = "資料庫備份";

/**
 * Get the root folder ID — either from env var (shared folder) or create/find by name.
 */
async function getRootFolderId(drive: drive_v3.Drive): Promise<string> {
  // 優先使用環境變數指定的共享資料夾
  const envFolderId = process.env.GOOGLE_DRIVE_FOLDER_ID;
  if (envFolderId) {
    return envFolderId;
  }
  // Fallback: 自行建立根資料夾
  return ensureFolder(drive, "愛長照保險系統備份");
}

// --- Sync data persistence ---

interface SyncData {
  /** Maps local relative path -> Drive file ID */
  files: Record<string, { driveId: string; syncedAt: string }>;
  /** Maps folder name path -> Drive folder ID */
  folders: Record<string, string>;
  lastFullSync: string | null;
}

function loadSyncData(): SyncData {
  try {
    if (fs.existsSync(SYNC_DATA_PATH)) {
      return JSON.parse(fs.readFileSync(SYNC_DATA_PATH, "utf-8"));
    }
  } catch {
    // corrupted file, start fresh
  }
  return { files: {}, folders: {}, lastFullSync: null };
}

function saveSyncData(data: SyncData): void {
  fs.writeFileSync(SYNC_DATA_PATH, JSON.stringify(data, null, 2), "utf-8");
}

// --- Auth ---

export function isConfigured(): boolean {
  return fs.existsSync(CONFIG_PATH);
}

function initDriveClient(): drive_v3.Drive {
  if (!isConfigured()) {
    throw new Error("Google Drive 尚未設定 Service Account 金鑰");
  }
  const auth = new google.auth.GoogleAuth({
    keyFile: CONFIG_PATH,
    scopes: ["https://www.googleapis.com/auth/drive.file"],
  });
  return google.drive({ version: "v3", auth });
}

// --- Folder helpers ---

async function findFolder(
  drive: drive_v3.Drive,
  name: string,
  parentId?: string
): Promise<string | null> {
  let q = `name='${name}' and mimeType='application/vnd.google-apps.folder' and trashed=false`;
  if (parentId) {
    q += ` and '${parentId}' in parents`;
  }
  const res = await drive.files.list({ q, fields: "files(id,name)", pageSize: 1 });
  return res.data.files?.[0]?.id ?? null;
}

async function ensureFolder(
  drive: drive_v3.Drive,
  name: string,
  parentId?: string
): Promise<string> {
  const syncData = loadSyncData();
  const cacheKey = parentId ? `${parentId}/${name}` : name;

  // Check cache first
  if (syncData.folders[cacheKey]) {
    // Verify it still exists
    try {
      await drive.files.get({ fileId: syncData.folders[cacheKey], fields: "id" });
      return syncData.folders[cacheKey];
    } catch {
      // folder was deleted, recreate
      delete syncData.folders[cacheKey];
    }
  }

  // Search on Drive
  const existingId = await findFolder(drive, name, parentId);
  if (existingId) {
    syncData.folders[cacheKey] = existingId;
    saveSyncData(syncData);
    return existingId;
  }

  // Create
  const requestBody: drive_v3.Schema$File = {
    name,
    mimeType: "application/vnd.google-apps.folder",
  };
  if (parentId) {
    requestBody.parents = [parentId];
  }
  const res = await drive.files.create({
    requestBody,
    fields: "id",
  });
  const newId = res.data.id!;
  syncData.folders[cacheKey] = newId;
  saveSyncData(syncData);
  return newId;
}

// --- Upload ---

async function uploadFile(
  drive: drive_v3.Drive,
  localPath: string,
  fileName: string,
  folderId: string
): Promise<string> {
  const media = {
    body: fs.createReadStream(localPath),
  };

  const res = await drive.files.create({
    requestBody: {
      name: fileName,
      parents: [folderId],
    },
    media,
    fields: "id",
  });

  return res.data.id!;
}

// --- Public API ---

const TYPE_MAP: Record<string, string> = {
  "身分證正面": "身分證正面",
  "身分證反面": "身分證反面",
  "居服員證": "居服員證",
};

function buildDriveFileName(docType: string, localFilePath: string): string {
  const ext = path.extname(localFilePath);
  const now = new Date();
  const dateStr = now.toISOString().slice(0, 10).replace(/-/g, "");
  const label = TYPE_MAP[docType] || docType;
  return `${label}_${dateStr}${ext}`;
}

/**
 * Sync a single document to Google Drive.
 * Returns the Drive file ID.
 */
export async function syncDocument(
  insuredId: string,
  insuredName: string,
  idNumber: string,
  docType: string,
  localFilePath: string
): Promise<string> {
  const syncData = loadSyncData();
  const relPath = localFilePath.startsWith("uploads/")
    ? localFilePath
    : path.relative(process.cwd(), localFilePath);

  // Skip if already synced
  if (syncData.files[relPath]) {
    return syncData.files[relPath].driveId;
  }

  const absPath = path.isAbsolute(localFilePath)
    ? localFilePath
    : path.join(process.cwd(), localFilePath);

  if (!fs.existsSync(absPath)) {
    throw new Error(`檔案不存在: ${absPath}`);
  }

  const drive = initDriveClient();

  // Build folder structure: (共享資料夾) / 證件 / 王小明_A123456789
  const rootId = await getRootFolderId(drive);
  const docsId = await ensureFolder(drive, DOCS_FOLDER_NAME, rootId);
  const personFolderName = `${insuredName}_${idNumber}`;
  const personId = await ensureFolder(drive, personFolderName, docsId);

  // Upload
  const driveFileName = buildDriveFileName(docType, absPath);
  const driveFileId = await uploadFile(drive, absPath, driveFileName, personId);

  // Record
  syncData.files[relPath] = {
    driveId: driveFileId,
    syncedAt: new Date().toISOString(),
  };
  saveSyncData(syncData);

  return driveFileId;
}

/**
 * Upload the database file to Drive's 資料庫備份 folder.
 */
export async function backupDatabase(): Promise<string> {
  const dbPath = path.join(process.cwd(), "data", "insurance.db");
  if (!fs.existsSync(dbPath)) {
    throw new Error("資料庫檔案不存在");
  }

  const drive = initDriveClient();
  const rootId = await getRootFolderId(drive);
  const backupFolderId = await ensureFolder(drive, DB_BACKUP_FOLDER_NAME, rootId);

  const now = new Date();
  const ts = now.toISOString().replace(/[-:T]/g, "").slice(0, 15).replace(
    /^(\d{8})(\d{6}).*$/,
    "$1_$2"
  );
  const fileName = `insurance_${ts}.db`;

  const driveId = await uploadFile(drive, dbPath, fileName, backupFolderId);
  return driveId;
}

/**
 * Sync all documents currently in the database.
 * Returns { synced, skipped, failed, errors }.
 */
export async function syncAllDocuments(): Promise<{
  synced: number;
  skipped: number;
  failed: number;
  errors: string[];
}> {
  // Dynamic import to avoid circular dependency
  const { db, schema } = await import("@/db");
  const { eq } = await import("drizzle-orm");

  const docs = await db
    .select({
      id: schema.documents.id,
      insuredId: schema.documents.insuredId,
      type: schema.documents.type,
      filePath: schema.documents.filePath,
    })
    .from(schema.documents);

  // Pre-fetch insured info
  const insuredCache: Record<string, { name: string; idNumber: string }> = {};

  let synced = 0;
  let skipped = 0;
  let failed = 0;
  const errors: string[] = [];

  const syncData = loadSyncData();

  for (const doc of docs) {
    // Already synced?
    if (syncData.files[doc.filePath]) {
      skipped++;
      continue;
    }

    // Get insured info
    if (!insuredCache[doc.insuredId]) {
      const insured = await db
        .select({ name: schema.insureds.name, idNumber: schema.insureds.idNumber })
        .from(schema.insureds)
        .where(eq(schema.insureds.id, doc.insuredId))
        .then(rows => rows[0]);
      if (insured) {
        insuredCache[doc.insuredId] = insured;
      }
    }

    const info = insuredCache[doc.insuredId];
    if (!info) {
      errors.push(`找不到保戶: ${doc.insuredId}`);
      failed++;
      continue;
    }

    try {
      await syncDocument(doc.insuredId, info.name, info.idNumber, doc.type, doc.filePath);
      synced++;
    } catch (err) {
      failed++;
      errors.push(`${info.name} - ${doc.type}: ${String(err)}`);
    }
  }

  // Update last full sync time
  const updatedSyncData = loadSyncData();
  updatedSyncData.lastFullSync = new Date().toISOString();
  saveSyncData(updatedSyncData);

  return { synced, skipped, failed, errors };
}

/**
 * Get backup status information.
 */
export function getBackupStatus(): {
  configured: boolean;
  totalSynced: number;
  lastFullSync: string | null;
} {
  const configured = isConfigured();
  if (!configured) {
    return { configured: false, totalSynced: 0, lastFullSync: null };
  }

  const syncData = loadSyncData();
  return {
    configured: true,
    totalSynced: Object.keys(syncData.files).length,
    lastFullSync: syncData.lastFullSync,
  };
}
