"use client"

import { useEffect, useState } from "react"
import { useRouter } from "next/navigation"
import { Button, buttonVariants } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Textarea } from "@/components/ui/textarea"
import {
  Table, TableBody, TableCell, TableHead, TableHeader, TableRow,
} from "@/components/ui/table"
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter, DialogClose,
} from "@/components/ui/dialog"
import { toast } from "sonner"
import { Plus, Search } from "lucide-react"

interface Organization {
  id: string
  name: string
  address: string | null
  contactName: string | null
  contactPhone: string | null
  contactLine: string | null
  availableCredit: number
  notes: string | null
  createdAt: string
  insuredCount: number
}

const emptyForm = {
  name: "",
  address: "",
  contactName: "",
  contactPhone: "",
  contactLine: "",
  notes: "",
}

export default function OrganizationsPage() {
  const router = useRouter()
  const [orgs, setOrgs] = useState<Organization[]>([])
  const [loading, setLoading] = useState(true)
  const [search, setSearch] = useState("")
  const [dialogOpen, setDialogOpen] = useState(false)
  const [editingId, setEditingId] = useState<string | null>(null)
  const [form, setForm] = useState(emptyForm)

  const fetchOrgs = async () => {
    try {
      const res = await fetch("/api/organizations")
      if (!res.ok) throw new Error("載入失敗")
      const data = await res.json()
      setOrgs(data)
    } catch {
      toast.error("無法載入單位列表")
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => { fetchOrgs() }, [])

  const filtered = orgs.filter((o) =>
    o.name.toLowerCase().includes(search.toLowerCase())
  )

  const openCreate = () => {
    setEditingId(null)
    setForm(emptyForm)
    setDialogOpen(true)
  }

  const openEdit = (org: Organization) => {
    setEditingId(org.id)
    setForm({
      name: org.name,
      address: org.address ?? "",
      contactName: org.contactName ?? "",
      contactPhone: org.contactPhone ?? "",
      contactLine: org.contactLine ?? "",
      notes: org.notes ?? "",
    })
    setDialogOpen(true)
  }

  const handleSubmit = async () => {
    if (!form.name.trim()) {
      toast.error("請輸入單位名稱")
      return
    }

    try {
      if (editingId) {
        const res = await fetch(`/api/organizations/${editingId}`, {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(form),
        })
        if (!res.ok) throw new Error()
        toast.success("單位已更新")
      } else {
        const res = await fetch("/api/organizations", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(form),
        })
        if (!res.ok) throw new Error()
        toast.success("單位已建立")
      }
      setDialogOpen(false)
      fetchOrgs()
    } catch {
      toast.error(editingId ? "更新失敗" : "建立失敗")
    }
  }

  const updateField = (field: string, value: string) => {
    setForm((prev) => ({ ...prev, [field]: value }))
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-bold tracking-tight">單位管理</h1>
        <Button onClick={openCreate}>
          <Plus className="size-4 mr-1" />
          新增單位
        </Button>
      </div>

      {/* Search */}
      <div className="relative max-w-sm">
        <Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
        <Input
          placeholder="搜尋單位名稱..."
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          className="pl-9"
        />
      </div>

      {/* Table */}
      {loading ? (
        <div className="py-12 text-center text-muted-foreground">載入中...</div>
      ) : filtered.length === 0 ? (
        <div className="py-12 text-center text-muted-foreground">
          {search ? "找不到符合條件的單位" : "尚無單位資料，請點擊「新增單位」開始"}
        </div>
      ) : (
        <div className="rounded-lg border bg-white">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>單位名稱</TableHead>
                <TableHead>聯絡人</TableHead>
                <TableHead>電話</TableHead>
                <TableHead className="text-right">可用額度</TableHead>
                <TableHead className="text-right">人數</TableHead>
                <TableHead className="text-right">操作</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {filtered.map((org) => (
                <TableRow key={org.id}>
                  <TableCell className="font-medium">{org.name}</TableCell>
                  <TableCell>{org.contactName ?? "-"}</TableCell>
                  <TableCell>{org.contactPhone ?? "-"}</TableCell>
                  <TableCell className="text-right">
                    {org.availableCredit.toLocaleString()} 元
                  </TableCell>
                  <TableCell className="text-right">{org.insuredCount}</TableCell>
                  <TableCell className="text-right">
                    <div className="flex justify-end gap-2">
                      <Button variant="outline" size="sm" onClick={() => openEdit(org)}>
                        編輯
                      </Button>
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => router.push(`/organizations/${org.id}`)}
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
            <DialogTitle>{editingId ? "編輯單位" : "新增單位"}</DialogTitle>
          </DialogHeader>
          <div className="grid gap-4 py-4">
            <div className="grid gap-2">
              <Label>單位名稱 *</Label>
              <Input
                value={form.name}
                onChange={(e) => updateField("name", e.target.value)}
                placeholder="請輸入單位名稱"
              />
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
                <Label>聯絡人</Label>
                <Input
                  value={form.contactName}
                  onChange={(e) => updateField("contactName", e.target.value)}
                  placeholder="聯絡人姓名"
                />
              </div>
              <div className="grid gap-2">
                <Label>電話</Label>
                <Input
                  value={form.contactPhone}
                  onChange={(e) => updateField("contactPhone", e.target.value)}
                  placeholder="聯絡電話"
                />
              </div>
            </div>
            <div className="grid gap-2">
              <Label>LINE ID</Label>
              <Input
                value={form.contactLine}
                onChange={(e) => updateField("contactLine", e.target.value)}
                placeholder="LINE ID"
              />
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
