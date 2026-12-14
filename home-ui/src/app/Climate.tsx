"use client"

import { Minus, Plus } from "lucide-react"
import { cap } from "@/lib/format"
import { silent, type Thermostat } from "@/lib/home"
import { DIDNT, type ControlProps } from "./props"

// The limits the page has always offered.
const MIN_TEMP = 60
const MAX_TEMP = 85

function doing({ action, mode }: Thermostat) {
  if (mode === "off") return "Off"
  if (action === "heating") return "Heating"
  if (action === "cooling") return "Cooling"
  return action ? "Holding" : cap(mode)
}

export function Climate({ thermostats, run, failed, disabled }: { thermostats: Record<string, Thermostat> } & ControlProps) {
  return Object.entries(thermostats).map(([name, state]) => {
    const dead = silent(state.mode)
    const target = state.target_temperature
    const range = state.mode === "heat_cool"
    const to = range
      ? `${state.target_temperature_low}° to ${state.target_temperature_high}°`
      : target !== null ? `to ${target}°` : ""
    const set = (temperature: number) => {
      const next = Math.max(MIN_TEMP, Math.min(MAX_TEMP, temperature))
      run("thermostat", [["thermostat", "set", [name], { temperature: next }]], "thermostat", [name], {
        target_temperature: next,
      })
    }
    return (
      <section className="box line" key={name} aria-label="Thermostat">
        <span className="big">{state.temperature ?? "–"}°</span>
        <div>
          <b>{dead ? "Not answering" : doing(state)}</b>
          <span className="sub">
            {failed.has("thermostat") ? DIDNT : dead ? "" : to}
            {/* One temperature cannot say which end of the range to move. */}
            {range && !failed.has("thermostat") && <><br />Set the range in Home Assistant</>}
          </span>
        </div>
        {!range && (
          <div className="stepper">
            <button
              type="button"
              className="btn"
              aria-label="One degree cooler"
              disabled={disabled || dead || target === null || target <= MIN_TEMP}
              onClick={() => set(target! - 1)}
            >
              <Minus />
            </button>
            <b aria-label="Target temperature">{target ?? "–"}°</b>
            <button
              type="button"
              className="btn"
              aria-label="One degree warmer"
              disabled={disabled || dead || target === null || target >= MAX_TEMP}
              onClick={() => set(target! + 1)}
            >
              <Plus />
            </button>
          </div>
        )}
      </section>
    )
  })
}
