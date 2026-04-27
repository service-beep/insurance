import { NextResponse } from "next/server"
import {
  performBackup,
  listBackups,
  getBackupStats,
  deleteBackup,
  formatFileSize,
} from "@/lib/backup"

// GET /api/backup - return backup stats and list of recent backups
export async function GET() {
  try {
    const stats = getBackupStats()
    const backups = listBackups()

    return NextResponse.json({
      stats: {
        ...stats,
        totalSizeFormatted: formatFileSize(stats.totalSize),
        dbSizeFormatted: formatFileSize(stats.dbSize),
      },
      backups: backups.map((b) => ({
        ...b,
        dbSizeFormatted: formatFileSize(b.dbSize),
        uploadsSizeFormatted: formatFileSize(b.uploadsSize),
        totalSizeFormatted: formatFileSize(b.totalSize),
      })),
    })
  } catch (error) {
    return NextResponse.json(
      { error: "取得備份資訊失敗", detail: String(error) },
      { status: 500 },
    )
  }
}

// POST /api/backup - trigger a manual backup
export async function POST() {
  try {
    const result = performBackup()
    return NextResponse.json({
      success: true,
      backup: {
        ...result,
        dbSizeFormatted: formatFileSize(result.dbSize),
        uploadsSizeFormatted: formatFileSize(result.uploadsSize),
        totalSizeFormatted: formatFileSize(result.totalSize),
      },
    })
  } catch (error) {
    return NextResponse.json(
      { error: "備份失敗", detail: String(error) },
      { status: 500 },
    )
  }
}

// DELETE /api/backup - delete a specific backup
export async function DELETE(request: Request) {
  try {
    const body = await request.json()
    const { backupName } = body as { backupName: string }

    if (!backupName) {
      return NextResponse.json(
        { error: "請提供備份名稱" },
        { status: 400 },
      )
    }

    const deleted = deleteBackup(backupName)
    if (!deleted) {
      return NextResponse.json(
        { error: "找不到該備份或名稱無效" },
        { status: 404 },
      )
    }

    return NextResponse.json({ success: true })
  } catch (error) {
    return NextResponse.json(
      { error: "刪除備份失敗", detail: String(error) },
      { status: 500 },
    )
  }
}
