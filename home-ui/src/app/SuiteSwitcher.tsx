"use client"

import { useState } from "react"
import { ChevronDown, Home, Activity, LayoutGrid, ExternalLink } from "lucide-react"
import { cn } from "@/lib/utils"

const SUITES = [
  { id: "home", name: "Home", host: "home.basha.cloud", desc: "Devices & automations", Icon: Home, current: true },
  { id: "uptime", name: "Uptime", host: "uptime.basha.cloud", desc: "Status & monitoring", Icon: Activity },
  { id: "ha", name: "Home Assistant", host: "homeassistant.basha.cloud", desc: "Advanced control", Icon: LayoutGrid },
]

export function SuiteSwitcher() {
  const [open, setOpen] = useState(false)

  return (
    <div className="relative">
      <button
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        className={cn(
          "flex items-center gap-3 -ml-1.5 pl-1.5 pr-2.5 py-1.5 rounded-xl transition-colors cursor-pointer hover:bg-muted",
          open && "bg-muted"
        )}
      >
        <div className="w-10 h-10 rounded-[11px] grid place-items-center bg-primary text-primary-foreground text-lg font-semibold">
          ◇
        </div>
        <div className="text-left leading-tight">
          <div className="text-base font-semibold tracking-tight">
            basha<span className="text-muted-foreground font-normal">.cloud</span>
          </div>
          <div className="text-xs text-muted-foreground mt-0.5">Home Control</div>
        </div>
        <ChevronDown className="w-4 h-4 text-muted-foreground" />
      </button>

      {open && (
        <>
          <div className="fixed inset-0 z-40" onClick={() => setOpen(false)} />
          <div className="absolute top-[calc(100%+8px)] left-0 z-50 w-[300px] bg-card border border-border rounded-2xl shadow-lg p-1.5">
            <div className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground px-2.5 pt-2 pb-1.5">
              basha.cloud network
            </div>
            {SUITES.map((s) => {
              const Icon = s.Icon
              return (
                <a
                  key={s.id}
                  href={`https://${s.host}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={(e) => {
                    if (s.current) e.preventDefault()
                    setOpen(false)
                  }}
                  className={cn(
                    "flex items-center gap-3 p-2.5 rounded-[10px] transition-colors",
                    s.current ? "cursor-default" : "hover:bg-muted"
                  )}
                >
                  <div
                    className={cn(
                      "w-9 h-9 rounded-[9px] grid place-items-center shrink-0",
                      s.current ? "bg-warm/15 text-warm" : "bg-muted text-foreground"
                    )}
                  >
                    <Icon className="w-[18px] h-[18px]" />
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="text-sm font-semibold flex items-center gap-2">
                      {s.name}
                      {s.current && (
                        <span className="text-[10px] font-semibold uppercase tracking-wide text-warm bg-warm/15 px-1.5 py-0.5 rounded-full">
                          current
                        </span>
                      )}
                    </div>
                    <div className="text-xs text-muted-foreground">{s.host}</div>
                  </div>
                  {!s.current && <ExternalLink className="w-[15px] h-[15px] text-muted-foreground" />}
                </a>
              )
            })}
          </div>
        </>
      )}
    </div>
  )
}
