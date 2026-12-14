"use client"

import { useEffect, useState } from "react"
import { Thermometer } from "lucide-react"
import { Card, CardContent } from "@/components/ui/card"
import { Slider } from "@/components/ui/slider"
import { invokeCommand } from "@/lib/api"
import { cap } from "@/lib/format"

const MIN_TEMP = 60
const MAX_TEMP = 85

type ThermostatState = {
  temperature?: number
  target_temperature?: number
  mode?: string
}

export function ThermostatCard({
  name,
  state,
  refresh,
}: {
  name: string
  state: ThermostatState
  refresh: () => void
}) {
  const [pending, setPending] = useState<number | null>(null)

  useEffect(() => {
    if (pending != null && state.target_temperature === pending) setPending(null)
  }, [state.target_temperature, pending])

  const target = pending ?? state.target_temperature
  // The slider needs a position even when there is no target to show.
  const displayed = target ?? MIN_TEMP

  const commit = (value: number[]) => {
    const temperature = value[0]
    setPending(temperature)
    invokeCommand("thermostat", "set", [name], { temperature }).finally(refresh)
  }

  return (
    <Card className="p-5">
      <CardContent className="flex flex-col gap-4 p-0">
        <div className="flex items-center justify-between gap-3 flex-wrap">
          <div className="flex items-center gap-2">
            <Thermometer className="w-5 h-5 text-muted-foreground" />
            <span className="font-medium">{cap(name)}</span>
          </div>
          {state.mode && (
            <span className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
              {state.mode}
            </span>
          )}
        </div>

        <div className="flex items-end justify-between">
          <div>
            <div className="text-4xl font-semibold leading-none tracking-tight">
              {state.temperature ?? "–"}
              <span className="text-xl text-muted-foreground">°F</span>
            </div>
            <div className="text-xs text-muted-foreground mt-1.5">current</div>
          </div>
          <div className="text-right">
            <div className="text-4xl font-semibold leading-none tracking-tight text-accent-active">
              {target ?? "–"}
              <span className="text-xl text-muted-foreground">°</span>
            </div>
            <div className="text-xs text-muted-foreground mt-1.5">target</div>
          </div>
        </div>

        <Slider
          value={[displayed]}
          min={MIN_TEMP}
          max={MAX_TEMP}
          step={1}
          onValueChange={(v) => setPending(v[0])}
          onValueCommit={commit}
          className="py-1"
        />
      </CardContent>
    </Card>
  )
}
