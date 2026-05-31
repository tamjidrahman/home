"use client"

import { useEffect, useState } from "react"
import { Lightbulb, LightbulbOff } from "lucide-react"
import { Card, CardContent } from "@/components/ui/card"
import { Switch } from "@/components/ui/switch"
import { Slider } from "@/components/ui/slider"
import { invokeCommand } from "@/lib/api"
import { cap } from "@/lib/format"
import { cn } from "@/lib/utils"

type LightState = {
  status?: string
  autolight_status?: string
  brightness?: number
}

export function LightTile({
  name,
  state,
  refresh,
  label,
}: {
  name: string
  state: LightState
  refresh: () => void
  label?: string
}) {
  const on = state.status === "on"
  const [pending, setPending] = useState<number | null>(null)

  // The API reports brightness on HA's native 0-255 scale; the slider works in
  // percent. Convert in/out so the control reads from `light/status` and writes
  // back through `light/set` in the same units the status returns.
  const statusPct =
    state.brightness != null ? Math.round((state.brightness / 255) * 100) : 0

  useEffect(() => {
    // Clear the optimistic value once the polled status catches up (±1 for rounding).
    if (pending != null && Math.abs(statusPct - pending) <= 1) setPending(null)
  }, [statusPct, pending])

  const brightness = pending ?? statusPct

  const togglePower = () => {
    invokeCommand("light", on ? "off" : "on", [name]).finally(refresh)
  }
  const toggleAuto = (checked: boolean) => {
    invokeCommand("light", checked ? "enable_autolights" : "disable_autolights", [name]).finally(refresh)
  }
  const commitBrightness = (v: number[]) => {
    const pct = v[0]
    setPending(pct)
    const raw = Math.round((pct / 100) * 255)
    invokeCommand("light", "set", [name], { brightness: raw }).finally(refresh)
  }

  return (
    <Card className={cn("p-4 transition-colors", on && "border-warm/45")}>
      <CardContent className="flex flex-col items-center gap-3 p-0 h-full">
        <button onClick={togglePower} className="flex flex-col items-center gap-2 w-full cursor-pointer">
          <div
            className={cn(
              "w-14 h-14 rounded-full grid place-items-center bg-muted transition-colors",
              on && "bg-warm/15"
            )}
          >
            {on ? (
              <Lightbulb className="w-7 h-7 text-warm" />
            ) : (
              <LightbulbOff className="w-7 h-7 text-muted-foreground" />
            )}
          </div>
          <div className="text-center text-sm font-medium leading-tight">{label ?? cap(name)}</div>
          <div className="text-xs text-muted-foreground">{on ? `${brightness}%` : "Off"}</div>
        </button>

        {on && (
          <Slider
            value={[brightness]}
            min={1}
            max={100}
            step={1}
            onValueChange={(v) => setPending(v[0])}
            onValueCommit={commitBrightness}
            className="w-full py-1"
          />
        )}

        <label className="flex items-center justify-between w-full text-xs text-muted-foreground mt-auto pt-1">
          <span>Auto</span>
          <Switch checked={state.autolight_status === "on"} onCheckedChange={toggleAuto} />
        </label>
      </CardContent>
    </Card>
  )
}
