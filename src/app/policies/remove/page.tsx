"use client"

import { useEffect, useState } from "react"
import { useRouter } from "next/navigation"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import {
  Card, CardContent, CardHeader, CardTitle,
} from "@/components/ui/card"
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from "@/components/ui/select"
import { Separator } from "@/components/ui/separator"
import { toast } from "sonner"
import { calculateRefund } from "@/lib/premium"

interface Insured {
  id: string
  name: string
  idNumber: string
  organizationId: string | null
  organizationName: string | null
  status: string
}

export default function PoliciesRemovePage() {
  const router = useRouter()
  const [insureds, setInsureds] = useState<Insured[]>([])
  const [loading, setLoading] = useState(true)
  const [submitting, setSubmitting] = useState(false)

  const [selectedInsuredId, setSelectedInsuredId] = useState("")
  const [cancelDate, setCancelDate] = useState(
    new Date().toISOString().split("T")[0]
  )
  const [refundType, setRefundType] = useState<"退費" | "不退費保留額度">("退費")

  useEffect(() => {
    const load = async () => {
      try {
        const res = await fetch("/api/insureds?status=已生效")
        if (!res.ok) throw new Error()
        setInsureds(await res.json())
      } catch {
        toast.error("無法載入已生效保戶")
      } finally {
        setLoading(false)
      }
    }
    load()
  }, [])

  const selectedInsured = insureds.find((i) => i.id === selectedInsuredId)
  const expiryDate = "2027-01-23" // Policy year expiry

  const refundCalc = cancelDate
    ? calculateRefund(cancelDate, expiryDate)
    : { uninsuredDays: 0, refundAmount: 0 }

  const handleSubmit = async () => {
    if (!selectedInsuredId) {
      toast.error("請選擇保戶")
      return
    }
    if (!cancelDate) {
      toast.error("請輸入退保日")
      return
    }

    setSubmitting(true)
    try {
      const res = await fetch("/api/policies/remove", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          insuredId: selectedInsuredId,
          cancelDate,
          refundType,
        }),
      })
      if (!res.ok) {
        const data = await res.json().catch(() => ({}))
        throw new Error(data.error || "退保失敗")
      }
      toast.success("退保作業已完成")
      router.push("/insureds")
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "退保作業失敗")
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-bold tracking-tight">退保作業</h1>

      {/* Select Insured */}
      <Card>
        <CardHeader>
          <CardTitle>選擇退保對象</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          {loading ? (
            <div className="py-4 text-center text-muted-foreground">載入中...</div>
          ) : insureds.length === 0 ? (
            <div className="py-4 text-center text-muted-foreground">
              目前沒有「已生效」狀態的保戶可退保
            </div>
          ) : (
            <>
              <div className="grid gap-2">
                <Label>保戶</Label>
                <Select
                  value={selectedInsuredId}
                  onValueChange={(val) => setSelectedInsuredId(val ?? "")}
                >
                  <SelectTrigger className="w-full">
                    <SelectValue placeholder="請選擇保戶" />
                  </SelectTrigger>
                  <SelectContent>
                    {insureds.map((ins) => (
                      <SelectItem key={ins.id} value={ins.id}>
                        {ins.name}（{ins.idNumber}）- {ins.organizationName ?? "無單位"}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="grid gap-2">
                <Label>退保日</Label>
                <Input
                  type="date"
                  value={cancelDate}
                  onChange={(e) => setCancelDate(e.target.value)}
                  className="max-w-xs"
                />
              </div>
            </>
          )}
        </CardContent>
      </Card>

      {/* Refund Calculation */}
      {selectedInsured && cancelDate && (
        <Card>
          <CardHeader>
            <CardTitle>退費計算</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid grid-cols-2 gap-4 text-sm md:grid-cols-4">
              <div>
                <span className="text-muted-foreground">保戶姓名</span>
                <p className="mt-1 font-medium">{selectedInsured.name}</p>
              </div>
              <div>
                <span className="text-muted-foreground">退保日</span>
                <p className="mt-1 font-medium">{cancelDate}</p>
              </div>
              <div>
                <span className="text-muted-foreground">未保天數</span>
                <p className="mt-1 font-medium">{refundCalc.uninsuredDays} 天</p>
              </div>
              <div>
                <span className="text-muted-foreground">退費金額</span>
                <p className="mt-1 text-lg font-bold">
                  {refundCalc.refundAmount.toLocaleString()} 元
                </p>
              </div>
            </div>

            <Separator />

            {/* Refund Type */}
            <div className="space-y-3">
              <Label>退費方式</Label>
              <div className="space-y-2">
                <label className="flex items-center gap-3 rounded-lg border p-3 cursor-pointer hover:bg-muted/50">
                  <input
                    type="radio"
                    name="refundType"
                    value="退費"
                    checked={refundType === "退費"}
                    onChange={() => setRefundType("退費")}
                    className="accent-primary"
                  />
                  <div>
                    <p className="font-medium">退費</p>
                    <p className="text-sm text-muted-foreground">
                      將 {refundCalc.refundAmount.toLocaleString()} 元退還
                    </p>
                  </div>
                </label>
                <label className="flex items-center gap-3 rounded-lg border p-3 cursor-pointer hover:bg-muted/50">
                  <input
                    type="radio"
                    name="refundType"
                    value="不退費保留額度"
                    checked={refundType === "不退費保留額度"}
                    onChange={() => setRefundType("不退費保留額度")}
                    className="accent-primary"
                  />
                  <div>
                    <p className="font-medium">不退費，保留額度</p>
                    <p className="text-sm text-muted-foreground">
                      將 {refundCalc.refundAmount.toLocaleString()} 元轉為
                      「{selectedInsured.organizationName ?? "所屬單位"}」的可用額度
                    </p>
                  </div>
                </label>
              </div>
            </div>

            <Separator />

            <div className="flex justify-end">
              <Button
                onClick={handleSubmit}
                disabled={submitting}
              >
                {submitting ? "處理中..." : "確認退保"}
              </Button>
            </div>
          </CardContent>
        </Card>
      )}
    </div>
  )
}
