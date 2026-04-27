"use client"

import { useEffect, useState, useCallback } from "react"
import { Button } from "@/components/ui/button"
import { toast } from "sonner"
import {
  Cloud, RefreshCw, CheckCircle2, XCircle, Loader2,
} from "lucide-react"

interface NotionSyncStatus {
  connected: boolean
  tokenSet: boolean
  databases: Record<string, { name: string; databaseId: string; recordCount: number }>
  lastChecked: string
}

interface NotionSyncResult {
  synced: number
  created: number
  updated: number
  errors: number
  tables: Array<{ table: string; total: number; created: number; updated: number; errors: number }>
}

export default function BackupPage() {
  const [notionStatus, setNotionStatus] = useState<NotionSyncStatus | null>(null)
  const [notionLoading, setNotionLoading] = useState(true)
  const [notionSyncing, setNotionSyncing] = useState(false)
  const [notionResult, setNotionResult] = useState<NotionSyncResult | null>(null)

  const fetchNotionStatus = useCallback(async () => {
    try {
      const res = await fetch("/api/sync/notion")
      if (res.ok) setNotionStatus(await res.json())
    } catch { /* ignore */ } finally {
      setNotionLoading(false)
    }
  }, [])

  useEffect(() => { fetchNotionStatus() }, [fetchNotionStatus])

  const handleNotionSync = async () => {
    setNotionSyncing(true)
    setNotionResult(null)
    try {
      const res = await fetch("/api/sync/notion", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({}),
      })
      const result = await res.json()
      if (!res.ok) {
        toast.error(result.error || "Notion 同步失敗")
        return
      }
      setNotionResult(result)
      toast.success(
        `同步完成：新增 ${result.created} 筆，更新 ${result.updated} 筆`
      )
      fetchNotionStatus()
    } catch {
      toast.error("Notion 同步時發生錯誤")
    } finally {
      setNotionSyncing(false)
    }
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div>
        <h1 className="text-2xl font-bold tracking-tight">系統備份</h1>
        <p className="text-sm text-muted-foreground mt-1">
          將系統資料同步至 Notion 雲端備份
        </p>
      </div>

      {/* Notion Cloud Sync */}
      <div className="rounded-xl border border-border bg-white p-6 shadow-sm space-y-5">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Cloud className="size-5 text-purple-500" />
            <h2 className="text-base font-semibold">Notion 雲端同步</h2>
          </div>
          <Button
            onClick={handleNotionSync}
            disabled={!notionStatus?.tokenSet || notionSyncing}
          >
            {notionSyncing ? (
              <Loader2 className="size-4 mr-2 animate-spin" />
            ) : (
              <RefreshCw className="size-4 mr-2" />
            )}
            {notionSyncing ? "同步中..." : "完整同步"}
          </Button>
        </div>

        <p className="text-sm text-muted-foreground">
          保戶、保單、繳費、結算紀錄即時同步至 Notion 資料庫，每次新增或修改資料時也會自動同步。
        </p>

        {/* Connection Status */}
        <div className="flex items-center gap-2">
          {notionLoading ? (
            <Loader2 className="size-4 animate-spin text-muted-foreground" />
          ) : notionStatus?.connected ? (
            <span className="relative flex size-3">
              <span className="absolute inline-flex size-full animate-ping rounded-full bg-green-400 opacity-75" />
              <span className="relative inline-flex size-3 rounded-full bg-green-500" />
            </span>
          ) : (
            <span className="relative inline-flex size-3 rounded-full bg-red-500" />
          )}
          <span className="text-sm font-medium">
            {notionLoading
              ? "檢查連線中..."
              : notionStatus?.connected
                ? "已連線"
                : notionStatus?.tokenSet
                  ? "Token 已設定但連線失敗"
                  : "尚未設定 NOTION_TOKEN"}
          </span>
        </div>

        {/* Database Stats */}
        {notionStatus?.connected && (
          <div className="grid gap-4 sm:grid-cols-4">
            {(["insureds", "policies", "payments", "settlements"] as const).map((key) => {
              const db = notionStatus.databases[key]
              const labels: Record<string, string> = {
                insureds: "保戶名冊",
                policies: "保單紀錄",
                payments: "繳費紀錄",
                settlements: "結算紀錄",
              }
              return (
                <div key={key} className="rounded-lg border p-4">
                  <p className="text-xs text-muted-foreground">{labels[key] || db?.name}</p>
                  <p className="mt-1 text-2xl font-semibold">
                    {db?.recordCount ?? 0}
                    <span className="text-sm font-normal text-muted-foreground"> 筆</span>
                  </p>
                </div>
              )
            })}
          </div>
        )}

        {/* Sync Result */}
        {notionResult && (
          <div className="rounded-lg border border-green-200 bg-green-50 p-4">
            <div className="flex items-start gap-3">
              <CheckCircle2 className="mt-0.5 size-5 shrink-0 text-green-500" />
              <div className="text-sm space-y-1">
                <p className="font-medium text-green-800">
                  同步完成：新增 {notionResult.created} 筆，更新 {notionResult.updated} 筆
                  {notionResult.errors > 0 && `，錯誤 ${notionResult.errors} 筆`}
                </p>
                <div className="text-green-700">
                  {notionResult.tables.map((t) => (
                    <p key={t.table}>
                      {t.table}：共 {t.total} 筆（新增 {t.created} / 更新 {t.updated}
                      {t.errors > 0 ? ` / 錯誤 ${t.errors}` : ""}）
                    </p>
                  ))}
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Not configured hint */}
        {!notionLoading && !notionStatus?.tokenSet && (
          <div className="rounded-lg border border-amber-200 bg-amber-50 p-4">
            <div className="flex items-start gap-3">
              <XCircle className="mt-0.5 size-5 shrink-0 text-amber-500" />
              <div className="text-sm">
                <p className="font-medium text-amber-800">尚未設定 Notion API Token</p>
                <p className="mt-1 text-amber-700">
                  請在{" "}
                  <code className="mx-1 rounded bg-amber-100 px-1 py-0.5 text-xs">.env.local</code>
                  {" "}中加入{" "}
                  <code className="mx-1 rounded bg-amber-100 px-1 py-0.5 text-xs">NOTION_TOKEN=your_token_here</code>
                  ，Token 可從{" "}
                  <a
                    href="https://www.notion.so/my-integrations"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="underline text-amber-800"
                  >
                    Notion Integrations
                  </a>
                  {" "}取得
                </p>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  )
}
