"use client"

import { useState } from "react"
import { Wind, Lock, Unlock, CircleHelp, Cpu } from "lucide-react"
import { Card, CardContent } from "@/components/ui/card"
import { invokeCommand, type Command } from "@/lib/api"
import { cap } from "@/lib/format"
import { cn } from "@/lib/utils"

const baseBtn =
  "h-[34px] px-3.5 rounded-lg border text-sm font-medium capitalize transition-colors cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed"

export function OtherDeviceCard({
  type,
  name,
  state,
  commands,
  refresh,
}: {
  type: string
  name: string
  state: any
  commands: Command[]
  refresh: () => void
}) {
  const [openCmd, setOpenCmd] = useState<string | null>(null)
  const [selected, setSelected] = useState<string[]>([])

  const stateText = String(state?.state ?? state?.status ?? "")
  const battery = state?.battery ?? state?.battery_level
  const lock = state?.lock_status
  // The padlock speaks for the lock; a door without one has only its own state.
  const secured = lock ?? stateText
  const DoorIcon = secured === "locked" ? Lock : secured === "unavailable" ? CircleHelp : Unlock
  const DeviceIcon = type === "door" ? DoorIcon : type === "vacuum" ? Wind : Cpu

  const cmds = commands.filter((c) => c.name !== "status")
  const multiParamOf = (c: Command) => c.params?.find((p) => p.choices && p.multi)

  const run = (c: Command, params?: Record<string, any>) =>
    invokeCommand(type, c.name, [name], params).finally(() => {
      setOpenCmd(null)
      setSelected([])
      refresh()
    })

  const toggleChoice = (ch: string) =>
    setSelected((s) => (s.includes(ch) ? s.filter((x) => x !== ch) : [...s, ch]))

  const openMulti = cmds.find((c) => c.name === openCmd)
  const openMultiParam = openMulti ? multiParamOf(openMulti) : undefined

  const detail = [
    stateText && cap(stateText),
    lock === "unavailable" && "Lock unavailable",
    battery != null && `${battery}% battery`,
  ]
    .filter(Boolean)
    .join(" · ")

  return (
    <Card className="p-4">
      <CardContent className="p-0 flex flex-col">
        <div className="flex items-center gap-4">
          <div className="w-11 h-11 rounded-xl bg-muted grid place-items-center shrink-0">
            <DeviceIcon className="w-[22px] h-[22px] text-muted-foreground" />
          </div>
          <div className="flex-1 min-w-0">
            <div className="font-medium">{cap(name)}</div>
            <div className="text-sm text-muted-foreground truncate">{detail}</div>
          </div>
          <div className="flex gap-2 flex-wrap justify-end">
            {cmds.map((c) => {
              const isMulti = !!multiParamOf(c)
              if (isMulti) {
                return (
                  <button
                    key={c.name}
                    onClick={() => setOpenCmd((o) => (o === c.name ? null : c.name))}
                    className={cn(
                      baseBtn,
                      openCmd === c.name
                        ? "bg-card border-accent-active text-accent-active"
                        : "bg-card border-border hover:bg-accent-active hover:text-white hover:border-accent-active"
                    )}
                  >
                    {c.name.replace(/_/g, " ")}…
                  </button>
                )
              }
              return (
                <button
                  key={c.name}
                  onClick={() => run(c)}
                  className={cn(
                    baseBtn,
                    "bg-card border-border hover:bg-accent-active hover:text-white hover:border-accent-active"
                  )}
                >
                  {c.name.replace(/_/g, " ")}
                </button>
              )
            })}
          </div>
        </div>

        {openMulti && openMultiParam && (
          <div className="mt-3.5 pt-3.5 border-t border-border flex flex-wrap items-center gap-2.5">
            <div className="flex flex-wrap gap-2 flex-1">
              {(openMultiParam.choices ?? []).map((ch) => (
                <button
                  key={ch}
                  onClick={() => toggleChoice(ch)}
                  className={cn(
                    "h-8 px-3 rounded-full border text-xs transition-colors cursor-pointer",
                    selected.includes(ch)
                      ? "bg-accent-active text-white border-accent-active"
                      : "bg-card border-border hover:border-accent-active"
                  )}
                >
                  {ch}
                </button>
              ))}
            </div>
            <div className="flex gap-2">
              <button
                onClick={() => {
                  setOpenCmd(null)
                  setSelected([])
                }}
                className={cn(baseBtn, "bg-card border-border hover:bg-muted")}
              >
                Cancel
              </button>
              <button
                disabled={!selected.length}
                onClick={() => run(openMulti, { [openMultiParam.name]: selected })}
                className={cn(baseBtn, "bg-accent-active text-white border-accent-active hover:opacity-90")}
              >
                Clean {selected.length || ""} {selected.length === 1 ? "room" : "rooms"}
              </button>
            </div>
          </div>
        )}
      </CardContent>
    </Card>
  )
}
