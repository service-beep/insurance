"use client"

import { useEffect, useState, useCallback } from "react"
import { Button, buttonVariants } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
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
import { Search, CheckCircle2, XCircle, Cloud, ExternalLink, Plus } from "lucide-react"

interface DocInfo {
  id: string
  type: string
  filePath: string
  ocrResult: string | null
  verified: number
  verifiedAt: string | null
  uploadedAt: string
}

interface InsuredDoc {
  id: string
  name: string
  idNumber: string
  organizationId: string | null
  organizationName: string | null
  status: string
  uploadToken: string | null
  cloudLink: string | null
  documentsUploadedAt: string | null
  documents: DocInfo[]
}

type DocStatus = "未上傳" | "已上傳" | "審核通過"

function formatDate(iso: string | null) {
  if (!iso) return "-"
  return new Date(iso).toLocaleDateString("zh-TW")
}

function getDocStatus(ins: InsuredDoc): DocStatus {
  const allVerified = ins.documents?.length >= 3 && ins.documents.every(d => d.verified === 1)
  if (allVerified || ins.status === "待加保" || ins.status === "已生效") return "審核通過"
  if (ins.documentsUploadedAt || ins.documents?.length > 0) return "已上傳"
  return "未上傳"
}

export default function DocumentsPage() {
  const [insureds, setInsureds] = useState<InsuredDoc[]>([])
  const [loading, setLoading] = useState(true)
  const [filterStatus, setFilterStatus] = useState<string>("")
  const [searchText, setSearchText] = useState("")
  const [cloudLinkOpen, setCloudLinkOpen] = useState(false)
  const [cloudLinkTarget, setCloudLinkTarget] = useState<InsuredDoc | null>(null)
  const [cloudLinkValue, setCloudLinkValue] = useState("")

  const fetchData = useCallback(async () => {
    try {
      const res = await fetch("/api/documents/review")
      if (!res.ok) {
        const res2 = await fetch("/api/insureds")
        if (!res2.ok) throw new Error()
        setInsureds(await res2.json())
        return
      }
      setInsureds(await res.json())
    } catch {
      toast.error("無法載入資料")
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => { fetchData() }, [fetchData])

  // Update document status for an insured
  const handleStatusChange = async (ins: InsuredDoc, newStatus: DocStatus) => {
    try {
      if (newStatus === "審核通過") {
        // Approve all documents and update insured status to 待加保
        const res = await fetch("/api/documents/approve-all", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ insuredId: ins.id }),
        })
        if (!res.ok) throw new Error()

        // Also update insured status to 待加保
        await fetch(`/api/insureds/${ins.id}`, {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ status: "待加保" }),
        })

        toast.success("已審核通過，狀態更新為「待加保」")
      } else if (newStatus === "已上傳") {
        // Set documents_uploaded_at if not already set
        if (!ins.documentsUploadedAt) {
          await fetch(`/api/insureds/${ins.id}`, {
            method: "PUT",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              status: "已交件待審核",
              documentsUploadedAt: new Date().toISOString(),
            }),
          })
        }
        toast.success("已標記為「已上傳」")
      } else {
        // 未上傳 - reset
        await fetch(`/api/insureds/${ins.id}`, {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            status: "已繳費待交件",
            documentsUploadedAt: null,
          }),
        })
        toast.success("已標記為「未上傳」")
      }
      fetchData()
    } catch {
      toast.error("操作失敗")
    }
  }

  // Cloud link dialog
  const openCloudLinkDialog = (ins: InsuredDoc) => {
    setCloudLinkTarget(ins)
    setCloudLinkValue(ins.cloudLink || "")
    setCloudLinkOpen(true)
  }

  const saveCloudLink = async () => {
    if (!cloudLinkTarget) return
    try {
      const res = await fetch(`/api/insureds/${cloudLinkTarget.id}`, {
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

  const filtered = insureds.filter((ins) => {
    if (filterStatus) {
      const docStatus = getDocStatus(ins)
      if (filterStatus === "已上傳" && docStatus !== "已上傳") return false
      if (filterStatus === "未上傳" && docStatus !== "未上傳") return false
      if (filterStatus === "審核通過" && docStatus !== "審核通過") return false
    }
    if (searchText) {
      const q = searchText.toLowerCase()
      if (!ins.name.toLowerCase().includes(q) && !ins.idNumber.toLowerCase().includes(q)) return false
    }
    return true
  })

  const stats = {
    total: insureds.length,
    uploaded: insureds.filter(i => getDocStatus(i) === "已上傳").length,
    approved: insureds.filter(i => getDocStatus(i) === "審核通過").length,
    notUploaded: insureds.filter(i => getDocStatus(i) === "未上傳").length,
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">證件管理</h1>
          <p className="text-sm text-muted-foreground mt-1">
            共 {stats.total} 位保戶 · 已上傳 {stats.uploaded} · 審核通過 {stats.approved} · 未上傳 {stats.notUploaded}
          </p>
        </div>
      </div>

      {/* Filters */}
      <div className="flex items-center gap-3 flex-wrap">
        <div className="relative flex-1 max-w-xs">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 size-4 text-muted-foreground" />
          <Input
            placeholder="搜尋姓名或身分證字號..."
            value={searchText}
            onChange={(e) => setSearchText(e.target.value)}
            className="pl-9"
          />
        </div>
        <Select value={filterStatus} onValueChange={(val) => setFilterStatus(val ?? "")}>
          <SelectTrigger className="w-[160px]">
            <SelectValue placeholder="所有狀態" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="">所有狀態</SelectItem>
            <SelectItem value="未上傳">未上傳</SelectItem>
            <SelectItem value="已上傳">已上傳</SelectItem>
            <SelectItem value="審核通過">審核通過</SelectItem>
          </SelectContent>
        </Select>
      </div>

      {/* Table */}
      {loading ? (
        <div className="py-12 text-center text-muted-foreground">載入中...</div>
      ) : filtered.length === 0 ? (
        <div className="py-12 text-center text-muted-foreground">
          找不到符合條件的保戶
        </div>
      ) : (
        <div className="rounded-lg border bg-white">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>姓名</TableHead>
                <TableHead>身分證字號</TableHead>
                <TableHead>所屬單位</TableHead>
                <TableHead>身分證正</TableHead>
                <TableHead>身分證反</TableHead>
                <TableHead>居服員證</TableHead>
                <TableHead>上傳日期</TableHead>
                <TableHead>雲端連結</TableHead>
                <TableHead>證件狀態</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {filtered.map((ins) => {
                const docTypes = new Set(ins.documents?.map(d => d.type) || [])
                const currentStatus = getDocStatus(ins)
                return (
                  <TableRow key={ins.id}>
                    <TableCell className="font-medium">{ins.name}</TableCell>
                    <TableCell className="font-mono text-sm">{ins.idNumber}</TableCell>
                    <TableCell>{ins.organizationName ?? "-"}</TableCell>
                    <TableCell>
                      {docTypes.has("id_front") ? (
                        <CheckCircle2 className="size-4 text-green-600" />
                      ) : (
                        <XCircle className="size-4 text-muted-foreground/30" />
                      )}
                    </TableCell>
                    <TableCell>
                      {docTypes.has("id_back") ? (
                        <CheckCircle2 className="size-4 text-green-600" />
                      ) : (
                        <XCircle className="size-4 text-muted-foreground/30" />
                      )}
                    </TableCell>
                    <TableCell>
                      {docTypes.has("care_cert") ? (
                        <CheckCircle2 className="size-4 text-green-600" />
                      ) : (
                        <XCircle className="size-4 text-muted-foreground/30" />
                      )}
                    </TableCell>
                    <TableCell>{formatDate(ins.documentsUploadedAt)}</TableCell>
                    <TableCell>
                      {ins.cloudLink ? (
                        <a
                          href={ins.cloudLink}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 text-blue-600 hover:text-blue-800"
                          title={ins.cloudLink}
                          onClick={(e) => e.stopPropagation()}
                        >
                          <Cloud className="size-4" />
                          <ExternalLink className="size-3" />
                        </a>
                      ) : null}
                      <Button
                        variant="ghost"
                        size="sm"
                        className="ml-1 h-7 px-1.5 text-xs text-muted-foreground"
                        onClick={() => openCloudLinkDialog(ins)}
                      >
                        {ins.cloudLink ? "編輯" : <><Plus className="size-3 mr-0.5" />新增連結</>}
                      </Button>
                    </TableCell>
                    <TableCell>
                      <Select
                        value={currentStatus}
                        onValueChange={(val) => {
                          const newVal = (val ?? "") as DocStatus
                          if (newVal && newVal !== currentStatus) {
                            handleStatusChange(ins, newVal)
                          }
                        }}
                      >
                        <SelectTrigger className="w-[130px] h-8 text-xs">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="未上傳">
                            <Badge variant="outline" className="font-normal">未上傳</Badge>
                          </SelectItem>
                          <SelectItem value="已上傳">
                            <Badge variant="default" className="font-normal">已上傳</Badge>
                          </SelectItem>
                          <SelectItem value="審核通過">
                            <Badge variant="default" className="bg-green-600 font-normal">審核通過</Badge>
                          </SelectItem>
                        </SelectContent>
                      </Select>
                    </TableCell>
                  </TableRow>
                )
              })}
            </TableBody>
          </Table>
        </div>
      )}

      {/* Cloud Link Dialog */}
      <Dialog open={cloudLinkOpen} onOpenChange={setCloudLinkOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>
              雲端連結 — {cloudLinkTarget?.name}
            </DialogTitle>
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
    </div>
  )
}
