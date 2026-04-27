"use client"

import Link from "next/link"
import { usePathname } from "next/navigation"
import {
  LayoutDashboard,
  Building2,
  Users,
  UserPlus,

  CreditCard,
  Calculator,
  ShieldCheck,
  Upload,
  ClipboardList,
  Bell,
  HardDrive,
} from "lucide-react"
import { cn } from "@/lib/utils"

const menuItems = [
  { label: "總覽", href: "/", icon: LayoutDashboard },
  { label: "單位管理", href: "/organizations", icon: Building2 },
  { label: "保戶管理", href: "/insureds", icon: Users },
  { label: "加保作業", href: "/policies/add", icon: UserPlus },

  { label: "繳費管理", href: "/payments", icon: CreditCard },
  { label: "富邦請款彙整", href: "/settlements", icon: Calculator },
  { label: "催件清單", href: "/follow-up", icon: ClipboardList },
  { label: "續約提醒", href: "/renewals", icon: Bell },
  { label: "資料匯入", href: "/import", icon: Upload },
  { label: "系統備份", href: "/backup", icon: HardDrive },
] as const

export function Sidebar() {
  const pathname = usePathname()

  return (
    <aside className="fixed inset-y-0 left-0 z-30 flex w-64 flex-col border-r border-border bg-white">
      {/* Header */}
      <div className="flex h-16 items-center gap-2.5 border-b border-border px-5">
        <ShieldCheck className="size-6 shrink-0 text-primary" />
        <span className="text-base font-semibold tracking-tight text-foreground">
          照服員保險管理系統
        </span>
      </div>

      {/* Navigation */}
      <nav className="flex-1 overflow-y-auto px-3 py-4">
        <ul className="flex flex-col gap-1">
          {menuItems.map(({ label, href, icon: Icon }) => {
            const isActive =
              href === "/"
                ? pathname === "/"
                : pathname.startsWith(href)

            return (
              <li key={href}>
                <Link
                  href={href}
                  className={cn(
                    "flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition-colors",
                    isActive
                      ? "bg-primary text-primary-foreground"
                      : "text-muted-foreground hover:bg-muted hover:text-foreground"
                  )}
                >
                  <Icon className="size-4 shrink-0" />
                  {label}
                </Link>
              </li>
            )
          })}
        </ul>
      </nav>

      {/* Footer */}
      <div className="border-t border-border px-5 py-3">
        <p className="text-xs text-muted-foreground">
          &copy; {new Date().getFullYear()} 愛長照
        </p>
      </div>
    </aside>
  )
}
