"use client"

import { TriangleAlert } from "lucide-react"

export function ConnectionWarning({
  title,
  detail,
  signedOut,
}: {
  title: string
  detail: string
  signedOut: boolean
}) {
  return (
    <div
      role="alert"
      className="flex items-center gap-3.5 px-4 py-3.5 mb-5 rounded-xl border bg-warm/[0.12] border-warm/40"
    >
      <TriangleAlert className="w-5 h-5 text-warm shrink-0" />
      <div className="flex-1 min-w-0">
        <div className="text-sm font-semibold">{title}</div>
        <div className="text-xs text-muted-foreground">{detail}</div>
      </div>
      {signedOut && (
        // A full page load is what sends the browser to the sign-in page.
        <button
          onClick={() => window.location.reload()}
          className="h-[34px] px-4 rounded-lg bg-warm text-white text-sm font-semibold hover:opacity-90 transition-opacity cursor-pointer shrink-0"
        >
          Sign in again
        </button>
      )}
    </div>
  )
}
