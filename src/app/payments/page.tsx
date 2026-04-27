"use client"

import { useEffect, useState, useCallback, useRef } from "react"
import { Button, buttonVariants } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Badge } from "@/components/ui/badge"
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
import { Plus, Upload, Link2, Search, X, CreditCard, Building2, Banknote } from "lucide-react"

interface Payment {
  id: string
  insuredId: string | null
  insuredName: string | null
  payerName: string | null
  amount: number
  paymentDate: string
  newebpayOrderNo: string | null
  paymentMethod: string | null
  matched: number
  source: string
  createdAt: string
}

interface Insured {
  id: string
  name: string
  idNumber: string
  organizationName: string | null
  status: string
}

function formatDate(iso: string | null) {
  if (!iso) return "-"
  return new Date(iso).toLocaleDateString("zh-TW")
}

function PaymentMethodIcon({ method }: { method: string | null }) {
  if (!method) return null
  if (method.includes("信用卡")) return <CreditCard className="size-3.5" />
  if (method.includes("超商")) return <Building2 className="size-3.5" />
  if (method.includes("ATM")) return <Banknote className="size-3.5" />
  return null
}

export default function PaymentsPage() {
  const [payments, setPayments] = useState<Payment[]>([])
  const [loading, setLoading] = useState(true)
  const [addDialogOpen, setAddDialogOpen] = useState(false)
  const [csvDialogOpen, setCsvDialogOpen] = useState(false)
  const [matchDialogOpen, setMatchDialogOpen] = useState(false)
  const [selectedPayment, setSelectedPayment] = useState<Payment | null>(null)

  // Filters
  const [filterMatched, setFilterMatched] = useState<string>("")
  const [filterSource, setFilterSource] = useState<string>("")
  const [searchText, setSearchText] = useState("")

  // Add payment form
  const [payerName, setPayerName] = useState("")
  const [amount, setAmount] = useState("")
  const [paymentDate, setPaymentDate] = useState(
    new Date().toISOString().split("T")[0]
  )

  // CSV file upload
  const fileInputRef = useRef<HTMLInputElement>(null)
  const [importing, setImporting] = useState(false)

  // Match dialog
  const [insureds, setInsureds] = useState<Insured[]>([])
  const [matchSearch, setMatchSearch] = useState("")
  const [matchLoading, setMatchLoading] = useState(false)

  const fetchPayments = useCallback(async () => {
    try {
      const res = await fetch("/api/payments")
      if (!res.ok) throw new Error()
      setPayments(await res.json())
    } catch {
      toast.error("無法載入繳費紀錄")
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => { fetchPayments() }, [fetchPayments])

  const handleAddPayment = async () => {
    if (!amount || Number(amount) <= 0) {
      toast.error("請輸入有效金額")
      return
    }

    try {
      const res = await fetch("/api/payments", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          payerName: payerName || null,
          amount: Number(amount),
          paymentDate,
          source: "手動輸入",
        }),
      })
      if (!res.ok) throw new Error()
      toast.success("繳費紀錄已新增")
      setAddDialogOpen(false)
      setPayerName("")
      setAmount("")
      fetchPayments()
    } catch {
      toast.error("新增失敗")
    }
  }

  const handleCsvFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return

    setImporting(true)
    try {
      const text = await file.text()
      const res = await fetch("/api/payments/import-csv", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ csv: text }),
      })
      if (!res.ok) {
        const data = await res.json().catch(() => ({}))
        throw new Error(data.error || "匯入失敗")
      }
      const data = await res.json()
      toast.success(`匯入完成：新增 ${data.imported} 筆，略過 ${data.skipped} 筆（共 ${data.total} 筆）`)
      setCsvDialogOpen(false)
      fetchPayments()
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "CSV 匯入失敗")
    } finally {
      setImporting(false)
      if (fileInputRef.current) fileInputRef.current.value = ""
    }
  }

  // Match payment to insured
  const openMatchDialog = async (payment: Payment) => {
    setSelectedPayment(payment)
    setMatchDialogOpen(true)
    setMatchSearch("")
    setMatchLoading(true)
    try {
      const res = await fetch("/api/insureds")
      if (!res.ok) throw new Error()
      setInsureds(await res.json())
    } catch {
      toast.error("無法載入保戶清單")
    } finally {
      setMatchLoading(false)
    }
  }

  const handleMatch = async (insuredId: string) => {
    if (!selectedPayment) return
    try {
      const res = await fetch(`/api/payments/${selectedPayment.id}/match`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ insuredId }),
      })
      if (!res.ok) throw new Error()
      toast.success("配對成功")
      setMatchDialogOpen(false)
      fetchPayments()
    } catch {
      toast.error("配對失敗")
    }
  }

  const handleUnmatch = async (paymentId: string) => {
    try {
      const res = await fetch(`/api/payments/${paymentId}/unmatch`, {
        method: "POST",
      })
      if (!res.ok) throw new Error()
      toast.success("已解除配對")
      fetchPayments()
    } catch {
      toast.error("解除配對失敗")
    }
  }

  const filtered = payments.filter((p) => {
    if (filterMatched === "已配對" && !p.matched) return false
    if (filterMatched === "未配對" && p.matched) return false
    if (filterSource && p.source !== filterSource) return false
    if (searchText) {
      const q = searchText.toLowerCase()
      const matchesName = p.payerName?.toLowerCase().includes(q)
      const matchesInsured = p.insuredName?.toLowerCase().includes(q)
      const matchesOrder = p.newebpayOrderNo?.toLowerCase().includes(q)
      const matchesAmount = p.amount.toString().includes(q)
      if (!matchesName && !matchesInsured && !matchesOrder && !matchesAmount) return false
    }
    return true
  })

  const matchedInsureds = insureds.filter((ins) => {
    if (!matchSearch) return true
    const q = matchSearch.toLowerCase()
    return ins.name.toLowerCase().includes(q) || ins.idNumber.toLowerCase().includes(q)
  })

  const stats = {
    total: payments.length,
    matched: payments.filter(p => p.matched).length,
    unmatched: payments.filter(p => !p.matched).length,
    totalAmount: payments.reduce((sum, p) => sum + p.amount, 0),
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">繳費管理</h1>
          <p className="text-sm text-muted-foreground mt-1">
            共 {stats.total} 筆紀錄 · 已配對 {stats.matched} · 未配對 {stats.unmatched} · 總金額 {stats.totalAmount.toLocaleString()} 元
          </p>
        </div>
        <div className="flex gap-2">
          <Button variant="outline" onClick={() => setCsvDialogOpen(true)}>
            <Upload className="size-4 mr-1" />
            匯入藍新 CSV
          </Button>
          <Button onClick={() => setAddDialogOpen(true)}>
            <Plus className="size-4 mr-1" />
            手動新增
          </Button>
        </div>
      </div>

      {/* Filters */}
      <div className="flex items-center gap-3 flex-wrap">
        <div className="relative flex-1 max-w-xs">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 size-4 text-muted-foreground" />
          <Input
            placeholder="搜尋姓名、訂單編號、金額..."
            value={searchText}
            onChange={(e) => setSearchText(e.target.value)}
            className="pl-9"
          />
        </div>
        <Select value={filterMatched} onValueChange={(val) => setFilterMatched(val ?? "")}>
          <SelectTrigger className="w-[140px]">
            <SelectValue placeholder="配對狀態" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="">全部</SelectItem>
            <SelectItem value="已配對">已配對</SelectItem>
            <SelectItem value="未配對">未配對</SelectItem>
          </SelectContent>
        </Select>
        <Select value={filterSource} onValueChange={(val) => setFilterSource(val ?? "")}>
          <SelectTrigger className="w-[140px]">
            <SelectValue placeholder="來源" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="">全部來源</SelectItem>
            <SelectItem value="藍新匯入">藍新匯入</SelectItem>
            <SelectItem value="手動輸入">手動輸入</SelectItem>
          </SelectContent>
        </Select>
      </div>

      {/* Table */}
      {loading ? (
        <div className="py-12 text-center text-muted-foreground">載入中...</div>
      ) : filtered.length === 0 ? (
        <div className="py-12 text-center text-muted-foreground">
          {payments.length === 0 ? "尚無繳費紀錄" : "找不到符合條件的紀錄"}
        </div>
      ) : (
        <div className="rounded-lg border bg-white">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>支付方式</TableHead>
                <TableHead className="text-right">金額</TableHead>
                <TableHead>繳費日期</TableHead>
                <TableHead>訂單編號</TableHead>
                <TableHead>繳費人/配對保戶</TableHead>
                <TableHead>配對狀態</TableHead>
                <TableHead>來源</TableHead>
                <TableHead className="text-right">操作</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {filtered.map((p) => (
                <TableRow key={p.id} className={!p.matched ? "bg-amber-50/50" : ""}>
                  <TableCell>
                    <div className="flex items-center gap-1.5">
                      <PaymentMethodIcon method={p.paymentMethod} />
                      <span className="text-sm">{p.paymentMethod || "-"}</span>
                    </div>
                  </TableCell>
                  <TableCell className="text-right font-medium">
                    {p.amount.toLocaleString()} 元
                  </TableCell>
                  <TableCell>{formatDate(p.paymentDate)}</TableCell>
                  <TableCell>
                    <span className="text-xs font-mono text-muted-foreground">
                      {p.newebpayOrderNo ? p.newebpayOrderNo.slice(-10) : "-"}
                    </span>
                  </TableCell>
                  <TableCell>
                    {p.matched && p.insuredName ? (
                      <span className="font-medium text-green-700">{p.insuredName}</span>
                    ) : p.payerName ? (
                      <span>{p.payerName}</span>
                    ) : (
                      <span className="text-muted-foreground">-</span>
                    )}
                  </TableCell>
                  <TableCell>
                    {p.matched ? (
                      <Badge variant="default" className="bg-green-600">已配對</Badge>
                    ) : (
                      <Badge variant="outline" className="text-amber-600 border-amber-300">未配對</Badge>
                    )}
                  </TableCell>
                  <TableCell>
                    <Badge variant="secondary">{p.source}</Badge>
                  </TableCell>
                  <TableCell className="text-right">
                    {p.matched ? (
                      <Button
                        variant="ghost"
                        size="sm"
                        className="text-red-500 hover:text-red-700"
                        onClick={() => handleUnmatch(p.id)}
                      >
                        <X className="size-3.5 mr-1" />
                        解除
                      </Button>
                    ) : (
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => openMatchDialog(p)}
                      >
                        <Link2 className="size-3.5 mr-1" />
                        配對
                      </Button>
                    )}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}

      {/* Add Payment Dialog */}
      <Dialog open={addDialogOpen} onOpenChange={setAddDialogOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>手動新增繳費紀錄</DialogTitle>
          </DialogHeader>
          <div className="grid gap-4 py-4">
            <div className="grid gap-2">
              <Label>繳費人姓名</Label>
              <Input
                value={payerName}
                onChange={(e) => setPayerName(e.target.value)}
                placeholder="選填，可後續配對"
              />
            </div>
            <div className="grid gap-2">
              <Label>金額 *</Label>
              <Input
                type="number"
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                placeholder="請輸入金額"
                min={0}
              />
            </div>
            <div className="grid gap-2">
              <Label>繳費日期</Label>
              <Input
                type="date"
                value={paymentDate}
                onChange={(e) => setPaymentDate(e.target.value)}
              />
            </div>
          </div>
          <DialogFooter>
            <DialogClose className={buttonVariants({ variant: "outline" })}>取消</DialogClose>
            <Button onClick={handleAddPayment}>新增</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* CSV Import Dialog */}
      <Dialog open={csvDialogOpen} onOpenChange={setCsvDialogOpen}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>匯入藍新金流交易紀錄</DialogTitle>
          </DialogHeader>
          <div className="grid gap-4 py-4">
            <div className="rounded-lg border-2 border-dashed p-8 text-center">
              <Upload className="size-8 mx-auto text-muted-foreground mb-3" />
              <p className="text-sm font-medium mb-1">選擇藍新匯出的 CSV 檔案</p>
              <p className="text-xs text-muted-foreground mb-4">
                從藍新金流後台匯出「交易紀錄 CSV」，系統將自動解析
              </p>
              <input
                ref={fileInputRef}
                type="file"
                accept=".csv"
                onChange={handleCsvFileUpload}
                className="hidden"
              />
              <Button
                variant="outline"
                onClick={() => fileInputRef.current?.click()}
                disabled={importing}
              >
                {importing ? "匯入中..." : "選擇檔案"}
              </Button>
            </div>
            <div className="text-xs text-muted-foreground space-y-1">
              <p>自動解析欄位：訂單編號、金額、支付方式、支付日期</p>
              <p>僅匯入「已付款」的交易紀錄</p>
              <p>重複的訂單編號會自動略過</p>
            </div>
          </div>
          <DialogFooter>
            <DialogClose className={buttonVariants({ variant: "outline" })}>關閉</DialogClose>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Match Dialog */}
      <Dialog open={matchDialogOpen} onOpenChange={setMatchDialogOpen}>
        <DialogContent className="max-w-lg max-h-[80vh] overflow-hidden flex flex-col">
          <DialogHeader>
            <DialogTitle>配對繳費紀錄</DialogTitle>
          </DialogHeader>
          {selectedPayment && (
            <div className="rounded-lg bg-muted p-3 text-sm">
              <div className="flex justify-between">
                <span>金額：<strong>{selectedPayment.amount.toLocaleString()} 元</strong></span>
                <span>日期：{formatDate(selectedPayment.paymentDate)}</span>
              </div>
              {selectedPayment.paymentMethod && (
                <div className="text-muted-foreground mt-1">支付方式：{selectedPayment.paymentMethod}</div>
              )}
            </div>
          )}
          <div className="relative">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 size-4 text-muted-foreground" />
            <Input
              placeholder="搜尋保戶姓名或身分證字號..."
              value={matchSearch}
              onChange={(e) => setMatchSearch(e.target.value)}
              className="pl-9"
            />
          </div>
          <div className="flex-1 overflow-y-auto min-h-0 max-h-[400px] border rounded-lg">
            {matchLoading ? (
              <div className="py-8 text-center text-muted-foreground">載入中...</div>
            ) : matchedInsureds.length === 0 ? (
              <div className="py-8 text-center text-muted-foreground">找不到保戶</div>
            ) : (
              <div className="divide-y">
                {matchedInsureds.map((ins) => (
                  <div
                    key={ins.id}
                    className="flex items-center justify-between px-4 py-3 hover:bg-muted/50 cursor-pointer"
                    onClick={() => handleMatch(ins.id)}
                  >
                    <div>
                      <div className="font-medium">{ins.name}</div>
                      <div className="text-xs text-muted-foreground">
                        {ins.idNumber} · {ins.organizationName || "個人保戶"}
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      <Badge variant="outline" className="text-xs">{ins.status}</Badge>
                      <Button size="sm" variant="ghost">選擇</Button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </DialogContent>
      </Dialog>
    </div>
  )
}
