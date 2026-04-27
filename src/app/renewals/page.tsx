"use client"

import { useEffect, useState, useCallback } from "react"
import { Button } from "@/components/ui/button"
import { Badge } from "@/components/ui/badge"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import {
  Table, TableBody, TableCell, TableHead, TableHeader, TableRow,
} from "@/components/ui/table"
import { toast } from "sonner"
import {
  Bell, AlertTriangle, Clock, CalendarClock, Copy, ChevronDown, ChevronRight,
} from "lucide-react"

interface RenewalInsured {
  id: string
  name: string
  idNumber: string
  expiryDate: string
  daysUntilExpiry: number
  renewalStatus: string
}

interface RenewalOrganization {
  id: string
  name: string
  expiringCount: number
  earliestExpiry: string
  insureds: RenewalInsured[]
}

interface RenewalData {
  summary: {
    totalExpiring: number
    organizations: number
    withinWeek: number
    withinMonth: number
  }
  organizations: RenewalOrganization[]
}

function formatDate(iso: string) {
  if (!iso) return "-"
  return new Date(iso).toLocaleDateString("zh-TW")
}

function urgencyColor(days: number): string {
  if (days <= 7) return "text-red-600"
  if (days <= 30) return "text-orange-600"
  return "text-blue-600"
}

function urgencyBadge(days: number): { label: string; className: string } {
  if (days <= 7) return { label: `${days}天`, className: "bg-red-600 hover:bg-red-700" }
  if (days <= 30) return { label: `${days}天`, className: "bg-orange-500 hover:bg-orange-600" }
  return { label: `${days}天`, className: "bg-blue-500 hover:bg-blue-600" }
}

function statusBadge(status: string): { className: string } {
  switch (status) {
    case "已通知": return { className: "bg-yellow-500 hover:bg-yellow-600" }
    case "已續保": return { className: "bg-green-600 hover:bg-green-700" }
    case "不續保": return { className: "bg-gray-500 hover:bg-gray-600" }
    default: return { className: "bg-slate-400 hover:bg-slate-500" }
  }
}

const STATUS_FLOW: Record<string, string[]> = {
  "未處理": ["已通知"],
  "已通知": ["已續保", "不續保"],
  "已續保": [],
  "不續保": [],
}

export default function RenewalsPage() {
  const [data, setData] = useState<RenewalData | null>(null)
  const [loading, setLoading] = useState(true)
  const [expandedOrgs, setExpandedOrgs] = useState<Set<string>>(new Set())
  const [updatingId, setUpdatingId] = useState<string | null>(null)

  const fetchData = useCallback(async () => {
    try {
      const res = await fetch("/api/renewals?days=60")
      if (!res.ok) throw new Error()
      const json: RenewalData = await res.json()
      setData(json)
      // Auto-expand all orgs on first load
      setExpandedOrgs(new Set(json.organizations.map((o) => o.id)))
    } catch {
      toast.error("無法載入續約提醒資料")
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => { fetchData() }, [fetchData])

  const toggleOrg = (orgId: string) => {
    setExpandedOrgs((prev) => {
      const next = new Set(prev)
      if (next.has(orgId)) next.delete(orgId)
      else next.add(orgId)
      return next
    })
  }

  const copyRenewalNotice = async (org: RenewalOrganization, insured: RenewalInsured) => {
    const text = `${org.name} 您好，以下照服員的保險即將於 ${insured.expiryDate} 到期，請確認是否續保：${insured.name}（${insured.idNumber}）\n如需續保，請於到期前通知我們。謝謝！`
    try {
      await navigator.clipboard.writeText(text)
      toast.success("續保通知已複製，可直接貼到 LINE")
    } catch {
      toast.error("複製失敗")
    }
  }

  const updateStatus = async (insuredId: string, newStatus: string) => {
    setUpdatingId(insuredId)
    try {
      const res = await fetch("/api/renewals", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ insuredId, status: newStatus }),
      })
      if (!res.ok) throw new Error()
      toast.success(`狀態已更新為「${newStatus}」`)
      fetchData()
    } catch {
      toast.error("更新狀態失敗")
    } finally {
      setUpdatingId(null)
    }
  }

  const summary = data?.summary

  return (
    <div className="space-y-6">
      {/* Header */}
      <div>
        <h1 className="text-2xl font-bold tracking-tight flex items-center gap-2">
          <Bell className="size-6" />
          續約提醒
        </h1>
        <p className="text-sm text-muted-foreground mt-1">
          追蹤即將到期的保單，及時通知續保
        </p>
      </div>

      {/* Summary Cards */}
      {summary && (
        <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-sm font-medium text-muted-foreground flex items-center gap-1.5">
                <CalendarClock className="size-4" />
                即將到期總數
              </CardTitle>
            </CardHeader>
            <CardContent>
              <div className="text-3xl font-bold">{summary.totalExpiring}</div>
              <p className="text-xs text-muted-foreground mt-1">
                {summary.organizations} 個單位
              </p>
            </CardContent>
          </Card>

          <Card className="border-red-200 bg-red-50/50">
            <CardHeader className="pb-2">
              <CardTitle className="text-sm font-medium text-red-700 flex items-center gap-1.5">
                <AlertTriangle className="size-4" />
                7天內到期
              </CardTitle>
            </CardHeader>
            <CardContent>
              <div className="text-3xl font-bold text-red-700">{summary.withinWeek}</div>
              <p className="text-xs text-red-600 mt-1">需立即處理</p>
            </CardContent>
          </Card>

          <Card className="border-orange-200 bg-orange-50/50">
            <CardHeader className="pb-2">
              <CardTitle className="text-sm font-medium text-orange-700 flex items-center gap-1.5">
                <Clock className="size-4" />
                30天內到期
              </CardTitle>
            </CardHeader>
            <CardContent>
              <div className="text-3xl font-bold text-orange-700">{summary.withinMonth}</div>
              <p className="text-xs text-orange-600 mt-1">儘早安排</p>
            </CardContent>
          </Card>

          <Card className="border-blue-200 bg-blue-50/50">
            <CardHeader className="pb-2">
              <CardTitle className="text-sm font-medium text-blue-700 flex items-center gap-1.5">
                <CalendarClock className="size-4" />
                60天內到期
              </CardTitle>
            </CardHeader>
            <CardContent>
              <div className="text-3xl font-bold text-blue-700">{summary.totalExpiring}</div>
              <p className="text-xs text-blue-600 mt-1">持續追蹤</p>
            </CardContent>
          </Card>
        </div>
      )}

      {/* Organizations */}
      {loading ? (
        <div className="py-12 text-center text-muted-foreground">載入中...</div>
      ) : !data || data.organizations.length === 0 ? (
        <div className="py-12 text-center text-muted-foreground">
          <p className="text-lg font-medium">目前沒有即將到期的保單</p>
          <p className="mt-1">60 天內無保單需要續約</p>
        </div>
      ) : (
        <div className="space-y-3">
          {data.organizations.map((org) => {
            const isExpanded = expandedOrgs.has(org.id)
            const earliestDays = org.insureds[0]?.daysUntilExpiry ?? 999

            return (
              <div key={org.id} className="rounded-lg border bg-white overflow-hidden">
                {/* Org Header */}
                <button
                  type="button"
                  className="flex w-full items-center justify-between px-4 py-3 hover:bg-muted/50 transition-colors"
                  onClick={() => toggleOrg(org.id)}
                >
                  <div className="flex items-center gap-3">
                    {isExpanded ? (
                      <ChevronDown className="size-4 text-muted-foreground" />
                    ) : (
                      <ChevronRight className="size-4 text-muted-foreground" />
                    )}
                    <span className="font-semibold">{org.name}</span>
                    <Badge variant="secondary">{org.expiringCount} 人</Badge>
                    <span className={`text-xs ${urgencyColor(earliestDays)}`}>
                      最近到期：{formatDate(org.earliestExpiry)}
                    </span>
                  </div>
                </button>

                {/* Insured Table */}
                {isExpanded && (
                  <div className="border-t">
                    <Table>
                      <TableHeader>
                        <TableRow>
                          <TableHead>姓名</TableHead>
                          <TableHead>身分證字號</TableHead>
                          <TableHead>到期日</TableHead>
                          <TableHead>剩餘天數</TableHead>
                          <TableHead>狀態</TableHead>
                          <TableHead className="text-right">操作</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {org.insureds.map((insured) => {
                          const badge = urgencyBadge(insured.daysUntilExpiry)
                          const sBadge = statusBadge(insured.renewalStatus)
                          const nextStatuses = STATUS_FLOW[insured.renewalStatus] || []

                          return (
                            <TableRow
                              key={insured.id}
                              className={
                                insured.daysUntilExpiry <= 7
                                  ? "bg-red-50/50"
                                  : insured.daysUntilExpiry <= 30
                                  ? "bg-orange-50/30"
                                  : ""
                              }
                            >
                              <TableCell className="font-medium">{insured.name}</TableCell>
                              <TableCell className="font-mono text-sm">{insured.idNumber}</TableCell>
                              <TableCell>{formatDate(insured.expiryDate)}</TableCell>
                              <TableCell>
                                <Badge className={badge.className}>{badge.label}</Badge>
                              </TableCell>
                              <TableCell>
                                <Badge className={sBadge.className}>{insured.renewalStatus}</Badge>
                              </TableCell>
                              <TableCell className="text-right">
                                <div className="flex justify-end gap-1 flex-wrap">
                                  <Button
                                    variant="outline"
                                    size="sm"
                                    onClick={() => copyRenewalNotice(org, insured)}
                                  >
                                    <Copy className="size-3.5 mr-1" />
                                    產生續保通知
                                  </Button>
                                  {nextStatuses.map((ns) => (
                                    <Button
                                      key={ns}
                                      size="sm"
                                      variant={ns === "不續保" ? "outline" : "default"}
                                      disabled={updatingId === insured.id}
                                      onClick={() => updateStatus(insured.id, ns)}
                                    >
                                      {ns}
                                    </Button>
                                  ))}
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
          })}
        </div>
      )}
    </div>
  )
}
