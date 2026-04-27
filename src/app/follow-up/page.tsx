"use client"

import { useEffect, useState, useCallback } from "react"
import { Button } from "@/components/ui/button"
import { Badge } from "@/components/ui/badge"
import {
  Table, TableBody, TableCell, TableHead, TableHeader, TableRow,
} from "@/components/ui/table"
import { toast } from "sonner"
import { AlertTriangle, Clock, Send } from "lucide-react"

interface FollowUpItem {
  id: string
  name: string
  idNumber: string
  organizationName: string | null
  paymentConfirmedAt: string | null
  uploadToken: string | null
  daysSincePayment: number
}

function formatDate(iso: string | null) {
  if (!iso) return "-"
  return new Date(iso).toLocaleDateString("zh-TW")
}

function urgencyLevel(days: number): { label: string; color: string } {
  if (days >= 14) return { label: "急", color: "bg-red-600" }
  if (days >= 7) return { label: "中", color: "bg-orange-500" }
  return { label: "一般", color: "bg-blue-500" }
}

export default function FollowUpPage() {
  const [items, setItems] = useState<FollowUpItem[]>([])
  const [loading, setLoading] = useState(true)

  const fetchData = useCallback(async () => {
    try {
      const res = await fetch("/api/follow-up")
      if (!res.ok) throw new Error()
      setItems(await res.json())
    } catch {
      toast.error("無法載入催件清單")
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => { fetchData() }, [fetchData])

  const copyReminderText = async (item: FollowUpItem) => {
    const text = `${item.name} 您好，您的保險費已確認收到，再請您上傳身分證正反面及居服員證照片，以利完成加保作業。如有疑問歡迎聯繫我們，謝謝！`
    try {
      await navigator.clipboard.writeText(text)
      toast.success("催件訊息已複製，可直接貼到 LINE")
    } catch {
      toast.error("複製失敗")
    }
  }

  const stats = {
    total: items.length,
    urgent: items.filter(i => i.daysSincePayment >= 14).length,
    medium: items.filter(i => i.daysSincePayment >= 7 && i.daysSincePayment < 14).length,
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div>
        <h1 className="text-2xl font-bold tracking-tight">催件清單</h1>
        <p className="text-sm text-muted-foreground mt-1">
          已繳費但尚未上傳證件的保戶，共 {stats.total} 位
          {stats.urgent > 0 && <span className="text-red-600"> · 緊急 {stats.urgent} 位</span>}
          {stats.medium > 0 && <span className="text-orange-500"> · 中等 {stats.medium} 位</span>}
        </p>
      </div>

      {/* Summary Cards */}
      {items.length > 0 && (
        <div className="grid grid-cols-3 gap-4">
          <div className="rounded-lg border p-4 bg-red-50">
            <div className="flex items-center gap-2 mb-1">
              <AlertTriangle className="size-4 text-red-600" />
              <span className="text-sm font-medium text-red-700">超過14天</span>
            </div>
            <div className="text-2xl font-bold text-red-700">{stats.urgent}</div>
          </div>
          <div className="rounded-lg border p-4 bg-orange-50">
            <div className="flex items-center gap-2 mb-1">
              <Clock className="size-4 text-orange-600" />
              <span className="text-sm font-medium text-orange-700">7-14天</span>
            </div>
            <div className="text-2xl font-bold text-orange-700">{stats.medium}</div>
          </div>
          <div className="rounded-lg border p-4 bg-blue-50">
            <div className="flex items-center gap-2 mb-1">
              <Clock className="size-4 text-blue-600" />
              <span className="text-sm font-medium text-blue-700">7天以內</span>
            </div>
            <div className="text-2xl font-bold text-blue-700">
              {items.length - stats.urgent - stats.medium}
            </div>
          </div>
        </div>
      )}

      {/* Table */}
      {loading ? (
        <div className="py-12 text-center text-muted-foreground">載入中...</div>
      ) : items.length === 0 ? (
        <div className="py-12 text-center text-muted-foreground">
          <p className="text-lg font-medium">目前沒有需要催件的保戶</p>
          <p className="mt-1">所有已繳費的保戶都已上傳證件</p>
        </div>
      ) : (
        <div className="rounded-lg border bg-white">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>緊急程度</TableHead>
                <TableHead>姓名</TableHead>
                <TableHead>所屬單位</TableHead>
                <TableHead>繳費確認日</TableHead>
                <TableHead>等待天數</TableHead>
                <TableHead className="text-right">操作</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {items.map((item) => {
                const urgency = urgencyLevel(item.daysSincePayment)
                return (
                  <TableRow key={item.id} className={item.daysSincePayment >= 14 ? "bg-red-50/50" : ""}>
                    <TableCell>
                      <Badge className={urgency.color}>{urgency.label}</Badge>
                    </TableCell>
                    <TableCell className="font-medium">{item.name}</TableCell>
                    <TableCell>{item.organizationName || "個人保戶"}</TableCell>
                    <TableCell>{formatDate(item.paymentConfirmedAt)}</TableCell>
                    <TableCell>
                      <span className={item.daysSincePayment >= 14 ? "text-red-600 font-semibold" : ""}>
                        {item.daysSincePayment} 天
                      </span>
                    </TableCell>
                    <TableCell className="text-right">
                      <div className="flex justify-end gap-1">
                        <Button
                          size="sm"
                          onClick={() => copyReminderText(item)}
                        >
                          <Send className="size-3.5 mr-1" />
                          催件訊息
                        </Button>
                      </div>
                    </TableCell>
                  </TableRow>
                )
              })}
            </TableBody>
          </Table>
        </div>
      )}
    </div>
  )
}
