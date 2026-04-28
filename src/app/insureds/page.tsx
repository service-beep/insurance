"use client"

import { useEffect, useState } from "react"
import { useRouter } from "next/navigation"
import { Button, buttonVariants } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Badge } from "@/components/ui/badge"
import { Checkbox } from "@/components/ui/checkbox"
import { Textarea } from "@/components/ui/textarea"
import {
  Table, TableBody, TableCell, TableHead, TableHeader, TableRow,
} from "@/components/ui/table"
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter, DialogClose,
} from "@/components/ui/dialog"
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from "@/components/ui/select"
import { toast } from "sonner"
import { Plus, Search } from "lucide-react"
import { validateIdNumber } from "@/lib/id-number"

interface Insured {
  id: string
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
  notes: string | null
  createdAt: string
  effectiveDate: string | null
  expiryDate: string | null
}

interface Organization {
  id: string
  name: string
}

const STATUS_LIST = [
  "待繳費", "已繳費待交件", "已交件待審核", "待加保", "已生效", "已退保",
]

const statusBadgeClass: Record<string, string> = {
  "待繳費": "bg-gray-100 text-gray-700 border-gray-200",
  "已繳費待交件": "bg-yellow-50 text-yellow-700 border-yellow-200",
  "已交件待審核": "bg-blue-50 text-blue-700 border-blue-200",
  "待加保": "bg-orange-50 text-orange-700 border-orange-200",
  "已生效": "bg-green-50 text-green-700 border-green-200",
  "已退保": "bg-red-50 text-red-700 border-red-200",
}

const emptyForm = {
  name: "",
  idNumber: "",
  birthday: "",
  address: "",
  phone: "",
  email: "",
  storeOrderNo: "",
  hasInsuranceCert: false,
  hasLine: false,
  organizationId: "",
  notes: "",
}

function formatDate(iso: string) {
  if (!iso) return "-"
  return new Date(iso).toLocaleDateString("zh-TW")
}

export default function InsuredsPage() {
  const router = useRouter()
  const [insureds, setInsureds] = useState<Insured[]>([])
  const [orgs, setOrgs] = useState<Organization[]>([])
  const [loading, setLoading] = useState(true)
  const [search, setSearch] = useState("")
  const [filterYear, setFilterYear] = useState<string>("")
  const [availableYears, setAvailableYears] = useState<string[]>([])
  const [filterStatus, setFilterStatus] = useState<string>("")
  const [filterOrg, setFilterOrg] = useState<string>("")
  const [dialogOpen, setDialogOpen] = useState(false)
  const [editingId, setEditingId] = useState<string | null>(null)
  const [form, setForm] = useState(emptyForm)
  const [idError, setIdError] = useState("")

  const fetchInsureds = async () => {
    try {
      const params = new URLSearchParams()
      if (filterYear) params.set("year", filterYear)
      if (filterStatus) params.set("status", filterStatus)
      if (filterOrg) params.set("organizationId", filterOrg)
      const res = await fetch(`/api/insureds?${params}`)
      if (!res.ok) throw new Error()
      setInsureds(await res.json())
    } catch {
      toast.error("無法載入保戶列表")
    } finally {
      setLoading(false)
    }
  }

  const fetchOrgs = async () => {
    try {
      const res = await fetch("/api/organizations")
      if (res.ok) setOrgs(await res.json())
    } catch { /* silent */ }
  }

  const fetchYears = async () => {
    try {
      const res = await fetch("/api/insureds/years")
      if (res.ok) {
        const years = await res.json()
        setAvailableYears(years)
        // Default to latest year
        if (years.length > 0 && !filterYear) {
          setFilterYear(years[0])
        }
      }
    } catch { /* silent */ }
  }

  useEffect(() => { fetchOrgs(); fetchYears() }, [])
  useEffect(() => { fetchInsureds() }, [filterYear, filterStatus, filterOrg])

  const filtered = insureds.filter((ins) => {
    const q = search.toLowerCase()
    return (
      ins.name.toLowerCase().includes(q) ||
      ins.idNumber.toLowerCase().includes(q)
    )
  })

  const openCreate = () => {
    setEditingId(null)
    setForm(emptyForm)
    setIdError("")
    setDialogOpen(true)
  }

  const openEdit = (ins: Insured) => {
    setEditingId(ins.id)
    setForm({
      name: ins.name,
      idNumber: ins.idNumber,
      birthday: ins.birthday ?? "",
      address: ins.address ?? "",
      phone: ins.phone ?? "",
      email: ins.email ?? "",
      storeOrderNo: ins.storeOrderNo ?? "",
      hasInsuranceCert: ins.hasInsuranceCert === 1,
      hasLine: ins.hasLine === 1,
      organizationId: ins.organizationId ?? "",
      notes: ins.notes ?? "",
    })
    setIdError("")
    setDialogOpen(true)
  }

  const handleIdChange = (val: string) => {
    setForm((prev) => ({ ...prev, idNumber: val }))
    if (val.length === 10) {
      const result = validateIdNumber(val)
      setIdError(result.valid ? "" : (result.error ?? "格式不正確"))
    } else {
      setIdError("")
    }
  }

  const handleSubmit = async () => {
    if (!form.name.trim()) {
      toast.error("請輸入姓名")
      return
    }
    if (!form.idNumber.trim()) {
      toast.error("請輸入身分證字號")
      return
    }
    // Only validate ID format for new records, not edits (existing data may have non-standard IDs)
    if (!editingId) {
      const validation = validateIdNumber(form.idNumber)
      if (!validation.valid) {
        toast.error(validation.error ?? "身分證字號格式不正確")
        return
      }
    }

    try {
      if (editingId) {
        const res = await fetch(`/api/insureds/${editingId}`, {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(form),
        })
        if (!res.ok) throw new Error()
        toast.success("保戶已更新")
      } else {
        const res = await fetch("/api/insureds", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(form),
        })
        if (!res.ok) throw new Error()
        toast.success("保戶已建立")
      }
      setDialogOpen(false)
      fetchInsureds()
    } catch {
      toast.error(editingId ? "更新失敗" : "建立失敗")
    }
  }

  const updateField = (field: string, value: string | boolean) => {
    setForm((prev) => ({ ...prev, [field]: value }))
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-bold tracking-tight">保戶管理</h1>
      </div>

      {/* Year Tabs */}
      {availableYears.length > 0 && (
        <div className="flex items-center gap-2">
          <span className="text-sm text-muted-foreground mr-1">保險年度：</span>
          {availableYears.map((year) => (
            <button
              key={year}
              type="button"
              onClick={() => setFilterYear(year)}
              className={`rounded-lg px-4 py-2 text-sm font-medium transition-colors ${
                filterYear === year
                  ? "bg-primary text-primary-foreground shadow-sm"
                  : "bg-muted text-muted-foreground hover:bg-muted/80"
              }`}
            >
              {year} 年度
            </button>
          ))}
          <button
            type="button"
            onClick={() => setFilterYear("")}
            className={`rounded-lg px-4 py-2 text-sm font-medium transition-colors ${
              !filterYear
                ? "bg-primary text-primary-foreground shadow-sm"
                : "bg-muted text-muted-foreground hover:bg-muted/80"
            }`}
          >
            全部
          </button>
          {filterYear && (
            <span className="ml-2 text-sm text-muted-foreground">
              （{filterYear}/1/23 ~ {parseInt(filterYear) + 1}/1/23）
            </span>
          )}
        </div>
      )}

      {/* Filters */}
      <div className="flex flex-wrap items-center gap-3">
        <div className="relative max-w-sm flex-1">
          <Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            placeholder="搜尋姓名或身分證字號..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="pl-9"
          />
        </div>
        <Select value={filterStatus} onValueChange={(val) => setFilterStatus(val ?? "")}>
          <SelectTrigger className="w-[160px]">
            <SelectValue placeholder="所有狀態" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="">所有狀態</SelectItem>
            {STATUS_LIST.map((s) => (
              <SelectItem key={s} value={s}>{s}</SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Select value={filterOrg} onValueChange={(val) => setFilterOrg(val ?? "")}>
          <SelectTrigger className="w-[180px]">
            <SelectValue placeholder="所有單位" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="">所有單位</SelectItem>
            {orgs.map((o) => (
              <SelectItem key={o.id} value={o.id}>{o.name}</SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      {/* Table */}
      {loading ? (
        <div className="py-12 text-center text-muted-foreground">載入中...</div>
      ) : filtered.length === 0 ? (
        <div className="py-12 text-center text-muted-foreground">
          {search || filterStatus || filterOrg
            ? "找不到符合條件的保戶"
            : "尚無保戶資料，請點擊「新增保戶」開始"}
        </div>
      ) : (
        <div className="rounded-lg border bg-white">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>姓名</TableHead>
                <TableHead>身分證字號</TableHead>
                <TableHead>所屬單位</TableHead>
                <TableHead>生效日</TableHead>
                <TableHead>到期日</TableHead>
                <TableHead>狀態</TableHead>
                <TableHead className="text-right">操作</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {filtered.map((ins) => (
                <TableRow key={ins.id}>
                  <TableCell className="font-medium">{ins.name}</TableCell>
                  <TableCell>{ins.idNumber}</TableCell>
                  <TableCell>{ins.organizationName ?? "-"}</TableCell>
                  <TableCell>{ins.effectiveDate ? formatDate(ins.effectiveDate) : "-"}</TableCell>
                  <TableCell>{ins.expiryDate ? formatDate(ins.expiryDate) : "-"}</TableCell>
                  <TableCell>
                    <span
                      className={`inline-flex items-center rounded-full border px-2 py-0.5 text-xs font-medium ${statusBadgeClass[ins.status] ?? "bg-gray-100 text-gray-700"}`}
                    >
                      {ins.status}
                    </span>
                  </TableCell>
                  <TableCell className="text-right">
                    <div className="flex justify-end gap-2">
                      <Button variant="outline" size="sm" onClick={() => openEdit(ins)}>
                        編輯
                      </Button>
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => router.push(`/insureds/${ins.id}`)}
                      >
                        查看
                      </Button>
                    </div>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}

      {/* Create / Edit Dialog */}
      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{editingId ? "編輯保戶" : "新增保戶"}</DialogTitle>
          </DialogHeader>
          <div className="grid gap-4 py-4">
            <div className="grid grid-cols-2 gap-4">
              <div className="grid gap-2">
                <Label>姓名 *</Label>
                <Input
                  value={form.name}
                  onChange={(e) => updateField("name", e.target.value)}
                  placeholder="請輸入姓名"
                />
              </div>
              <div className="grid gap-2">
                <Label>身分證字號 *</Label>
                <Input
                  value={form.idNumber}
                  onChange={(e) => handleIdChange(e.target.value.toUpperCase())}
                  placeholder="A123456789"
                  maxLength={10}
                />
                {idError && (
                  <p className="text-xs text-destructive">{idError}</p>
                )}
              </div>
            </div>
            <div className="grid grid-cols-2 gap-4">
              <div className="grid gap-2">
                <Label>生日</Label>
                <Input
                  type="date"
                  value={form.birthday}
                  onChange={(e) => updateField("birthday", e.target.value)}
                />
              </div>
              <div className="grid gap-2">
                <Label>所屬單位</Label>
                <Select
                  value={form.organizationId}
                  onValueChange={(val) => updateField("organizationId", val ?? "")}
                >
                  <SelectTrigger className="w-full">
                    <SelectValue placeholder="請選擇單位" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="">不指定</SelectItem>
                    {orgs.map((o) => (
                      <SelectItem key={o.id} value={o.id}>{o.name}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>
            <div className="grid gap-2">
              <Label>地址</Label>
              <Input
                value={form.address}
                onChange={(e) => updateField("address", e.target.value)}
                placeholder="請輸入地址"
              />
            </div>
            <div className="grid grid-cols-2 gap-4">
              <div className="grid gap-2">
                <Label>電話</Label>
                <Input
                  value={form.phone}
                  onChange={(e) => updateField("phone", e.target.value)}
                  placeholder="0912-345-678"
                />
              </div>
              <div className="grid gap-2">
                <Label>Email</Label>
                <Input
                  type="email"
                  value={form.email}
                  onChange={(e) => updateField("email", e.target.value)}
                  placeholder="example@mail.com"
                />
              </div>
            </div>
            <div className="grid gap-2">
              <Label>商店訂單編號</Label>
              <Input
                value={form.storeOrderNo}
                onChange={(e) => updateField("storeOrderNo", e.target.value)}
                placeholder="例：202604280001"
              />
            </div>
            <div className="flex items-center gap-6">
              <label className="flex items-center gap-2 text-sm cursor-pointer">
                <Checkbox
                  checked={form.hasInsuranceCert}
                  onCheckedChange={(v) => updateField("hasInsuranceCert", v === true)}
                />
                <span>已收到加保證明單</span>
              </label>
              <label className="flex items-center gap-2 text-sm cursor-pointer">
                <Checkbox
                  checked={form.hasLine}
                  onCheckedChange={(v) => updateField("hasLine", v === true)}
                />
                <span>已加 LINE</span>
              </label>
            </div>
            <div className="grid gap-2">
              <Label>備註</Label>
              <Textarea
                value={form.notes}
                onChange={(e) => updateField("notes", e.target.value)}
                placeholder="備註事項"
                rows={3}
              />
            </div>
          </div>
          <DialogFooter>
            <DialogClose className={buttonVariants({ variant: "outline" })}>取消</DialogClose>
            <Button onClick={handleSubmit}>
              {editingId ? "儲存" : "建立"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
