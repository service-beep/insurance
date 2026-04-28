"use client"

import { useEffect, useState, useCallback } from "react"
import { useParams, useRouter } from "next/navigation"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Badge } from "@/components/ui/badge"
import {
  Card, CardContent, CardHeader, CardTitle,
} from "@/components/ui/card"
import {
  Table, TableBody, TableCell, TableHead, TableHeader, TableRow,
} from "@/components/ui/table"
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from "@/components/ui/select"
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter, DialogClose,
} from "@/components/ui/dialog"
import { buttonVariants } from "@/components/ui/button"
import { Separator } from "@/components/ui/separator"
import { toast } from "sonner"
import { Label } from "@/components/ui/label"
import { calculateRefund } from "@/lib/premium"
import {
  ArrowLeft,
  CheckCircle2,
  XCircle,
  Cloud,
  ExternalLink,
  Plus,
  FileText,
  Ban,
} from "lucide-react"

// ─── Types ───

interface Policy {
  id: string
  action: string
  effectiveDate: string
  expiryDate: string
  insuredDays: number
  premium: number
  createdAt: string
}

interface DocInfo {
  id: string
  type: string
  filePath: string
  ocrResult: string | null
  verified: number
  verifiedAt: string | null
  uploadedAt: string
}

interface InsuredDetail {
  id: string
  serialNo: number | null
  name: string
  idNumber: string
  birthday: string | null
  address: string | null
  phone: string | null
  email: string | null
  storeOrderNo: string | null
  hasInsuranceCert: number
  hasLine: number
  organizationId: string | null
  organizationName: string | null
  status: string
  paymentConfirmedAt: string | null
  documentsUploadedAt: string | null
  uploadToken: string | null
  cloudLink: string | null
  notes: string | null
  createdAt: string
  documents?: DocInfo[]
}

type InsuredStatus = "未上傳證件" | "未繳費" | "待加保" | "已生效" | "已退保"

const statusBadgeClass: Record<string, string> = {
  "待繳費": "bg-gray-100 text-gray-700 border-gray-200",
  "已繳費待交件": "bg-yellow-50 text-yellow-700 border-yellow-200",
  "已交件待審核": "bg-blue-50 text-blue-700 border-blue-200",
  "待加保": "bg-orange-50 text-orange-700 border-orange-200",
  "已生效": "bg-green-50 text-green-700 border-green-200",
  "已退保": "bg-red-50 text-red-700 border-red-200",
}

function formatDate(iso: string | null) {
  if (!iso) return "-"
  return new Date(iso).toLocaleDateString("zh-TW")
}

function mapInsuredStatus(ins: InsuredDetail): InsuredStatus {
  if (ins.status === "已退保") return "已退保"
  if (ins.status === "已生效") return "已生效"
  if (ins.status === "待加保") return "待加保"
  if (ins.status === "待繳費") return "未繳費"
  return "未上傳證件"
}

// ─── Component ───

export default function InsuredDetailPage() {
  const params = useParams()
  const router = useRouter()
  const id = params.id as string
  const [insured, setInsured] = useState<InsuredDetail | null>(null)
  const [policies, setPolicies] = useState<Policy[]>([])
  const [loading, setLoading] = useState(true)

  // Cloud link dialog
  const [cloudLinkOpen, setCloudLinkOpen] = useState(false)
  const [cloudLinkValue, setCloudLinkValue] = useState("")

  // Cancel policy dialog
  const [cancelOpen, setCancelOpen] = useState(false)
  const [cancelDate, setCancelDate] = useState(new Date().toISOString().split("T")[0])
  const [refundType, setRefundType] = useState<"退費" | "不退費保留額度">("退費")
  const [cancelling, setCancelling] = useState(false)

  const fetchData = useCallback(async () => {
    try {
      const res = await fetch(`/api/insureds/${id}`)
      if (!res.ok) throw new Error()
      const data = await res.json()
      setInsured(data)
      if (data.policies) setPolicies(data.policies)
      if (data.documents) {
        setInsured((prev) => prev ? { ...prev, documents: data.documents } : prev)
      }
    } catch {
      toast.error("無法載入保戶資料")
    } finally {
      setLoading(false)
    }
  }, [id])

  useEffect(() => { fetchData() }, [fetchData])

  // Status change
  const handleStatusChange = async (newStatus: InsuredStatus) => {
    if (!insured) return
    // Map display status to DB status
    const statusMap: Record<InsuredStatus, string> = {
      "未上傳證件": "已繳費待交件",
      "未繳費": "待繳費",
      "待加保": "待加保",
      "已生效": "已生效",
      "已退保": "已退保",
    }
    try {
      await fetch(`/api/insureds/${insured.id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: statusMap[newStatus] }),
      })
      toast.success(`狀態已更新為「${newStatus}」`)
      fetchData()
    } catch {
      toast.error("操作失敗")
    }
  }

  // Cloud link save
  const saveCloudLink = async () => {
    if (!insured) return
    try {
      const res = await fetch(`/api/insureds/${insured.id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ cloudLink: cloudLinkValue || null }),
      })
      if (!res.ok) throw new Error()
      toast.success("雲端連結已儲存")
      setCloudLinkOpen(false)
      fetchData()
    } catch {
      toast.error("儲存失敗")
    }
  }

  // Cancel policy
  const activePolicy = policies.find((p) => p.action === "加保")
  const expiryDate = activePolicy?.expiryDate || "2027-01-23"
  const refundCalc = cancelDate ? calculateRefund(cancelDate, expiryDate) : { uninsuredDays: 0, refundAmount: 0 }

  const handleCancel = async () => {
    if (!insured || !cancelDate) return
    setCancelling(true)
    try {
      const res = await fetch("/api/policies/remove", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          insuredId: insured.id,
          cancelDate,
          refundType,
        }),
      })
      if (!res.ok) {
        const data = await res.json().catch(() => ({}))
        throw new Error(data.error || "退保失敗")
      }
      toast.success("退保作業已完成")
      setCancelOpen(false)
      fetchData()
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "退保作業失敗")
    } finally {
      setCancelling(false)
    }
  }

  if (loading) {
    return <div className="py-12 text-center text-muted-foreground">載入中...</div>
  }

  if (!insured) {
    return (
      <div className="py-12 text-center text-muted-foreground">
        找不到此保戶
        <div className="mt-4">
          <Button variant="outline" onClick={() => router.push("/insureds")}>返回列表</Button>
        </div>
      </div>
    )
  }

  const docTypes = new Set(insured.documents?.map(d => d.type) || [])
  const currentStatus = mapInsuredStatus(insured)

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-4">
          <Button variant="ghost" size="icon" onClick={() => router.push("/insureds")}>
            <ArrowLeft className="size-4" />
          </Button>
          <h1 className="text-2xl font-bold tracking-tight">{insured.name}</h1>
          <span
            className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-medium ${statusBadgeClass[insured.status] ?? "bg-gray-100 text-gray-700"}`}
          >
            {insured.status}
          </span>
        </div>
        {insured.status === "已生效" && (
          <Button
            variant="destructive"
            size="sm"
            onClick={() => setCancelOpen(true)}
          >
            <Ban className="size-4 mr-1" />
            退保
          </Button>
        )}
      </div>

      {/* ════ 基本資料 ══════ */}
      <Card>
        <CardHeader>
          <CardTitle className="text-base">基本資料</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="grid grid-cols-2 gap-4 text-sm md:grid-cols-3">
            <div>
              <span className="text-muted-foreground">身分證字號</span>
              <p className="mt-1 font-mono font-medium">{insured.idNumber}</p>
            </div>
            <div>
              <span className="text-muted-foreground">生日</span>
              <p className="mt-1 font-medium">{formatDate(insured.birthday)}</p>
            </div>
            <div>
              <span className="text-muted-foreground">地址</span>
              <p className="mt-1 font-medium">{insured.address || "-"}</p>
            </div>
            <div>
              <span className="text-muted-foreground">電話</span>
              <p className="mt-1 font-medium">{insured.phone || "-"}</p>
            </div>
            <div>
              <span className="text-muted-foreground">Email</span>
              <p className="mt-1 font-medium">{insured.email || "-"}</p>
            </div>
            <div>
              <span className="text-muted-foreground">商店訂單編號</span>
              <p className="mt-1 font-medium">{insured.storeOrderNo || "-"}</p>
            </div>
            <div>
              <span className="text-muted-foreground">所屬單位</span>
              <p className="mt-1 font-medium">{insured.organizationName || "-"}</p>
            </div>
            <div>
              <span className="text-muted-foreground">序號</span>
              <p className="mt-1 font-medium">{insured.serialNo ?? "-"}</p>
            </div>
            <div>
              <span className="text-muted-foreground">建立日期</span>
              <p className="mt-1 font-medium">{formatDate(insured.createdAt)}</p>
            </div>
          </div>
          <Separator className="my-4" />
          <div className="flex flex-wrap gap-3 text-sm">
            <Badge variant={insured.hasInsuranceCert === 1 ? "default" : "outline"}>
              {insured.hasInsuranceCert === 1 ? "✓ 已收到加保證明單" : "未收到加保證明單"}
            </Badge>
            <Badge variant={insured.hasLine === 1 ? "default" : "outline"}>
              {insured.hasLine === 1 ? "✓ 已加 LINE" : "未加 LINE"}
            </Badge>
          </div>
          {insured.notes && (
            <>
              <Separator className="my-4" />
              <div className="text-sm">
                <span className="text-muted-foreground">備註</span>
                <p className="mt-1">{insured.notes}</p>
              </div>
            </>
          )}
        </CardContent>
      </Card>

      {/* ══════ 證件管理 ══════ */}
      <Card>
        <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-4">
          <CardTitle className="flex items-center gap-2 text-base">
            <FileText className="size-4" />
            證件管理
          </CardTitle>
          <Select
            value={currentStatus}
            onValueChange={(val) => {
              const newVal = (val ?? "") as InsuredStatus
              if (newVal && newVal !== currentStatus) handleStatusChange(newVal)
            }}
          >
            <SelectTrigger className="w-[150px] h-8 text-xs">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="未上傳證件">
                <Badge variant="outline" className="font-normal">未上傳證件</Badge>
              </SelectItem>
              <SelectItem value="未繳費">
                <Badge className="bg-gray-500 font-normal">未繳費</Badge>
              </SelectItem>
              <SelectItem value="待加保">
                <Badge className="bg-orange-500 font-normal">待加保</Badge>
              </SelectItem>
              <SelectItem value="已生效">
                <Badge className="bg-green-600 font-normal">已生效</Badge>
              </SelectItem>
              <SelectItem value="已退保">
                <Badge variant="destructive" className="font-normal">已退保</Badge>
              </SelectItem>
            </SelectContent>
          </Select>
        </CardHeader>
        <CardContent className="space-y-4">
          {/* Document checklist */}
          <div className="grid grid-cols-3 gap-3">
            {[
              { key: "id_front", label: "身分證正面" },
              { key: "id_back", label: "身分證反面" },
              { key: "care_cert", label: "居服員證" },
            ].map((doc) => {
              const has = docTypes.has(doc.key)
              return (
                <div
                  key={doc.key}
                  className={`flex items-center gap-2 rounded-lg border p-3 text-sm ${
                    has ? "border-green-200 bg-green-50" : "border-muted bg-muted/30"
                  }`}
                >
                  {has ? (
                    <CheckCircle2 className="size-4 text-green-600 shrink-0" />
                  ) : (
                    <XCircle className="size-4 text-muted-foreground/40 shrink-0" />
                  )}
                  <span className={has ? "text-green-800 font-medium" : "text-muted-foreground"}>
                    {doc.label}
                  </span>
                </div>
              )
            })}
          </div>

          <Separator />

          {/* Cloud link */}
          <div className="flex items-center justify-between">
            <div className="text-sm">
              <span className="text-muted-foreground">雲端連結</span>
              {insured.cloudLink ? (
                <a
                  href={insured.cloudLink}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="ml-2 inline-flex items-center gap-1 text-blue-600 hover:text-blue-800 text-sm"
                >
                  <Cloud className="size-3.5" />
                  開啟連結
                  <ExternalLink className="size-3" />
                </a>
              ) : (
                <span className="ml-2 text-muted-foreground">尚未設定</span>
              )}
            </div>
            <Button
              variant="outline"
              size="sm"
              className="h-7 text-xs"
              onClick={() => {
                setCloudLinkValue(insured.cloudLink || "")
                setCloudLinkOpen(true)
              }}
            >
              {insured.cloudLink ? "編輯連結" : <><Plus className="size-3 mr-1" />新增連結</>}
            </Button>
          </div>

          {/* Upload dates */}
          <div className="flex gap-6 text-sm">
            <div>
              <span className="text-muted-foreground">繳費確認日：</span>
              <span className="font-medium">{formatDate(insured.paymentConfirmedAt)}</span>
            </div>
            <div>
              <span className="text-muted-foreground">證件上傳日：</span>
              <span className="font-medium">{formatDate(insured.documentsUploadedAt)}</span>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* ══════ 保單紀錄 ══════ */}
      <Card>
        <CardHeader>
          <CardTitle className="text-base">保單紀錄</CardTitle>
        </CardHeader>
        <CardContent>
          {policies.length === 0 ? (
            <div className="py-6 text-center text-muted-foreground text-sm">
              尚無保單紀錄
            </div>
          ) : (
            <div className="rounded-lg border">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>動作</TableHead>
                    <TableHead>生效日</TableHead>
                    <TableHead>到期日</TableHead>
                    <TableHead className="text-right">保險天數</TableHead>
                    <TableHead className="text-right">保費</TableHead>
                    <TableHead>建立日期</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {policies.map((pol) => (
                    <TableRow key={pol.id}>
                      <TableCell>
                        <Badge variant={pol.action === "加保" ? "default" : "destructive"}>
                          {pol.action}
                        </Badge>
                      </TableCell>
                      <TableCell>{formatDate(pol.effectiveDate)}</TableCell>
                      <TableCell>{formatDate(pol.expiryDate)}</TableCell>
                      <TableCell className="text-right">{pol.insuredDays} 天</TableCell>
                      <TableCell className="text-right">{pol.premium.toLocaleString()} 元</TableCell>
                      <TableCell>{formatDate(pol.createdAt)}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Cloud Link Dialog */}
      <Dialog open={cloudLinkOpen} onOpenChange={setCloudLinkOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>雲端連結 — {insured.name}</DialogTitle>
          </DialogHeader>
          <div className="space-y-3 py-2">
            <p className="text-sm text-muted-foreground">
              貼上雲端資料夾連結（Google Drive、Dropbox 等）
            </p>
            <Input
              placeholder="https://drive.google.com/..."
              value={cloudLinkValue}
              onChange={(e) => setCloudLinkValue(e.target.value)}
            />
          </div>
          <DialogFooter>
            <DialogClose className={buttonVariants({ variant: "outline" })}>取消</DialogClose>
            <Button onClick={saveCloudLink}>儲存</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Cancel Policy Dialog */}
      <Dialog open={cancelOpen} onOpenChange={setCancelOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="text-red-600">退保作業 — {insured.name}</DialogTitle>
          </DialogHeader>
          <div className="space-y-4 py-2">
            {/* Cancel date */}
            <div className="grid gap-2">
              <Label>退保生效日</Label>
              <Input
                type="date"
                value={cancelDate}
                onChange={(e) => setCancelDate(e.target.value)}
              />
            </div>

            {/* Calculation display */}
            {cancelDate && (
              <div className="rounded-lg bg-muted/50 p-4 space-y-2">
                <div className="flex justify-between text-sm">
                  <span className="text-muted-foreground">原到期日</span>
                  <span className="font-medium">{formatDate(expiryDate)}</span>
                </div>
                <div className="flex justify-between text-sm">
                  <span className="text-muted-foreground">未保天數</span>
                  <span className="font-medium">{refundCalc.uninsuredDays} 天</span>
                </div>
                <Separator />
                <div className="flex justify-between">
                  <span className="text-sm font-medium">退費金額</span>
                  <span className="text-lg font-bold text-red-600">
                    {refundCalc.refundAmount.toLocaleString()} 元
                  </span>
                </div>
              </div>
            )}

            {/* Refund type */}
            <div className="space-y-2">
              <Label>退費方式</Label>
              <label className="flex items-center gap-3 rounded-lg border p-3 cursor-pointer hover:bg-muted/50">
                <input
                  type="radio"
                  name="refundType"
                  checked={refundType === "退費"}
                  onChange={() => setRefundType("退費")}
                  className="accent-primary"
                />
                <div>
                  <p className="text-sm font-medium">退費</p>
                  <p className="text-xs text-muted-foreground">
                    將 {refundCalc.refundAmount.toLocaleString()} 元退還
                  </p>
                </div>
              </label>
              <label className="flex items-center gap-3 rounded-lg border p-3 cursor-pointer hover:bg-muted/50">
                <input
                  type="radio"
                  name="refundType"
                  checked={refundType === "不退費保留額度"}
                  onChange={() => setRefundType("不退費保留額度")}
                  className="accent-primary"
                />
                <div>
                  <p className="text-sm font-medium">不退費，保留額度</p>
                  <p className="text-xs text-muted-foreground">
                    將 {refundCalc.refundAmount.toLocaleString()} 元轉為「{insured.organizationName ?? "所屬單位"}」的可用額度
                  </p>
                </div>
              </label>
            </div>
          </div>
          <DialogFooter>
            <DialogClose className={buttonVariants({ variant: "outline" })}>取消</DialogClose>
            <Button
              variant="destructive"
              onClick={handleCancel}
              disabled={cancelling || !cancelDate}
            >
              {cancelling ? "處理中..." : "確認退保"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
