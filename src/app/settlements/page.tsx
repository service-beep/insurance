"use client"

import { useEffect, useState, useCallback } from "react"
import { Button, buttonVariants } from "@/components/ui/button"
import { Badge } from "@/components/ui/badge"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import {
  Card, CardContent, CardHeader, CardTitle,
} from "@/components/ui/card"
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from "@/components/ui/select"
import {
  Table, TableBody, TableCell, TableHead, TableHeader, TableRow,
} from "@/components/ui/table"
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter, DialogClose,
} from "@/components/ui/dialog"
import { toast } from "sonner"
import { Plus, Calculator, Download, FileSpreadsheet, ArrowRight, TrendingUp, TrendingDown, Users } from "lucide-react"

interface Settlement {
  id: string
  policyYear: string
  type: string
  headCount: number | null
  totalAddPremium: number
  totalRefund: number
  paidAmount: number
  balance: number
  paymentDueDate: string | null
  status: string
  notes: string | null
  createdAt: string
}

interface CalcResult {
  policyYear: string
  filters?: {
    fromDate: string | null
    toDate: string | null
    fromSerial: number | null
    toSerial: number | null
  }
  summary: {
    totalInsureds: number
    totalAddPolicies: number
    totalCancelPolicies: number
    totalAddPremium: number
    totalRefund: number
    headPayment: number
    tailPayment: number
    netPremium: number
    paymentDueDate: string
  }
  organizations: {
    id: string
    name: string
    addCount: number
    cancelCount: number
    totalAddPremium: number
    totalRefund: number
    netPremium: number
    headPayment: number
  }[]
}

function formatDate(iso: string | null) {
  if (!iso) return "-"
  return new Date(iso).toLocaleDateString("zh-TW")
}

const statusColors: Record<string, string> = {
  "待處理": "bg-amber-500",
  "已請款": "bg-blue-600",
  "已付款": "bg-green-600",
}

export default function SettlementsPage() {
  const [settlements, setSettlements] = useState<Settlement[]>([])
  const [loading, setLoading] = useState(true)
  const [calcResult, setCalcResult] = useState<CalcResult | null>(null)
  const [calcLoading, setCalcLoading] = useState(false)
  const [createDialogOpen, setCreateDialogOpen] = useState(false)
  const [statusDialogOpen, setStatusDialogOpen] = useState(false)
  const [selectedSettlement, setSelectedSettlement] = useState<Settlement | null>(null)

  // Create form
  const [policyYear, setPolicyYear] = useState("2025-2026")
  const [settlementType, setSettlementType] = useState("頭款")
  const [creating, setCreating] = useState(false)

  // Optional filters for calculate / export
  const [filterMode, setFilterMode] = useState<"none" | "date" | "serial">("none")
  const [fromDate, setFromDate] = useState("")
  const [toDate, setToDate] = useState("")
  const [fromSerial, setFromSerial] = useState("")
  const [toSerial, setToSerial] = useState("")

  const buildFilterParams = () => {
    const params = new URLSearchParams({ policyYear })
    if (filterMode === "date") {
      if (fromDate) params.set("fromDate", fromDate)
      if (toDate) params.set("toDate", toDate)
    } else if (filterMode === "serial") {
      if (fromSerial) params.set("fromSerial", fromSerial)
      if (toSerial) params.set("toSerial", toSerial)
    }
    return params
  }

  const fetchSettlements = useCallback(async () => {
    try {
      const res = await fetch("/api/settlements")
      if (!res.ok) throw new Error()
      setSettlements(await res.json())
    } catch {
      toast.error("無法載入請款紀錄")
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => { fetchSettlements() }, [fetchSettlements])

  const handleCalculate = async () => {
    setCalcLoading(true)
    try {
      const res = await fetch(`/api/settlements/calculate?${buildFilterParams()}`)
      if (!res.ok) throw new Error()
      setCalcResult(await res.json())
    } catch {
      toast.error("計算失敗")
    } finally {
      setCalcLoading(false)
    }
  }

  const handleCreate = async () => {
    setCreating(true)
    try {
      const res = await fetch("/api/settlements", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ policyYear, type: settlementType }),
      })
      if (!res.ok) {
        const data = await res.json().catch(() => ({}))
        throw new Error(data.error || "建立失敗")
      }
      const data = await res.json()
      toast.success(`${settlementType}結算已建立：${data.balance.toLocaleString()} 元`)
      setCreateDialogOpen(false)
      fetchSettlements()
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "建立失敗")
    } finally {
      setCreating(false)
    }
  }

  const handleUpdateStatus = async (status: string) => {
    if (!selectedSettlement) return
    try {
      const res = await fetch(`/api/settlements/${selectedSettlement.id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status }),
      })
      if (!res.ok) throw new Error()
      toast.success(`狀態已更新為「${status}」`)
      setStatusDialogOpen(false)
      fetchSettlements()
    } catch {
      toast.error("更新失敗")
    }
  }

  const handleExport = () => {
    window.open(`/api/settlements/export?${buildFilterParams()}`, "_blank")
  }

  // Summary calculations
  const headPayments = settlements.filter(s => s.type === "頭款")
  const tailPayments = settlements.filter(s => s.type === "尾款")
  const totalPaid = settlements.reduce((sum, s) => sum + s.paidAmount, 0)

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">富邦請款彙整</h1>
          <p className="text-sm text-muted-foreground mt-1">
            富邦產險年度結算、加保/退保保費計算與請款追蹤
          </p>
        </div>
        <div className="flex gap-2">
          <Button variant="outline" onClick={handleExport}>
            <Download className="size-4 mr-1" />
            匯出明細
          </Button>
          <Button onClick={() => setCreateDialogOpen(true)}>
            <Plus className="size-4 mr-1" />
            建立結算
          </Button>
        </div>
      </div>

      {/* Policy Year & Calculate */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Calculator className="size-5" />
            年度結算計算
          </CardTitle>
        </CardHeader>
        <CardContent>
          <div className="flex flex-wrap items-end gap-4">
            <div className="grid gap-2">
              <Label>保險年度</Label>
              <Select value={policyYear} onValueChange={(val) => setPolicyYear(val ?? "2025-2026")}>
                <SelectTrigger className="w-[180px]">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="2024-2025">2024-2025</SelectItem>
                  <SelectItem value="2025-2026">2025-2026</SelectItem>
                  <SelectItem value="2026-2027">2026-2027</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="grid gap-2">
              <Label>篩選方式</Label>
              <Select value={filterMode} onValueChange={(val) => setFilterMode((val ?? "none") as typeof filterMode)}>
                <SelectTrigger className="w-[180px]">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="none">整個年度</SelectItem>
                  <SelectItem value="date">日期範圍</SelectItem>
                  <SelectItem value="serial">保戶序號範圍</SelectItem>
                </SelectContent>
              </Select>
            </div>
            {filterMode === "date" && (
              <>
                <div className="grid gap-2">
                  <Label>起始日</Label>
                  <Input
                    type="date"
                    value={fromDate}
                    onChange={(e) => setFromDate(e.target.value)}
                    className="w-[160px]"
                  />
                </div>
                <div className="grid gap-2">
                  <Label>結束日</Label>
                  <Input
                    type="date"
                    value={toDate}
                    onChange={(e) => setToDate(e.target.value)}
                    className="w-[160px]"
                  />
                </div>
              </>
            )}
            {filterMode === "serial" && (
              <>
                <div className="grid gap-2">
                  <Label>序號從</Label>
                  <Input
                    type="number"
                    value={fromSerial}
                    onChange={(e) => setFromSerial(e.target.value)}
                    placeholder="例：1"
                    className="w-[120px]"
                  />
                </div>
                <div className="grid gap-2">
                  <Label>序號到</Label>
                  <Input
                    type="number"
                    value={toSerial}
                    onChange={(e) => setToSerial(e.target.value)}
                    placeholder="例：50"
                    className="w-[120px]"
                  />
                </div>
              </>
            )}
            <Button onClick={handleCalculate} disabled={calcLoading}>
              <Calculator className="size-4 mr-1" />
              {calcLoading ? "計算中..." : "計算結算金額"}
            </Button>
          </div>
          <p className="text-xs text-muted-foreground mt-2">
            提示：「日期範圍」依保單生效日篩選；「保戶序號」依被保險人 serial_no 範圍篩選；兩者皆會套用到計算與匯出。
          </p>

          {/* Calculation Results */}
          {calcResult && (
            <div className="mt-6 space-y-4">
              <div className="grid grid-cols-2 gap-4 md:grid-cols-4">
                <div className="rounded-lg bg-blue-50 p-4">
                  <div className="flex items-center gap-2 text-blue-600 mb-1">
                    <Users className="size-4" />
                    <span className="text-sm font-medium">投保人數</span>
                  </div>
                  <div className="text-2xl font-bold text-blue-700">{calcResult.summary.totalInsureds}</div>
                </div>
                <div className="rounded-lg bg-green-50 p-4">
                  <div className="flex items-center gap-2 text-green-600 mb-1">
                    <TrendingUp className="size-4" />
                    <span className="text-sm font-medium">加保總額</span>
                  </div>
                  <div className="text-2xl font-bold text-green-700">{calcResult.summary.totalAddPremium.toLocaleString()}</div>
                </div>
                <div className="rounded-lg bg-red-50 p-4">
                  <div className="flex items-center gap-2 text-red-600 mb-1">
                    <TrendingDown className="size-4" />
                    <span className="text-sm font-medium">退費總額</span>
                  </div>
                  <div className="text-2xl font-bold text-red-700">{calcResult.summary.totalRefund.toLocaleString()}</div>
                </div>
                <div className="rounded-lg bg-purple-50 p-4">
                  <div className="flex items-center gap-2 text-purple-600 mb-1">
                    <FileSpreadsheet className="size-4" />
                    <span className="text-sm font-medium">淨保費</span>
                  </div>
                  <div className="text-2xl font-bold text-purple-700">{calcResult.summary.netPremium.toLocaleString()}</div>
                </div>
              </div>

              {/* Head/Tail breakdown */}
              <div className="grid grid-cols-2 gap-4">
                <div className="rounded-lg border p-4">
                  <h4 className="font-semibold mb-2">頭款計算</h4>
                  <div className="text-sm text-muted-foreground">投保人數 × 1,200 元</div>
                  <div className="text-xl font-bold mt-1">{calcResult.summary.totalInsureds} × 1,200 = {calcResult.summary.headPayment.toLocaleString()} 元</div>
                </div>
                <div className="rounded-lg border p-4">
                  <h4 className="font-semibold mb-2">尾款計算</h4>
                  <div className="text-sm text-muted-foreground">加保總額 − 退費總額 − 頭款</div>
                  <div className="text-xl font-bold mt-1">
                    {calcResult.summary.totalAddPremium.toLocaleString()} − {calcResult.summary.totalRefund.toLocaleString()} − {calcResult.summary.headPayment.toLocaleString()} = <span className={calcResult.summary.tailPayment >= 0 ? "text-green-700" : "text-red-700"}>{calcResult.summary.tailPayment.toLocaleString()} 元</span>
                  </div>
                </div>
              </div>

              {/* Per-organization breakdown */}
              {calcResult.organizations.length > 0 && (
                <div>
                  <h4 className="font-semibold mb-2">各單位明細</h4>
                  <div className="rounded-lg border">
                    <Table>
                      <TableHeader>
                        <TableRow>
                          <TableHead>單位</TableHead>
                          <TableHead className="text-right">加保筆數</TableHead>
                          <TableHead className="text-right">退保筆數</TableHead>
                          <TableHead className="text-right">加保總額</TableHead>
                          <TableHead className="text-right">退費總額</TableHead>
                          <TableHead className="text-right">淨保費</TableHead>
                          <TableHead className="text-right">頭款</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {calcResult.organizations.map((org) => (
                          <TableRow key={org.id}>
                            <TableCell className="font-medium">{org.name}</TableCell>
                            <TableCell className="text-right">{org.addCount}</TableCell>
                            <TableCell className="text-right">{org.cancelCount}</TableCell>
                            <TableCell className="text-right">{org.totalAddPremium.toLocaleString()}</TableCell>
                            <TableCell className="text-right">{org.totalRefund.toLocaleString()}</TableCell>
                            <TableCell className="text-right font-medium">{org.netPremium.toLocaleString()}</TableCell>
                            <TableCell className="text-right">{org.headPayment.toLocaleString()}</TableCell>
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>
                  </div>
                </div>
              )}

              <div className="text-sm text-muted-foreground">
                付款期限（下下週三）：{formatDate(calcResult.summary.paymentDueDate)}
              </div>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Settlement Records */}
      <div>
        <h2 className="text-lg font-semibold mb-3">結算紀錄</h2>
        {loading ? (
          <div className="py-12 text-center text-muted-foreground">載入中...</div>
        ) : settlements.length === 0 ? (
          <div className="py-12 text-center text-muted-foreground">
            尚無結算紀錄，請先計算並建立結算
          </div>
        ) : (
          <div className="rounded-lg border bg-white">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>保險年度</TableHead>
                  <TableHead>類型</TableHead>
                  <TableHead className="text-right">投保人數</TableHead>
                  <TableHead className="text-right">加保總額</TableHead>
                  <TableHead className="text-right">退費總額</TableHead>
                  <TableHead className="text-right">金額</TableHead>
                  <TableHead>付款期限</TableHead>
                  <TableHead>狀態</TableHead>
                  <TableHead>建立日期</TableHead>
                  <TableHead className="text-right">操作</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {settlements.map((s) => (
                  <TableRow key={s.id}>
                    <TableCell className="font-medium">{s.policyYear}</TableCell>
                    <TableCell>
                      <Badge variant={s.type === "頭款" ? "default" : "secondary"}>
                        {s.type}
                      </Badge>
                    </TableCell>
                    <TableCell className="text-right">{s.headCount ?? "-"}</TableCell>
                    <TableCell className="text-right">
                      {s.totalAddPremium.toLocaleString()}
                    </TableCell>
                    <TableCell className="text-right">
                      {s.totalRefund.toLocaleString()}
                    </TableCell>
                    <TableCell className="text-right font-bold">
                      {s.balance.toLocaleString()} 元
                    </TableCell>
                    <TableCell>{formatDate(s.paymentDueDate)}</TableCell>
                    <TableCell>
                      <Badge className={statusColors[s.status] || ""}>{s.status}</Badge>
                    </TableCell>
                    <TableCell>{formatDate(s.createdAt)}</TableCell>
                    <TableCell className="text-right">
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => {
                          setSelectedSettlement(s)
                          setStatusDialogOpen(true)
                        }}
                      >
                        <ArrowRight className="size-3.5 mr-1" />
                        更新
                      </Button>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        )}
      </div>

      {/* Create Settlement Dialog */}
      <Dialog open={createDialogOpen} onOpenChange={setCreateDialogOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>建立結算紀錄</DialogTitle>
          </DialogHeader>
          <div className="grid gap-4 py-4">
            <div className="grid gap-2">
              <Label>保險年度</Label>
              <Select value={policyYear} onValueChange={(val) => setPolicyYear(val ?? "2025-2026")}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="2024-2025">2024-2025</SelectItem>
                  <SelectItem value="2025-2026">2025-2026</SelectItem>
                  <SelectItem value="2026-2027">2026-2027</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="grid gap-2">
              <Label>結算類型</Label>
              <Select value={settlementType} onValueChange={(val) => setSettlementType(val ?? "頭款")}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="頭款">頭款（投保人數 × 1,200）</SelectItem>
                  <SelectItem value="尾款">尾款（加保 − 退費 − 頭款）</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="rounded-lg bg-muted p-3 text-sm">
              <p className="font-medium mb-1">自動計算說明：</p>
              <p className="text-muted-foreground">
                系統將自動從保單資料計算該年度的加保總額、退費總額與投保人數，
                {settlementType === "頭款" ? "頭款 = 投保人數 × 1,200 元" : "尾款 = 加保總額 − 退費總額 − 已付頭款"}
              </p>
            </div>
          </div>
          <DialogFooter>
            <DialogClose className={buttonVariants({ variant: "outline" })}>取消</DialogClose>
            <Button onClick={handleCreate} disabled={creating}>
              {creating ? "建立中..." : "建立結算"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Update Status Dialog */}
      <Dialog open={statusDialogOpen} onOpenChange={setStatusDialogOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>更新結算狀態</DialogTitle>
          </DialogHeader>
          {selectedSettlement && (
            <div className="space-y-4 py-4">
              <div className="rounded-lg bg-muted p-3 text-sm">
                <div className="flex justify-between">
                  <span>{selectedSettlement.policyYear} · {selectedSettlement.type}</span>
                  <span className="font-bold">{selectedSettlement.balance.toLocaleString()} 元</span>
                </div>
              </div>
              <div className="grid gap-2">
                {["待處理", "已請款", "已付款"].map((status) => (
                  <Button
                    key={status}
                    variant={selectedSettlement.status === status ? "default" : "outline"}
                    className="justify-start"
                    onClick={() => handleUpdateStatus(status)}
                  >
                    <Badge className={`${statusColors[status]} mr-2`}>{status}</Badge>
                    {status === "待處理" && "尚未請款"}
                    {status === "已請款" && "已提交請款申請"}
                    {status === "已付款" && "款項已收到"}
                  </Button>
                ))}
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </div>
  )
}
