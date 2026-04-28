"use client"

import { useEffect, useState } from "react"
import { useParams, useRouter } from "next/navigation"
import { Button } from "@/components/ui/button"
import { Badge } from "@/components/ui/badge"
import {
  Card, CardContent, CardHeader, CardTitle,
} from "@/components/ui/card"
import {
  Table, TableBody, TableCell, TableHead, TableHeader, TableRow,
} from "@/components/ui/table"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { Separator } from "@/components/ui/separator"
import { toast } from "sonner"
import { ArrowLeft } from "lucide-react"

interface Insured {
  id: string
  name: string
  idNumber: string
  status: string
  createdAt: string
}

interface AuditEntry {
  id: string
  kind: "field" | "credit"
  title: string
  oldValue?: string | null
  newValue?: string | null
  amount?: number
  balanceAfter?: number
  notes?: string | null
  createdAt: string
}

interface OrgDetail {
  id: string
  name: string
  address: string | null
  contactName: string | null
  contactPhone: string | null
  contactLine: string | null
  availableCredit: number
  notes: string | null
  createdAt: string
  insureds: Insured[]
}

const statusVariant = (status: string) => {
  switch (status) {
    case "已生效": return "default"
    case "已退保": return "destructive"
    default: return "secondary"
  }
}

function formatDate(iso: string) {
  if (!iso) return "-"
  return new Date(iso).toLocaleDateString("zh-TW")
}

export default function OrganizationDetailPage() {
  const params = useParams()
  const router = useRouter()
  const id = params.id as string
  const [org, setOrg] = useState<OrgDetail | null>(null)
  const [auditEntries, setAuditEntries] = useState<AuditEntry[]>([])
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    const load = async () => {
      try {
        const res = await fetch(`/api/organizations/${id}`)
        if (!res.ok) throw new Error()
        const data = await res.json()
        setOrg(data)

        const auditRes = await fetch(`/api/organizations/${id}/audit`)
        if (auditRes.ok) setAuditEntries(await auditRes.json())
      } catch {
        toast.error("無法載入單位資料")
      } finally {
        setLoading(false)
      }
    }
    load()
  }, [id])

  if (loading) {
    return <div className="py-12 text-center text-muted-foreground">載入中...</div>
  }

  if (!org) {
    return (
      <div className="py-12 text-center text-muted-foreground">
        找不到此單位
        <div className="mt-4">
          <Button variant="outline" onClick={() => router.push("/organizations")}>
            返回列表
          </Button>
        </div>
      </div>
    )
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex items-center gap-4">
        <Button variant="ghost" size="icon" onClick={() => router.push("/organizations")}>
          <ArrowLeft className="size-4" />
        </Button>
        <h1 className="text-2xl font-bold tracking-tight">單位詳情</h1>
      </div>

      {/* Info Card */}
      <Card>
        <CardHeader>
          <CardTitle>{org.name}</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="grid grid-cols-2 gap-4 text-sm md:grid-cols-3">
            <div>
              <span className="text-muted-foreground">地址</span>
              <p className="mt-1 font-medium">{org.address || "-"}</p>
            </div>
            <div>
              <span className="text-muted-foreground">聯絡人</span>
              <p className="mt-1 font-medium">{org.contactName || "-"}</p>
            </div>
            <div>
              <span className="text-muted-foreground">電話</span>
              <p className="mt-1 font-medium">{org.contactPhone || "-"}</p>
            </div>
            <div>
              <span className="text-muted-foreground">LINE ID</span>
              <p className="mt-1 font-medium">{org.contactLine || "-"}</p>
            </div>
            <div>
              <span className="text-muted-foreground">可用額度</span>
              <p className="mt-1 font-medium">{org.availableCredit.toLocaleString()} 元</p>
            </div>
            <div>
              <span className="text-muted-foreground">建立日期</span>
              <p className="mt-1 font-medium">{formatDate(org.createdAt)}</p>
            </div>
          </div>
          {org.notes && (
            <>
              <Separator className="my-4" />
              <div className="text-sm">
                <span className="text-muted-foreground">備註</span>
                <p className="mt-1">{org.notes}</p>
              </div>
            </>
          )}
        </CardContent>
      </Card>

      {/* Tabs */}
      <Tabs defaultValue={0}>
        <TabsList>
          <TabsTrigger value={0}>照服員清單 ({org.insureds.length})</TabsTrigger>
          <TabsTrigger value={1}>異動紀錄 ({auditEntries.length})</TabsTrigger>
        </TabsList>

        <TabsContent value={0}>
          {org.insureds.length === 0 ? (
            <div className="py-8 text-center text-muted-foreground">
              此單位尚無照服員
            </div>
          ) : (
            <div className="rounded-lg border bg-white">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>姓名</TableHead>
                    <TableHead>身分證字號</TableHead>
                    <TableHead>狀態</TableHead>
                    <TableHead>建立日期</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {org.insureds.map((ins) => (
                    <TableRow
                      key={ins.id}
                      className="cursor-pointer hover:bg-muted/50"
                      onClick={() => router.push(`/insureds/${ins.id}`)}
                    >
                      <TableCell className="font-medium">{ins.name}</TableCell>
                      <TableCell>{ins.idNumber}</TableCell>
                      <TableCell>
                        <Badge variant={statusVariant(ins.status)}>{ins.status}</Badge>
                      </TableCell>
                      <TableCell>{formatDate(ins.createdAt)}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          )}
        </TabsContent>

        <TabsContent value={1}>
          {auditEntries.length === 0 ? (
            <div className="py-8 text-center text-muted-foreground">
              尚無異動紀錄
            </div>
          ) : (
            <div className="rounded-lg border bg-white">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>類別</TableHead>
                    <TableHead>項目</TableHead>
                    <TableHead>變更內容</TableHead>
                    <TableHead>備註 / 餘額</TableHead>
                    <TableHead>日期</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {auditEntries.map((entry) => (
                    <TableRow key={entry.id}>
                      <TableCell>
                        <Badge variant={entry.kind === "credit" ? "secondary" : "outline"}>
                          {entry.kind === "credit" ? "額度" : "資料"}
                        </Badge>
                      </TableCell>
                      <TableCell className="font-medium">{entry.title}</TableCell>
                      <TableCell>
                        {entry.kind === "field" ? (
                          <span className="text-sm">
                            <span className="text-muted-foreground line-through">{entry.oldValue ?? "（空）"}</span>
                            <span className="mx-1">→</span>
                            <span>{entry.newValue ?? "（空）"}</span>
                          </span>
                        ) : (
                          <span className="text-sm font-medium">
                            {entry.title === "額度增加" ? "+" : "-"}
                            {entry.amount?.toLocaleString()} 元
                          </span>
                        )}
                      </TableCell>
                      <TableCell className="text-sm text-muted-foreground">
                        {entry.kind === "credit"
                          ? `${entry.notes ?? "-"} · 餘額 ${entry.balanceAfter?.toLocaleString()} 元`
                          : "-"}
                      </TableCell>
                      <TableCell className="text-sm">{formatDate(entry.createdAt)}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          )}
        </TabsContent>
      </Tabs>
    </div>
  )
}
