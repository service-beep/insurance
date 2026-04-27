export default function UploadLayout({
  children,
}: {
  children: React.ReactNode
}) {
  return (
    <>
      {/* Hide the sidebar and reset the main area styling for public upload pages */}
      <style>{`
        body > aside, body > nav { display: none !important; }
        body > main { margin-left: 0 !important; padding: 0 !important; }
      `}</style>
      <div className="min-h-screen bg-gray-50">
        {children}
      </div>
    </>
  )
}
