import fs from "fs"
import path from "path"

const PROJECT_ROOT = process.cwd()
const BACKUP_DIR = path.join(PROJECT_ROOT, "backups")
const DB_PATH = path.join(PROJECT_ROOT, "data", "insurance.db")
const UPLOADS_DIR = path.join(PROJECT_ROOT, "uploads")
const DEFAULT_KEEP_DAYS = 30

interface BackupManifest {
  timestamp: string
  dbSize: number
  uploadsSize: number
  uploadsCount: number
  version: string
}

interface BackupInfo {
  name: string
  timestamp: string
  dbSize: number
  uploadsSize: number
  uploadsCount: number
  totalSize: number
}

interface BackupStats {
  totalCount: number
  totalSize: number
  lastBackupTime: string | null
  dbSize: number
}

function ensureBackupDir() {
  if (!fs.existsSync(BACKUP_DIR)) {
    fs.mkdirSync(BACKUP_DIR, { recursive: true })
  }
}

function formatTimestamp(date: Date): string {
  const y = date.getFullYear()
  const m = String(date.getMonth() + 1).padStart(2, "0")
  const d = String(date.getDate()).padStart(2, "0")
  const h = String(date.getHours()).padStart(2, "0")
  const min = String(date.getMinutes()).padStart(2, "0")
  const s = String(date.getSeconds()).padStart(2, "0")
  return `${y}${m}${d}_${h}${min}${s}`
}

function getDirSize(dirPath: string): number {
  if (!fs.existsSync(dirPath)) return 0
  let total = 0
  const entries = fs.readdirSync(dirPath, { withFileTypes: true })
  for (const entry of entries) {
    const fullPath = path.join(dirPath, entry.name)
    if (entry.isDirectory()) {
      total += getDirSize(fullPath)
    } else {
      total += fs.statSync(fullPath).size
    }
  }
  return total
}

function countFiles(dirPath: string): number {
  if (!fs.existsSync(dirPath)) return 0
  let count = 0
  const entries = fs.readdirSync(dirPath, { withFileTypes: true })
  for (const entry of entries) {
    const fullPath = path.join(dirPath, entry.name)
    if (entry.isDirectory()) {
      count += countFiles(fullPath)
    } else {
      count++
    }
  }
  return count
}

export function formatFileSize(bytes: number): string {
  if (bytes === 0) return "0 B"
  const units = ["B", "KB", "MB", "GB"]
  const k = 1024
  const i = Math.floor(Math.log(bytes) / Math.log(k))
  const size = bytes / Math.pow(k, i)
  return `${size.toFixed(i === 0 ? 0 : 1)} ${units[i]}`
}

export function performBackup(): BackupInfo {
  ensureBackupDir()

  const now = new Date()
  const backupName = `backup_${formatTimestamp(now)}`
  const backupPath = path.join(BACKUP_DIR, backupName)

  fs.mkdirSync(backupPath, { recursive: true })

  // Copy database file
  let dbSize = 0
  if (fs.existsSync(DB_PATH)) {
    fs.copyFileSync(DB_PATH, path.join(backupPath, "insurance.db"))
    dbSize = fs.statSync(DB_PATH).size
  }

  // Copy WAL and SHM files if they exist
  const walPath = DB_PATH + "-wal"
  const shmPath = DB_PATH + "-shm"
  if (fs.existsSync(walPath)) {
    fs.copyFileSync(walPath, path.join(backupPath, "insurance.db-wal"))
    dbSize += fs.statSync(walPath).size
  }
  if (fs.existsSync(shmPath)) {
    fs.copyFileSync(shmPath, path.join(backupPath, "insurance.db-shm"))
    dbSize += fs.statSync(shmPath).size
  }

  // Copy uploads directory
  let uploadsSize = 0
  let uploadsCount = 0
  if (fs.existsSync(UPLOADS_DIR)) {
    const destUploads = path.join(backupPath, "uploads")
    fs.cpSync(UPLOADS_DIR, destUploads, { recursive: true })
    uploadsSize = getDirSize(destUploads)
    uploadsCount = countFiles(destUploads)
  }

  // Write manifest
  const manifest: BackupManifest = {
    timestamp: now.toISOString(),
    dbSize,
    uploadsSize,
    uploadsCount,
    version: "1.0",
  }
  fs.writeFileSync(
    path.join(backupPath, "manifest.json"),
    JSON.stringify(manifest, null, 2),
  )

  // Auto-clean old backups
  cleanOldBackups(DEFAULT_KEEP_DAYS)

  return {
    name: backupName,
    timestamp: now.toISOString(),
    dbSize,
    uploadsSize,
    uploadsCount,
    totalSize: dbSize + uploadsSize,
  }
}

export function listBackups(): BackupInfo[] {
  ensureBackupDir()

  const entries = fs.readdirSync(BACKUP_DIR, { withFileTypes: true })
  const backups: BackupInfo[] = []

  for (const entry of entries) {
    if (!entry.isDirectory() || !entry.name.startsWith("backup_")) continue
    const manifestPath = path.join(BACKUP_DIR, entry.name, "manifest.json")
    if (!fs.existsSync(manifestPath)) continue

    try {
      const manifest: BackupManifest = JSON.parse(
        fs.readFileSync(manifestPath, "utf-8"),
      )
      backups.push({
        name: entry.name,
        timestamp: manifest.timestamp,
        dbSize: manifest.dbSize,
        uploadsSize: manifest.uploadsSize,
        uploadsCount: manifest.uploadsCount,
        totalSize: manifest.dbSize + manifest.uploadsSize,
      })
    } catch {
      // Skip malformed manifests
    }
  }

  // Sort by timestamp descending (newest first)
  backups.sort(
    (a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime(),
  )

  return backups
}

export function cleanOldBackups(keepDays: number = DEFAULT_KEEP_DAYS): number {
  const backups = listBackups()
  const cutoff = Date.now() - keepDays * 24 * 60 * 60 * 1000
  let removed = 0

  for (const backup of backups) {
    if (new Date(backup.timestamp).getTime() < cutoff) {
      const backupPath = path.join(BACKUP_DIR, backup.name)
      fs.rmSync(backupPath, { recursive: true, force: true })
      removed++
    }
  }

  return removed
}

export function deleteBackup(backupName: string): boolean {
  const backupPath = path.join(BACKUP_DIR, backupName)
  if (
    !fs.existsSync(backupPath) ||
    !backupName.startsWith("backup_") ||
    backupName.includes("..")
  ) {
    return false
  }
  fs.rmSync(backupPath, { recursive: true, force: true })
  return true
}

export function getBackupStats(): BackupStats {
  const backups = listBackups()
  const totalSize = backups.reduce((sum, b) => sum + b.totalSize, 0)
  const lastBackupTime = backups.length > 0 ? backups[0].timestamp : null

  let dbSize = 0
  if (fs.existsSync(DB_PATH)) {
    dbSize = fs.statSync(DB_PATH).size
  }

  return {
    totalCount: backups.length,
    totalSize,
    lastBackupTime,
    dbSize,
  }
}
