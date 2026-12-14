"use client"

import { useState } from "react"
import { Bell, Unlock, CircleHelp, BatteryLow, X } from "lucide-react"
import type { Alert } from "@/lib/alerts"
import { cn } from "@/lib/utils"

const ICONS: Record<string, typeof Bell> = { unlock: Unlock, unavailable: CircleHelp, battery: BatteryLow }

type Handlers = {
  alerts: Alert[]
  onAction: (a: Alert) => void
  onDismiss: (id: string) => void
}

export function AlertsBell({ alerts, onAction, onDismiss }: Handlers) {
  const [open, setOpen] = useState(false)

  return (
    <div className="relative">
      <button
        onClick={() => setOpen((o) => !o)}
        title="Alerts"
        className="relative w-9 h-9 rounded-[9px] border border-border bg-card grid place-items-center hover:bg-muted transition-colors cursor-pointer"
      >
        <Bell className="w-[18px] h-[18px]" />
        {alerts.length > 0 && (
          <span className="absolute -top-1.5 -right-1.5 min-w-[18px] h-[18px] px-1 rounded-full bg-warm text-white text-[10.5px] font-bold grid place-items-center border-2 border-background">
            {alerts.length}
          </span>
        )}
      </button>

      {open && (
        <>
          <div className="fixed inset-0 z-40" onClick={() => setOpen(false)} />
          <div className="absolute top-[calc(100%+8px)] right-0 z-50 w-[330px] bg-card border border-border rounded-2xl shadow-lg p-1.5">
            <div className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground px-2.5 pt-2 pb-1.5">
              Alerts{alerts.length ? ` · ${alerts.length}` : ""}
            </div>
            {alerts.length === 0 ? (
              <div className="px-3 py-4 text-sm text-muted-foreground text-center">No active alerts</div>
            ) : (
              alerts.map((a) => {
                const Icon = ICONS[a.icon] ?? Bell
                return (
                  <div key={a.id} className="flex items-center gap-3 p-2.5 rounded-[10px]">
                    <div
                      className={cn(
                        "w-[34px] h-[34px] rounded-[9px] grid place-items-center shrink-0",
                        a.severity === "warn" ? "bg-warm/15 text-warm" : "bg-cool/15 text-cool"
                      )}
                    >
                      <Icon className="w-[17px] h-[17px]" />
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="text-sm font-medium">{a.title}</div>
                      {a.detail && <div className="text-xs text-muted-foreground">{a.detail}</div>}
                    </div>
                    {a.action && (
                      <button
                        onClick={() => onAction(a)}
                        className="h-[30px] px-3 rounded-lg border border-border bg-card text-xs font-medium hover:bg-accent-active hover:text-white hover:border-accent-active transition-colors cursor-pointer shrink-0"
                      >
                        {a.action.label}
                      </button>
                    )}
                    <button
                      onClick={() => onDismiss(a.id)}
                      title="Dismiss"
                      className="w-[26px] h-[26px] rounded-[7px] grid place-items-center text-muted-foreground hover:bg-muted hover:text-foreground transition-colors cursor-pointer shrink-0"
                    >
                      <X className="w-[15px] h-[15px]" />
                    </button>
                  </div>
                )
              })
            )}
          </div>
        </>
      )}
    </div>
  )
}

export function AlertBanners({ alerts, onAction, onDismiss }: Handlers) {
  const banners = alerts.filter((a) => a.severity === "warn")
  if (!banners.length) return null

  return (
    <div className="flex flex-col gap-2.5 mb-5">
      {banners.map((a) => {
        const Icon = ICONS[a.icon] ?? Bell
        return (
          <div
            key={a.id}
            className="flex items-center gap-3.5 px-4 py-3.5 rounded-xl border bg-warm/[0.12] border-warm/40"
          >
            <Icon className="w-5 h-5 text-warm shrink-0" />
            <div className="flex-1 min-w-0">
              <div className="text-sm font-semibold">{a.title}</div>
              {a.detail && <div className="text-xs text-muted-foreground">{a.detail}</div>}
            </div>
            {a.action && (
              <button
                onClick={() => onAction(a)}
                className="h-[34px] px-4 rounded-lg bg-warm text-white text-sm font-semibold hover:opacity-90 transition-opacity cursor-pointer shrink-0"
              >
                {a.action.label}
              </button>
            )}
            <button
              onClick={() => onDismiss(a.id)}
              title="Dismiss"
              className="w-[30px] h-[30px] rounded-lg grid place-items-center text-muted-foreground hover:bg-warm/15 hover:text-warm transition-colors cursor-pointer shrink-0"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        )
      })}
    </div>
  )
}
