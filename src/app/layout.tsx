import type { Metadata } from "next"
import { Geist } from "next/font/google"
import { Sidebar } from "@/components/layout/sidebar"
import { Toaster } from "@/components/ui/sonner"
import "./globals.css"

const geistSans = Geist({
  subsets: ["latin"],
})

export const metadata: Metadata = {
  title: "照服員保險管理系統",
  description: "照服員保險加退保與管理作業系統",
}

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode
}>) {
  return (
    <html lang="zh-TW" className={`${geistSans.className} h-full antialiased`}>
      <body className="flex h-full">
        <Sidebar />
        <main className="ml-64 flex-1 overflow-y-auto bg-gray-50 p-8">
          {children}
        </main>
        <Toaster />
      </body>
    </html>
  )
}
