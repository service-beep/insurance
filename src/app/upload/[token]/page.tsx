"use client"

import { use, useState, useEffect, useRef, useCallback } from "react"

type DocType = "id_front" | "id_back" | "care_cert"

interface InsuredInfo {
  id: string
  name: string
  status: string
  documents: string[]
}

const DOC_LABELS: Record<DocType, string> = {
  id_front: "身分證正面",
  id_back: "身分證反面",
  care_cert: "居服員證",
}

const ACCEPTED_TYPES = ["image/jpeg", "image/png", "image/webp", "application/pdf"]
const MAX_FILE_SIZE = 10 * 1024 * 1024 // 10MB

export default function UploadPage({
  params,
}: {
  params: Promise<{ token: string }>
}) {
  const { token } = use(params)

  const [insured, setInsured] = useState<InsuredInfo | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [files, setFiles] = useState<Record<DocType, File | null>>({
    id_front: null,
    id_back: null,
    care_cert: null,
  })
  const [previews, setPreviews] = useState<Record<DocType, string | null>>({
    id_front: null,
    id_back: null,
    care_cert: null,
  })
  const [uploading, setUploading] = useState(false)
  const [uploadSuccess, setUploadSuccess] = useState(false)
  const [uploadError, setUploadError] = useState<string | null>(null)

  useEffect(() => {
    fetch(`/api/upload/${token}`)
      .then((res) => {
        if (!res.ok) throw new Error("invalid")
        return res.json()
      })
      .then((data: InsuredInfo) => {
        setInsured(data)
        setLoading(false)
      })
      .catch(() => {
        setError("連結無效或已過期")
        setLoading(false)
      })
  }, [token])

  const handleFileSelect = useCallback(
    (type: DocType, file: File | null) => {
      if (!file) return

      if (!ACCEPTED_TYPES.includes(file.type)) {
        alert("不支援此檔案格式，請上傳 JPG、PNG、WebP 或 PDF 檔案")
        return
      }

      if (file.size > MAX_FILE_SIZE) {
        alert("檔案大小超過 10MB 限制")
        return
      }

      setFiles((prev) => ({ ...prev, [type]: file }))

      // Generate preview
      if (file.type.startsWith("image/")) {
        const reader = new FileReader()
        reader.onload = (e) => {
          setPreviews((prev) => ({
            ...prev,
            [type]: e.target?.result as string,
          }))
        }
        reader.readAsDataURL(file)
      } else {
        setPreviews((prev) => ({ ...prev, [type]: "pdf" }))
      }
    },
    []
  )

  const handleSubmit = async () => {
    const selectedFiles = Object.entries(files).filter(
      ([, file]) => file !== null
    )

    if (selectedFiles.length === 0) {
      alert("請至少選擇一個檔案")
      return
    }

    setUploading(true)
    setUploadError(null)

    try {
      const formData = new FormData()
      for (const [type, file] of selectedFiles) {
        if (file) {
          formData.append(type, file)
        }
      }

      const res = await fetch(`/api/upload/${token}/upload`, {
        method: "POST",
        body: formData,
      })

      if (!res.ok) {
        const data = await res.json()
        throw new Error(data.error || "上傳失敗")
      }

      setUploadSuccess(true)
    } catch (err) {
      setUploadError(err instanceof Error ? err.message : "上傳失敗，請稍後再試")
    } finally {
      setUploading(false)
    }
  }

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center">
        <div className="text-gray-500">載入中...</div>
      </div>
    )
  }

  if (error) {
    return (
      <div className="flex min-h-screen items-center justify-center px-4">
        <div className="w-full max-w-md rounded-xl bg-white p-8 text-center shadow-sm">
          <div className="mx-auto mb-4 flex h-16 w-16 items-center justify-center rounded-full bg-red-50">
            <svg className="h-8 w-8 text-red-500" fill="none" viewBox="0 0 24 24" strokeWidth={1.5} stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" d="M12 9v3.75m9-.75a9 9 0 1 1-18 0 9 9 0 0 1 18 0Zm-9 3.75h.008v.008H12v-.008Z" />
            </svg>
          </div>
          <h1 className="text-xl font-semibold text-gray-900">{error}</h1>
          <p className="mt-2 text-sm text-gray-500">
            請確認連結是否正確，或聯繫服務人員取得新的上傳連結。
          </p>
        </div>
      </div>
    )
  }

  if (uploadSuccess) {
    return (
      <div className="flex min-h-screen items-center justify-center px-4">
        <div className="w-full max-w-md rounded-xl bg-white p-8 text-center shadow-sm">
          <div className="mx-auto mb-4 flex h-16 w-16 items-center justify-center rounded-full bg-green-50">
            <svg className="h-8 w-8 text-green-500" fill="none" viewBox="0 0 24 24" strokeWidth={1.5} stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" d="M9 12.75 11.25 15 15 9.75M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0Z" />
            </svg>
          </div>
          <h1 className="text-xl font-semibold text-gray-900">
            證件已成功上傳，感謝您的配合！
          </h1>
          <p className="mt-2 text-sm text-gray-500">
            我們將盡快審核您的文件，如有問題會再與您聯繫。
          </p>
        </div>
      </div>
    )
  }

  return (
    <div className="mx-auto max-w-lg px-4 py-8">
      {/* Header */}
      <div className="mb-8 text-center">
        <h1 className="text-2xl font-bold text-gray-900">證件上傳</h1>
        <p className="mt-2 text-gray-600">
          {insured?.name}，請上傳以下證件
        </p>
      </div>

      {/* Upload Areas */}
      <div className="space-y-6">
        {(Object.keys(DOC_LABELS) as DocType[]).map((type) => {
          const alreadyUploaded = insured?.documents.includes(type)

          return (
            <UploadArea
              key={type}
              type={type}
              label={DOC_LABELS[type]}
              file={files[type]}
              preview={previews[type]}
              alreadyUploaded={!!alreadyUploaded}
              onFileSelect={(file) => handleFileSelect(type, file)}
              onRemove={() => {
                setFiles((prev) => ({ ...prev, [type]: null }))
                setPreviews((prev) => ({ ...prev, [type]: null }))
              }}
            />
          )
        })}
      </div>

      {/* Error */}
      {uploadError && (
        <div className="mt-4 rounded-lg bg-red-50 p-3 text-center text-sm text-red-600">
          {uploadError}
        </div>
      )}

      {/* Submit */}
      <button
        onClick={handleSubmit}
        disabled={uploading || Object.values(files).every((f) => f === null)}
        className="mt-8 w-full rounded-lg bg-blue-600 px-4 py-3 text-base font-medium text-white transition-colors hover:bg-blue-700 disabled:cursor-not-allowed disabled:bg-gray-300"
      >
        {uploading ? "上傳中..." : "送出"}
      </button>

      <p className="mt-4 text-center text-xs text-gray-400">
        支援 JPG、PNG、WebP、PDF 格式，單檔上限 10MB
      </p>
    </div>
  )
}

// ─── Upload Area Component ───────────────────────────────────────────

function UploadArea({
  type,
  label,
  file,
  preview,
  alreadyUploaded,
  onFileSelect,
  onRemove,
}: {
  type: DocType
  label: string
  file: File | null
  preview: string | null
  alreadyUploaded: boolean
  onFileSelect: (file: File | null) => void
  onRemove: () => void
}) {
  const inputRef = useRef<HTMLInputElement>(null)
  const [dragOver, setDragOver] = useState(false)

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault()
    setDragOver(false)
    const droppedFile = e.dataTransfer.files?.[0]
    if (droppedFile) onFileSelect(droppedFile)
  }

  return (
    <div className="rounded-xl bg-white p-4 shadow-sm">
      <div className="mb-3 flex items-center justify-between">
        <h3 className="font-medium text-gray-900">{label}</h3>
        {alreadyUploaded && !file && (
          <span className="rounded-full bg-green-100 px-2.5 py-0.5 text-xs font-medium text-green-700">
            已上傳
          </span>
        )}
      </div>

      {file && preview ? (
        <div className="relative">
          {preview === "pdf" ? (
            <div className="flex h-48 items-center justify-center rounded-lg bg-gray-100">
              <div className="text-center">
                <svg className="mx-auto h-12 w-12 text-gray-400" fill="none" viewBox="0 0 24 24" strokeWidth={1.5} stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" d="M19.5 14.25v-2.625a3.375 3.375 0 0 0-3.375-3.375h-1.5A1.125 1.125 0 0 1 13.5 7.125v-1.5a3.375 3.375 0 0 0-3.375-3.375H8.25m2.25 0H5.625c-.621 0-1.125.504-1.125 1.125v17.25c0 .621.504 1.125 1.125 1.125h12.75c.621 0 1.125-.504 1.125-1.125V11.25a9 9 0 0 0-9-9Z" />
                </svg>
                <p className="mt-1 text-sm text-gray-500">{file.name}</p>
              </div>
            </div>
          ) : (
            <img
              src={preview}
              alt={label}
              className="h-48 w-full rounded-lg object-contain bg-gray-100"
            />
          )}
          <button
            onClick={onRemove}
            className="absolute right-2 top-2 rounded-full bg-white/80 p-1.5 text-gray-600 shadow-sm transition-colors hover:bg-white hover:text-red-500"
          >
            <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" strokeWidth={2} stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" d="M6 18 18 6M6 6l12 12" />
            </svg>
          </button>
        </div>
      ) : (
        <div
          onDragOver={(e) => {
            e.preventDefault()
            setDragOver(true)
          }}
          onDragLeave={() => setDragOver(false)}
          onDrop={handleDrop}
          onClick={() => inputRef.current?.click()}
          className={`flex h-36 cursor-pointer flex-col items-center justify-center rounded-lg border-2 border-dashed transition-colors ${
            dragOver
              ? "border-blue-400 bg-blue-50"
              : "border-gray-200 bg-gray-50 hover:border-gray-300 hover:bg-gray-100"
          }`}
        >
          <svg className="mb-2 h-8 w-8 text-gray-400" fill="none" viewBox="0 0 24 24" strokeWidth={1.5} stroke="currentColor">
            <path strokeLinecap="round" strokeLinejoin="round" d="M3 16.5v2.25A2.25 2.25 0 0 0 5.25 21h13.5A2.25 2.25 0 0 0 21 18.75V16.5m-13.5-9L12 3m0 0 4.5 4.5M12 3v13.5" />
          </svg>
          <p className="text-sm text-gray-500">點擊或拖放檔案至此</p>
          <input
            ref={inputRef}
            type="file"
            accept={ACCEPTED_TYPES.join(",")}
            className="hidden"
            onChange={(e) => onFileSelect(e.target.files?.[0] || null)}
          />
        </div>
      )}
    </div>
  )
}
