"use client"

import { useEffect, useState, useCallback, useRef } from "react"
import { useRouter } from "next/navigation"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Badge } from "@/components/ui/badge"
import {
  Card, CardContent, CardHeader, CardTitle, CardFooter,
} from "@/components/ui/card"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { toast } from "sonner"
import { calculateAddPremium } from "@/lib/premium"
import {
  Upload,
  X,
  CheckCircle2,
  XCircle,
  Loader2,
  Sparkles,
  Plus,
  Trash2,
  AlertTriangle,
  FileCheck,
  FileX,
  Send,
} from "lucide-react"

// ─── Types ──────────────────────────────────────────────────────

type DocTypeKey = "id_front" | "id_back" | "care_cert"

const DOC_TYPE_LABEL_TO_KEY: Record<string, DocTypeKey> = {
  "身分證正面": "id_front",
  "身分證反面": "id_back",
  "居服員證": "care_cert",
}

interface ImageItem {
  id: string
  file: File
  preview: string
  status: "pending" | "processing" | "done" | "error"
  ocrText: string | null
  idNumber: string | null
  name: string | null
  birthday: string | null
  address: string | null
  suggestedType: DocTypeKey | null
  tempFilePath: string | null
}

interface PersonEntry {
  id: string
  name: string
  idNumber: string
  birthday: string
  address: string
  organizationId: string
  docs: {
    id_front: boolean
    id_back: boolean
    care_cert: boolean
  }
  docFiles: {
    id_front: { tempFilePath: string; ocrResult: string } | null
    id_back: { tempFilePath: string; ocrResult: string } | null
    care_cert: { tempFilePath: string; ocrResult: string } | null
  }
  existsInSystem: boolean
  existingInsuredId: string | null
}

interface Organization {
  id: string
  name: string
}

let nextId = 0
function genId() {
  return `img_${Date.now()}_${nextId++}`
}

function genPersonId() {
  return `person_${Date.now()}_${nextId++}`
}

// ─── Main Page ──────────────────────────────────────────────────

export default function PoliciesAddPage() {
  const router = useRouter()

  // ── AI Upload state ──
  const [images, setImages] = useState<ImageItem[]>([])
  const fileInputRef = useRef<HTMLInputElement>(null)
  const dropRef = useRef<HTMLDivElement>(null)

  // ── Person entries (form rows) ──
  const [persons, setPersons] = useState<PersonEntry[]>([])

  // ── Organizations ──
  const [organizations, setOrganizations] = useState<Organization[]>([])

  // ── Insurance period ──
  const [effectiveDate, setEffectiveDate] = useState(
    new Date().toISOString().split("T")[0]
  )
  const [expiryDate, setExpiryDate] = useState("2027-01-23")

  // ── Submit state ──
  const [submitting, setSubmitting] = useState(false)

  // ── Load organizations ──
  useEffect(() => {
    fetch("/api/organizations")
      .then((res) => (res.ok ? res.json() : []))
      .then((data) => {
        if (Array.isArray(data)) {
          setOrganizations(data.map((o: Organization & Record<string, unknown>) => ({ id: o.id, name: o.name })))
        }
      })
      .catch(() => {})
  }, [])

  // ── AI Upload: add files ──
  const addFiles = useCallback((files: FileList | File[]) => {
    const newItems: ImageItem[] = []
    for (const file of Array.from(files)) {
      if (!file.type.startsWith("image/")) continue
      const preview = URL.createObjectURL(file)
      newItems.push({
        id: genId(),
        file,
        preview,
        status: "pending",
        ocrText: null,
        idNumber: null,
        name: null,
        birthday: null,
        address: null,
        suggestedType: null,
        tempFilePath: null,
      })
    }
    setImages((prev) => [...prev, ...newItems])
  }, [])

  // Auto-run OCR when new images are added with "pending" status
  useEffect(() => {
    const pendingItems = images.filter((img) => img.status === "pending")
    if (pendingItems.length === 0) return

    setImages((prev) =>
      prev.map((img) =>
        img.status === "pending" ? { ...img, status: "processing" as const } : img
      )
    )

    for (const item of pendingItems) {
      processOCR(item.id, item.file)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [images.length])

  const processOCR = async (itemId: string, file: File) => {
    try {
      const formData = new FormData()
      formData.append("file", file)

      const res = await fetch("/api/quick-upload/ocr", {
        method: "POST",
        body: formData,
      })

      if (!res.ok) throw new Error("OCR failed")

      const data = await res.json()

      const suggestedTypeKey: DocTypeKey | null = data.suggestedType
        ? DOC_TYPE_LABEL_TO_KEY[data.suggestedType] ?? null
        : null

      const updatedImage: Partial<ImageItem> = {
        status: "done" as const,
        ocrText: data.ocrText,
        idNumber: data.idNumber,
        name: data.name,
        birthday: data.birthday || null,
        address: data.address || null,
        suggestedType: suggestedTypeKey,
        tempFilePath: data.tempFilePath,
      }

      setImages((prev) =>
        prev.map((img) =>
          img.id === itemId ? { ...img, ...updatedImage } : img
        )
      )

      // Auto-merge into person entries
      if (data.idNumber) {
        mergeIntoPerson({
          idNumber: data.idNumber,
          name: data.name || null,
          birthday: data.birthday || null,
          address: data.address || null,
          docType: suggestedTypeKey,
          tempFilePath: data.tempFilePath,
          ocrText: data.ocrText,
          matchedInsured: data.matchedInsured,
        })
      } else if (suggestedTypeKey === "id_back" && data.address) {
        // ID card back typically has no ID number — auto-merge address
        // into the most recent person entry, or the only person entry
        mergeBackAddress({
          address: data.address,
          docType: suggestedTypeKey,
          tempFilePath: data.tempFilePath,
          ocrText: data.ocrText,
        })
      }
    } catch {
      setImages((prev) =>
        prev.map((img) =>
          img.id === itemId ? { ...img, status: "error" as const } : img
        )
      )
    }
  }

  const mergeIntoPerson = useCallback(
    (data: {
      idNumber: string
      name: string | null
      birthday: string | null
      address: string | null
      docType: DocTypeKey | null
      tempFilePath: string | null
      ocrText: string | null
      matchedInsured: { id: string; name: string; idNumber: string; organizationName: string | null } | null
    }) => {
      setPersons((prev) => {
        const existing = prev.find((p) => p.idNumber === data.idNumber)
        if (existing) {
          // Merge into existing person
          return prev.map((p) => {
            if (p.idNumber !== data.idNumber) return p
            const updated = { ...p }
            if (data.name && !p.name) updated.name = data.name
            if (data.birthday && !p.birthday) updated.birthday = data.birthday
            if (data.address && !p.address) updated.address = data.address
            if (data.docType) {
              updated.docs = { ...p.docs, [data.docType]: true }
              updated.docFiles = {
                ...p.docFiles,
                [data.docType]: data.tempFilePath
                  ? { tempFilePath: data.tempFilePath, ocrResult: data.ocrText || "" }
                  : null,
              }
            }
            return updated
          })
        } else {
          // Create new person entry
          const newPerson: PersonEntry = {
            id: genPersonId(),
            name: data.name || "",
            idNumber: data.idNumber,
            birthday: data.birthday || "",
            address: data.address || "",
            organizationId: "",
            docs: {
              id_front: data.docType === "id_front",
              id_back: data.docType === "id_back",
              care_cert: data.docType === "care_cert",
            },
            docFiles: {
              id_front:
                data.docType === "id_front" && data.tempFilePath
                  ? { tempFilePath: data.tempFilePath, ocrResult: data.ocrText || "" }
                  : null,
              id_back:
                data.docType === "id_back" && data.tempFilePath
                  ? { tempFilePath: data.tempFilePath, ocrResult: data.ocrText || "" }
                  : null,
              care_cert:
                data.docType === "care_cert" && data.tempFilePath
                  ? { tempFilePath: data.tempFilePath, ocrResult: data.ocrText || "" }
                  : null,
            },
            existsInSystem: !!data.matchedInsured,
            existingInsuredId: data.matchedInsured?.id || null,
          }
          return [...prev, newPerson]
        }
      })
    },
    []
  )

  // Merge ID-back address into the most recently added person
  // (front + back are typically uploaded together, so the last person is the match)
  const mergeBackAddress = useCallback(
    (data: {
      address: string
      docType: DocTypeKey
      tempFilePath: string | null
      ocrText: string | null
    }) => {
      setPersons((prev) => {
        if (prev.length === 0) return prev
        // Pick the last person entry (most recently added from ID front)
        const target = prev[prev.length - 1]
        return prev.map((p) => {
          if (p.id !== target.id) return p
          return {
            ...p,
            address: data.address || p.address,
            docs: { ...p.docs, [data.docType]: true },
            docFiles: {
              ...p.docFiles,
              [data.docType]: data.tempFilePath
                ? { tempFilePath: data.tempFilePath, ocrResult: data.ocrText || "" }
                : null,
            },
          }
        })
      })
    },
    []
  )

  const removeImage = useCallback((id: string) => {
    setImages((prev) => {
      const item = prev.find((img) => img.id === id)
      if (item) URL.revokeObjectURL(item.preview)
      return prev.filter((img) => img.id !== id)
    })
  }, [])

  // Handle paste from clipboard
  useEffect(() => {
    const handlePaste = (e: ClipboardEvent) => {
      const items = e.clipboardData?.items
      if (!items) return

      const imageFiles: File[] = []
      for (const item of Array.from(items)) {
        if (item.type.startsWith("image/")) {
          const file = item.getAsFile()
          if (file) imageFiles.push(file)
        }
      }
      if (imageFiles.length > 0) {
        e.preventDefault()
        addFiles(imageFiles)
      }
    }

    document.addEventListener("paste", handlePaste)
    return () => document.removeEventListener("paste", handlePaste)
  }, [addFiles])

  // Handle drag & drop
  const handleDragOver = useCallback((e: React.DragEvent) => {
    e.preventDefault()
    e.stopPropagation()
  }, [])

  const handleDrop = useCallback(
    (e: React.DragEvent) => {
      e.preventDefault()
      e.stopPropagation()
      if (e.dataTransfer.files.length > 0) {
        addFiles(e.dataTransfer.files)
      }
    },
    [addFiles]
  )

  // ── Person entry CRUD ──
  const addEmptyPerson = () => {
    const newPerson: PersonEntry = {
      id: genPersonId(),
      name: "",
      idNumber: "",
      birthday: "",
      address: "",
      organizationId: "",
      docs: { id_front: false, id_back: false, care_cert: false },
      docFiles: { id_front: null, id_back: null, care_cert: null },
      existsInSystem: false,
      existingInsuredId: null,
    }
    setPersons((prev) => [...prev, newPerson])
  }

  const removePerson = (id: string) => {
    setPersons((prev) => prev.filter((p) => p.id !== id))
  }

  const updatePerson = (id: string, field: keyof PersonEntry, value: string) => {
    setPersons((prev) =>
      prev.map((p) => (p.id === id ? { ...p, [field]: value } : p))
    )
  }

  // ── Premium calculation ──
  const getPremium = () => {
    if (!effectiveDate || !expiryDate) return { days: 0, premium: 0 }
    return calculateAddPremium(effectiveDate, expiryDate)
  }

  const { days, premium: unitPremium } = getPremium()
  const totalPremium = unitPremium * persons.length

  // ── Submit ──
  const handleSubmit = async () => {
    // Validate
    const invalid = persons.filter((p) => !p.name || !p.idNumber)
    if (invalid.length > 0) {
      toast.error("每位被保險人都需要填寫姓名與身分證字號")
      return
    }
    if (!effectiveDate || !expiryDate) {
      toast.error("請設定生效日與到期日")
      return
    }
    if (persons.length === 0) {
      toast.error("請至少新增一位被保險人")
      return
    }

    setSubmitting(true)
    try {
      const entries = persons.map((p) => {
        const documents: Array<{ type: string; tempFilePath: string; ocrResult: string }> = []
        for (const docKey of ["id_front", "id_back", "care_cert"] as DocTypeKey[]) {
          const docFile = p.docFiles[docKey]
          if (docFile) {
            documents.push({
              type: docKey,
              tempFilePath: docFile.tempFilePath,
              ocrResult: docFile.ocrResult,
            })
          }
        }
        return {
          name: p.name,
          idNumber: p.idNumber,
          birthday: p.birthday || null,
          address: p.address || null,
          organizationId: p.organizationId || null,
          effectiveDate,
          expiryDate,
          documents,
        }
      })

      const res = await fetch("/api/policies/add-with-insured", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ entries }),
      })

      if (!res.ok) {
        const data = await res.json().catch(() => ({}))
        throw new Error(data.error || "加保失敗")
      }

      const result = await res.json()
      toast.success(`已成功加保 ${result.success} 位被保險人`)
      router.push("/insureds")
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "加保作業失敗")
    } finally {
      setSubmitting(false)
    }
  }

  const processingCount = images.filter(
    (img) => img.status === "processing"
  ).length

  // ── Render ──

  return (
    <div className="space-y-8">
      {/* Page Header */}
      <div>
        <h1 className="text-2xl font-bold tracking-tight">加保作業</h1>
        <p className="text-sm text-muted-foreground mt-1">
          上傳證件 → AI 辨識自動填入 → 確認加保
        </p>
      </div>

      {/* ════════ Section A: AI 快速收件 ════════ */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Sparkles className="size-5 text-amber-500" />
            AI 快速收件
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          {/* Drop zone */}
          <div
            ref={dropRef}
            onDragOver={handleDragOver}
            onDrop={handleDrop}
            onClick={() => fileInputRef.current?.click()}
            className="relative cursor-pointer rounded-xl border-2 border-dashed border-muted-foreground/25 bg-muted/30 p-8 text-center transition-colors hover:border-primary/40 hover:bg-muted/50"
          >
            <Upload className="mx-auto size-10 text-muted-foreground/50" />
            <p className="mt-3 text-sm font-medium text-muted-foreground">
              拖放照片到這裡，或點擊選擇檔案
            </p>
            <p className="mt-1 text-xs text-muted-foreground/70">
              也可以直接從 LINE 桌面版截圖後 Ctrl+V / Cmd+V 貼上
            </p>
            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              multiple
              className="hidden"
              onChange={(e) => {
                if (e.target.files && e.target.files.length > 0) {
                  addFiles(e.target.files)
                  e.target.value = ""
                }
              }}
            />
          </div>

          {/* Status bar */}
          {images.length > 0 && (
            <div className="flex items-center gap-3 text-sm text-muted-foreground">
              <span>共 {images.length} 張照片</span>
              {processingCount > 0 && (
                <span className="flex items-center gap-1 text-blue-600">
                  <Loader2 className="size-3.5 animate-spin" />
                  辨識中 {processingCount} 張
                </span>
              )}
            </div>
          )}

          {/* Image thumbnails grid */}
          {images.length > 0 && (
            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-3">
              {images.map((img) => (
                <div
                  key={img.id}
                  className={`relative rounded-lg border-2 overflow-hidden ${
                    img.status === "done"
                      ? "border-green-400"
                      : img.status === "error"
                        ? "border-red-400"
                        : "border-muted"
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => removeImage(img.id)}
                    className="absolute right-1 top-1 z-10 rounded-full bg-white/80 p-0.5 shadow-sm hover:bg-white hover:text-red-500 transition-colors"
                  >
                    <X className="size-3" />
                  </button>
                  <div className="h-20 bg-muted/50 flex items-center justify-center overflow-hidden">
                    <img
                      src={img.preview}
                      alt="Preview"
                      className="max-w-full max-h-full object-contain"
                    />
                  </div>
                  <div className="p-1.5 text-center">
                    {img.status === "processing" && (
                      <Loader2 className="size-3 animate-spin mx-auto text-blue-500" />
                    )}
                    {img.status === "error" && (
                      <XCircle className="size-3 mx-auto text-red-500" />
                    )}
                    {img.status === "done" && (
                      <div className="text-[10px] truncate">
                        {img.idNumber ? (
                          <span className="font-mono text-green-700">{img.idNumber}</span>
                        ) : img.address ? (
                          <span className="flex items-center justify-center gap-0.5 text-green-700">
                            <CheckCircle2 className="size-3" />
                            地址已帶入
                          </span>
                        ) : img.suggestedType ? (
                          <span className="flex items-center justify-center gap-0.5 text-green-700">
                            <CheckCircle2 className="size-3" />
                            已辨識
                          </span>
                        ) : (
                          <span className="text-muted-foreground">無辨識結果</span>
                        )}
                      </div>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* Empty state */}
          {images.length === 0 && (
            <div className="py-8 text-center text-muted-foreground">
              <Sparkles className="mx-auto size-10 text-muted-foreground/30" />
              <p className="mt-3 text-sm">
                將身分證正面、反面或居服員證照片拖入上方區域
              </p>
              <p className="mt-1 text-xs text-muted-foreground/70">
                系統會自動辨識並填入下方表單
              </p>
            </div>
          )}
        </CardContent>
      </Card>

      {/* ════════ Section B: 加保表單 ════════ */}
      <Card>
        <CardHeader className="flex flex-row items-center justify-between">
          <CardTitle>
            加保表單（{persons.length} 人）
          </CardTitle>
          <Button variant="outline" size="sm" onClick={addEmptyPerson}>
            <Plus className="size-4 mr-1" />
            手動新增
          </Button>
        </CardHeader>
        <CardContent className="space-y-4">
          {persons.length === 0 ? (
            <div className="py-8 text-center text-muted-foreground">
              <p className="text-sm">上傳證件後會自動產生加保人員，或點擊「手動新增」</p>
            </div>
          ) : (
            <div className="space-y-4">
              {persons.map((person, index) => (
                <PersonCard
                  key={person.id}
                  person={person}
                  index={index}
                  organizations={organizations}
                  onUpdate={updatePerson}
                  onRemove={removePerson}
                />
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      {/* ════════ Section C: 保險期間 ════════ */}
      <Card>
        <CardHeader>
          <CardTitle>保險期間</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="grid grid-cols-2 gap-4 md:grid-cols-4">
            <div className="grid gap-2">
              <Label>生效日</Label>
              <Input
                type="date"
                value={effectiveDate}
                onChange={(e) => setEffectiveDate(e.target.value)}
              />
            </div>
            <div className="grid gap-2">
              <Label>到期日</Label>
              <Input
                type="date"
                value={expiryDate}
                onChange={(e) => setExpiryDate(e.target.value)}
              />
            </div>
            <div className="grid gap-2">
              <Label>投保天數</Label>
              <div className="flex h-8 items-center text-sm font-medium">
                {days > 0 ? `${days} 天` : "-"}
              </div>
            </div>
            <div className="grid gap-2">
              <Label>每人保費</Label>
              <div className="flex h-8 items-center text-sm font-medium">
                {days > 0 ? `${unitPremium.toLocaleString()} 元` : "-"}
              </div>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* ════════ Section D: Submit ════════ */}
      <Card>
        <CardContent className="flex items-center justify-between py-4">
          <div className="text-sm text-muted-foreground">
            合計保費：
            <span className="ml-1 text-lg font-bold text-foreground">
              {totalPremium.toLocaleString()} 元
            </span>
            <span className="ml-2 text-xs">
              （{persons.length} 人 x {unitPremium.toLocaleString()} 元）
            </span>
          </div>
          <Button
            onClick={handleSubmit}
            disabled={persons.length === 0 || submitting}
            size="lg"
          >
            {submitting ? (
              <>
                <Loader2 className="size-4 mr-1.5 animate-spin" />
                處理中...
              </>
            ) : (
              <>
                <Send className="size-4 mr-1.5" />
                {`確認加保（${persons.length} 人）`}
              </>
            )}
          </Button>
        </CardContent>
      </Card>
    </div>
  )
}

// ─── Person Card Component ──────────────────────────────────────

function PersonCard({
  person,
  index,
  organizations,
  onUpdate,
  onRemove,
}: {
  person: PersonEntry
  index: number
  organizations: Organization[]
  onUpdate: (id: string, field: keyof PersonEntry, value: string) => void
  onRemove: (id: string) => void
}) {
  return (
    <div className="rounded-lg border bg-card p-4 space-y-3">
      {/* Header row */}
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <span className="text-sm font-medium text-muted-foreground">
            #{index + 1}
          </span>
          {person.existsInSystem && (
            <Badge variant="outline" className="text-xs text-amber-600 border-amber-300">
              <AlertTriangle className="size-3 mr-1" />
              系統已存在
            </Badge>
          )}
        </div>
        <div className="flex items-center gap-3">
          {/* Document status indicators */}
          <div className="flex items-center gap-1.5">
            <DocIndicator label="正" has={person.docs.id_front} />
            <DocIndicator label="反" has={person.docs.id_back} />
            <DocIndicator label="證" has={person.docs.care_cert} />
          </div>
          <button
            type="button"
            onClick={() => onRemove(person.id)}
            className="text-muted-foreground hover:text-red-500 transition-colors"
          >
            <Trash2 className="size-4" />
          </button>
        </div>
      </div>

      {/* Form fields */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="grid gap-1.5">
          <Label className="text-xs">姓名</Label>
          <Input
            value={person.name}
            onChange={(e) => onUpdate(person.id, "name", e.target.value)}
            placeholder="姓名"
            className="h-8 text-sm"
          />
        </div>
        <div className="grid gap-1.5">
          <Label className="text-xs">身分證字號</Label>
          <Input
            value={person.idNumber}
            onChange={(e) => onUpdate(person.id, "idNumber", e.target.value)}
            placeholder="A123456789"
            className="h-8 text-sm font-mono"
          />
        </div>
        <div className="grid gap-1.5">
          <Label className="text-xs">生日</Label>
          <Input
            type="date"
            value={person.birthday}
            onChange={(e) => onUpdate(person.id, "birthday", e.target.value)}
            className="h-8 text-sm"
          />
        </div>
        <div className="grid gap-1.5">
          <Label className="text-xs">所屬單位</Label>
          <Select
            value={person.organizationId || undefined}
            onValueChange={(val) => onUpdate(person.id, "organizationId", val ?? "")}
          >
            <SelectTrigger className="h-8 text-sm">
              <SelectValue placeholder="選擇單位" />
            </SelectTrigger>
            <SelectContent>
              {organizations.map((org) => (
                <SelectItem key={org.id} value={org.id}>
                  {org.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </div>
      <div className="grid gap-1.5">
        <Label className="text-xs">聯絡地址</Label>
        <Input
          value={person.address}
          onChange={(e) => onUpdate(person.id, "address", e.target.value)}
          placeholder="聯絡地址"
          className="h-8 text-sm"
        />
      </div>
    </div>
  )
}

// ─── Document Indicator ─────────────────────────────────────────

function DocIndicator({ label, has }: { label: string; has: boolean }) {
  return (
    <span
      className={`inline-flex items-center justify-center size-6 rounded text-[10px] font-medium ${
        has
          ? "bg-green-100 text-green-700 border border-green-300"
          : "bg-muted text-muted-foreground border border-muted"
      }`}
      title={
        label === "正"
          ? "身分證正面"
          : label === "反"
            ? "身分證反面"
            : "居服員證"
      }
    >
      {has ? (
        <CheckCircle2 className="size-3" />
      ) : (
        <span>{label}</span>
      )}
    </span>
  )
}
