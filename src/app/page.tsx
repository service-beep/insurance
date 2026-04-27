"use client"

import { useEffect, useState } from "react"
import { Badge } from "@/components/ui/badge"
import {
  Users,
  UserPlus,
  UserMinus,
  ShieldCheck,
  AlertCircle,
} from "lucide-react"

interface DashboardStats {
  activeInsureds: number
  activePolicies: number
  monthlyAdd: number
  monthlyCancel: number
  recentPolicies: {
    action: string
    insuredName: string
    effectiveDate: string
    premium: number
    createdAt: string
  }[]
  pending: {
    payments: number
    docs: number
    review: number
    settlements: number
  }
}

function formatDate(iso: string) {
  if (!iso) return "-"
  return new Date(iso).toLocaleDateString("zh-TW")
}

export default function DashboardPage() {
  const [stats, setStats] = useState<DashboardStats | null>(null)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    fetch("/api/dashboard/stats")
      .then((res) => res.json())
      .then(setStats)
      .catch(() => {})
      .finally(() => setLoading(false))
  }, [])

  const cards = [
    {
      label: "在保人數",
      value: stats?.activeInsureds ?? 0,
      description: "目前保單有效的不重複人數",
      icon: Users,
    },
    {
      label: "本月加保",
      value: stats?.monthlyAdd ?? 0,
      description: "本月新增加保保單",
      icon: UserPlus,
    },
    {
      label: "本月退保",
      value: stats?.monthlyCancel ?? 0,
      description: "本月新增退保保單",
      icon: UserMinus,
    },
    {
      label: "有效保單",
      value: stats?.activePolicies ?? 0,
      description: "生效日 ≤ 今天 且 到期日 > 今天",
      icon: ShieldCheck,
    },
  ]

  const pendingItems = stats
    ? [
        stats.pending.payments > 0 && `待繳費 ${stats.pending.payments} 人`,
        stats.pending.docs > 0 && `已繳費待交件 ${stats.pending.docs} 人`,
        stats.pending.review > 0 && `已交件待審核 ${stats.pending.review} 人`,
        stats.pending.settlements > 0 && `待處理結算 ${stats.pending.settlements} 筆`,
      ].filter(Boolean)
    : []

  return (
    <div className="space-y-8">
      {/* Page header */}
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-foreground">
          總覽
        </h1>
        <p className="mt-1 text-sm text-muted-foreground">
          照服員保險管理系統儀表板
        </p>
      </div>

      {/* Stat cards */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {cards.map(({ label, value, description, icon: Icon }) => (
          <div
            key={label}
            className="rounded-xl border border-border bg-white p-6 shadow-sm"
          >
            <div className="flex items-center justify-between">
              <p className="text-sm font-medium text-muted-foreground">
                {label}
              </p>
              <Icon className="size-5 text-muted-foreground" />
            </div>
            <p className="mt-2 text-3xl font-bold tracking-tight text-foreground">
              {loading ? "-" : value.toLocaleString()}
            </p>
            <p className="mt-1 text-xs text-muted-foreground">{description}</p>
          </div>
        ))}
      </div>

      {/* Detail sections */}
      <div className="grid gap-4 lg:grid-cols-2">
        {/* Recent policies */}
        <div className="rounded-xl border border-border bg-white p-6 shadow-sm">
          <h2 className="text-base font-semibold text-foreground">
            近期加退保紀錄
          </h2>
          {loading ? (
            <p className="mt-2 text-sm text-muted-foreground">載入中...</p>
          ) : stats?.recentPolicies.length === 0 ? (
            <p className="mt-2 text-sm text-muted-foreground">目前沒有紀錄</p>
          ) : (
            <ul className="mt-3 space-y-2">
              {stats?.recentPolicies.map((p, i) => (
                <li key={i} className="flex items-center justify-between text-sm">
                  <div className="flex items-center gap-2">
                    <Badge
                      variant={p.action === "加保" ? "default" : "secondary"}
                      className="text-xs"
                    >
                      {p.action}
                    </Badge>
                    <span className="font-medium">{p.insuredName}</span>
                  </div>
                  <div className="flex items-center gap-3 text-muted-foreground">
                    <span>{p.premium.toLocaleString()} 元</span>
                    <span>{formatDate(p.effectiveDate)}</span>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>

        {/* Pending items */}
        <div className="rounded-xl border border-border bg-white p-6 shadow-sm">
          <h2 className="text-base font-semibold text-foreground">
            待處理事項
          </h2>
          {loading ? (
            <p className="mt-2 text-sm text-muted-foreground">載入中...</p>
          ) : pendingItems.length === 0 ? (
            <p className="mt-2 text-sm text-muted-foreground">目前沒有待處理事項</p>
          ) : (
            <ul className="mt-3 space-y-2">
              {pendingItems.map((item, i) => (
                <li key={i} className="flex items-center gap-2 text-sm">
                  <AlertCircle className="size-4 text-amber-500" />
                  <span>{item}</span>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </div>
  )
}
