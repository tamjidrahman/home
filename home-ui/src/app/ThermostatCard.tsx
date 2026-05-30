"use client"

import { useEffect, useState } from "react"
import { Thermometer } from "lucide-react"
import { Card, CardContent } from "@/components/ui/card"
import { Slider } from "@/components/ui/slider"
import { invokeCommand } from "@/lib/api"

type ThermostatState = {
  temperature?: number
  target_temperature?: number
  mode?: string
}

const MIN_TEMP = 50
const MAX_TEMP = 90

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

  // Drop pending value once the server reflects it (or any time the
  // upstream target changes from elsewhere).
  useEffect(() => {
    if (pending != null && state.target_temperature === pending) {
      setPending(null)
    }
  }, [state.target_temperature, pending])

  const displayed = pending ?? state.target_temperature ?? MIN_TEMP

  const commit = (value: number[]) => {
    const temperature = value[0]
    setPending(temperature)
    invokeCommand("thermostat", "set", [name], { temperature }).finally(refresh)
  }

  return (
    <Card className="p-4">
      <CardContent className="flex flex-col gap-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Thermometer className="w-5 h-5 text-orange-500" />
            <span className="font-medium capitalize">{name.replaceAll("_", " ")}</span>
          </div>
          {state.mode && (
            <span className="text-xs uppercase tracking-wide text-muted-foreground">
              {state.mode}
            </span>
          )}
        </div>

        <div className="flex items-baseline justify-between">
          <div>
            <div className="text-3xl font-semibold">
              {state.temperature ?? "–"}°
            </div>
            <div className="text-xs text-muted-foreground">current</div>
          </div>
          <div className="text-right">
            <div className="text-3xl font-semibold text-primary">
              {displayed}°
            </div>
            <div className="text-xs text-muted-foreground">target</div>
          </div>
        </div>

        <Slider
          value={[displayed]}
          min={MIN_TEMP}
          max={MAX_TEMP}
          step={1}
          onValueChange={value => setPending(value[0])}
          onValueCommit={commit}
        />
      </CardContent>
    </Card>
  )
}
