"use client"

import { Minus, Plus } from "lucide-react"
import { cap } from "@/lib/format"
import { silent, type Thermostat } from "@/lib/home"
import { DIDNT, type ControlProps } from "./props"

// The limits the page has always offered.
const MIN_TEMP = 60
const MAX_TEMP = 85
// How far apart a Nest keeps the two ends of a heat-and-cool range by default.
const MIN_GAP = 3

function doing({ action, mode }: Thermostat) {
  if (mode === "off") return "Off"
  if (action === "heating") return "Heating"
  if (action === "cooling") return "Cooling"
  return action ? "Holding" : cap(mode)
}

type StepperProps = {
  value: number | null
  label: string
  // Starts each button's name, to tell the two ends of a range apart.
  prefix?: string
  min: number
  max: number
  disabled: boolean
  set: (next: number) => void
}

function Stepper({ value, label, prefix, min, max, disabled, set }: StepperProps) {
  const name = (way: string) => (prefix ? `${prefix}, one degree ${way}` : `One degree ${way}`)
  const move = (by: number) => set(Math.max(min, Math.min(max, value! + by)))
  return (
    <div className="stepper">
      <button type="button" className="btn" aria-label={name("cooler")} disabled={disabled || value === null || value <= min} onClick={() => move(-1)}>
        <Minus />
      </button>
      <b aria-label={label}>{value ?? "–"}°</b>
      <button type="button" className="btn" aria-label={name("warmer")} disabled={disabled || value === null || value >= max} onClick={() => move(1)}>
        <Plus />
      </button>
    </div>
  )
}

export function Climate({ thermostats, run, failed, disabled }: { thermostats: Record<string, Thermostat> } & ControlProps) {
  return Object.entries(thermostats).map(([name, state]) => {
    const dead = silent(state.mode)
    const target = state.target_temperature
    const { target_temperature_low: low, target_temperature_high: high } = state
    const range = state.mode === "heat_cool"
    const off = disabled || dead
    const set = (temperature: number) =>
      run("thermostat", [["thermostat", "set", [name], { temperature }]], "thermostat", [name], {
        target_temperature: temperature,
      })
    // Home Assistant takes a range only as a pair.
    const setRange = (low: number, high: number) =>
      run("thermostat", [["thermostat", "set_range", [name], { low, high }]], "thermostat", [name], {
        target_temperature_low: low,
        target_temperature_high: high,
      })
    return (
      <section className="box" key={name} aria-label="Thermostat">
        <div className="line">
          <span className="big">{state.temperature ?? "–"}°</span>
          <div>
            <b>{dead ? "Not answering" : doing(state)}</b>
            <span className="sub">
              {failed.has("thermostat") ? DIDNT : dead || range || target === null ? "" : `to ${target}°`}
            </span>
          </div>
          {!range && <Stepper value={target} label="Target temperature" min={MIN_TEMP} max={MAX_TEMP} disabled={off} set={set} />}
        </div>
        {range && (
          <>
            <div className="line end">
              <div>Heat to</div>
              <Stepper
                value={low} label="Heat to" prefix="Heat to" min={MIN_TEMP} max={(high ?? MAX_TEMP) - MIN_GAP}
                disabled={off || high === null} set={(next) => setRange(next, high!)}
              />
            </div>
            <div className="line end">
              <div>Cool to</div>
              <Stepper
                value={high} label="Cool to" prefix="Cool to" min={(low ?? MIN_TEMP) + MIN_GAP} max={MAX_TEMP}
                disabled={off || low === null} set={(next) => setRange(low!, next)}
              />
            </div>
          </>
        )}
      </section>
    )
  })
}
