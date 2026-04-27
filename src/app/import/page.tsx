"use client"

import { useEffect, useState, useRef } from "react"
import { Button } from "@/components/ui/button"
import { Label } from "@/components/ui/label"
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from "@/components/ui/select"
import { toast } from "sonner"
import { Upload, FileSpreadsheet, CheckCircle2, AlertTriangle } from "lucide-react"

interface Organization {
  id: string
  name: string
}

interface ImportResult {
  insureds: { created: number; updated: number; skipped: number }
  policies: { added: number; removed: number }
  errors: { row: number; error: string }[]
}

export default function ImportPage() {
  const [orgs, setOrgs] = useState<Organization[]>([])
  const [selectedOrg, setSelectedOrg] = useState<string>("")
  const [importing, setImporting] = useState(false)
  const [result, setResult] = useState<ImportResult | null>(null)
  const fileInputRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    fetch("/api/organizations")
      .then(res => res.json())
      .then(data => setOrgs(data))
      .catch(() => toast.error("無法載入單位列表"))
  }, [])

  const handleImport = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return

    if (!selectedOrg) {
      toast.error("請先選擇所屬單位")
      if (fileInputRef.current) fileInputRef.current.value = ""
      return
    }

    setImporting(true)
    setResult(null)

    try {
      const formData = new FormData()
      formData.append("file", file)
      formData.append("organizationId", selectedOrg)

      const res = await fetch("/api/import/roster", {
        method: "POST",
        body: formData,
      })

      if (!res.ok) {
        const data = await res.json().catch(() => ({}))
        throw new Error(data.error || "匯入失敗")
      }

      const data = await res.json()
      setResult(data)
      toast.success(`匯入完成：新增 ${data.insureds.created} 位保戶`)
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "匯入失敗")
    } finally {
      setImporting(false)
      if (fileInputRef.current) fileInputRef.current.value = ""
    }
  }

  return (
    <div className="space-y-6 max-w-2xl">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">歷史資料匯入</h1>
        <p className="text-sm text-muted-foreground mt-1">
          從 Excel 投保清冊匯入保戶資料與保單紀錄
        </p>
      </div>

      {/* Organization Selection */}
      <div className="grid gap-2">
        <Label>所屬單位 *</Label>
        <Select value={selectedOrg} onValueChange={(val) => setSelectedOrg(val ?? "")}>
          <SelectTrigger className="w-[300px]">
            <SelectValue placeholder="請選擇單位" />
          </SelectTrigger>
          <SelectContent>
            {orgs.map(org => (
              <SelectItem key={org.id} value={org.id}>{org.name}</SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      {/* Upload Area */}
      <div className="rounded-lg border-2 border-dashed p-12 text-center">
        <FileSpreadsheet className="size-12 mx-auto text-muted-foreground mb-4" />
        <p className="text-lg font-medium mb-2">上傳投保清冊 Excel</p>
        <p className="text-sm text-muted-foreground mb-6">
          支援格式：.xlsx（如「愛長照投保清冊總表」）
        </p>
        <input
          ref={fileInputRef}
          type="file"
          accept=".xlsx,.xls"
          onChange={handleImport}
          className="hidden"
        />
        <Button
          size="lg"
          onClick={() => fileInputRef.current?.click()}
          disabled={importing || !selectedOrg}
        >
          <Upload className="size-4 mr-2" />
          {importing ? "匯入中..." : "選擇檔案並匯入"}
        </Button>
      </div>

      {/* Expected Format */}
      <div className="rounded-lg border p-4">
        <h3 className="font-medium mb-2">預期 Excel 格式</h3>
        <div className="text-sm text-muted-foreground space-y-1">
          <p>系統會自動辨識以下欄位：</p>
          <ul className="list-disc list-inside ml-2 space-y-0.5">
            <li>編號、姓名、ID（身分證字號）、生日、地址</li>
            <li>送件日、生效日、金額</li>
            <li>內部備註（含退保日期）、退保應退金額、需繳金額</li>
          </ul>
          <p className="mt-2">生日支援民國年多種格式（如 0750509、75/9/20、94.06.17）</p>
        </div>
      </div>

      {/* Import Results */}
      {result && (
        <div className="rounded-lg border p-6 space-y-4">
          <h3 className="font-semibold text-lg flex items-center gap-2">
            <CheckCircle2 className="size-5 text-green-600" />
            匯入結果
          </h3>

          <div className="grid grid-cols-2 gap-4">
            <div className="rounded-lg bg-green-50 p-4">
              <div className="text-2xl font-bold text-green-700">{result.insureds.created}</div>
              <div className="text-sm text-green-600">新增保戶</div>
            </div>
            <div className="rounded-lg bg-blue-50 p-4">
              <div className="text-2xl font-bold text-blue-700">{result.insureds.updated}</div>
              <div className="text-sm text-blue-600">更新保戶</div>
            </div>
            <div className="rounded-lg bg-purple-50 p-4">
              <div className="text-2xl font-bold text-purple-700">{result.policies.added}</div>
              <div className="text-sm text-purple-600">加保紀錄</div>
            </div>
            <div className="rounded-lg bg-orange-50 p-4">
              <div className="text-2xl font-bold text-orange-700">{result.policies.removed}</div>
              <div className="text-sm text-orange-600">退保紀錄</div>
            </div>
          </div>

          {result.insureds.skipped > 0 && (
            <p className="text-sm text-muted-foreground">
              略過 {result.insureds.skipped} 位已存在的保戶（無需更新）
            </p>
          )}

          {result.errors.length > 0 && (
            <div className="space-y-2">
              <h4 className="font-medium text-red-600 flex items-center gap-1">
                <AlertTriangle className="size-4" />
                {result.errors.length} 筆錯誤
              </h4>
              <div className="max-h-40 overflow-y-auto text-sm space-y-1">
                {result.errors.map((err, i) => (
                  <div key={i} className="text-red-600">
                    第 {err.row} 列：{err.error}
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  )
}
