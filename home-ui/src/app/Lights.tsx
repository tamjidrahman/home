"use client"

import { useRef, useState, type KeyboardEvent, type PointerEvent } from "react"
import { cap } from "@/lib/format"
import { percent, rawBrightness, silent, type Light } from "@/lib/home"
import { DIDNT, type ControlProps } from "./props"

type Lights = Record<string, Light>

// How far a press must travel sideways before it dims instead of switching.
const DRAG_PX = 8

function LightTile({ name, light, run, failed, disabled }: { name: string; light: Light } & ControlProps) {
  // The brightness being dragged or keyed, before it is sent.
  const [draft, setDraft] = useState<number | null>(null)
  const press = useRef<{ x: number; from: number | null; width: number } | null>(null)
  const dragged = useRef(false)

  const control = `light:${name}`
  const dead = silent(light.status)
  // Home Assistant gives an off light no level, so one just tapped on has none
  // until the next reading. Dimming waits for it rather than start from 0.
  const unknown = light.status === "on" && light.brightness === null
  const pct = draft ?? (light.status === "on" ? percent(light.brightness) : 0)
  const on = pct > 0 || (draft === null && light.status === "on")
  const words = dead ? "Not answering" : failed.has(control) ? DIDNT : unknown && draft === null ? "On" : on ? `${pct}%` : "Off"

  const toggle = () => {
    const command = light.status === "on" ? "off" : "on"
    run(control, [["light", command, [name]]], "light", [name], { status: command })
  }
  const dim = (to: number) => {
    setDraft(null)
    if (to === 0) return run(control, [["light", "off", [name]]], "light", [name], { status: "off" })
    const brightness = rawBrightness(to)
    run(control, [["light", "set", [name], { brightness }]], "light", [name], { status: "on", brightness })
  }

  const down = (e: PointerEvent<HTMLButtonElement>) => {
    dragged.current = false
    press.current = { x: e.clientX, from: unknown ? null : pct, width: e.currentTarget.getBoundingClientRect().width }
  }
  const move = (e: PointerEvent<HTMLButtonElement>) => {
    const start = press.current
    if (!start || (!dragged.current && Math.abs(e.clientX - start.x) < DRAG_PX)) return
    if (!dragged.current) e.currentTarget.setPointerCapture(e.pointerId)
    dragged.current = true
    if (start.from === null) return
    setDraft(Math.round(Math.max(0, Math.min(100, start.from + ((e.clientX - start.x) / start.width) * 100))))
  }
  const up = () => {
    press.current = null
    if (dragged.current && draft !== null) dim(draft)
  }
  const cancel = () => {
    press.current = null
    setDraft(null)
  }

  const key = (e: KeyboardEvent) => {
    const step = e.key === "ArrowRight" ? 5 : e.key === "ArrowLeft" ? -5 : 0
    if (!step) return
    e.preventDefault()
    if (unknown && draft === null) return
    setDraft(Math.max(0, Math.min(100, pct + step)))
  }
  // Sent on release, so holding an arrow down is one command.
  const commitKey = () => {
    if (draft !== null && !press.current) dim(draft)
  }

  return (
    <button
      type="button"
      className={dead ? "tile dead" : on ? "tile on" : "tile"}
      style={{ "--p": `${dead ? 0 : pct}%` } as React.CSSProperties}
      aria-pressed={on}
      aria-label={`${cap(name)} light, ${words}`}
      aria-description="Left and right arrows dim"
      disabled={disabled || dead}
      onClick={(e) => {
        // The click that ends a drag is ignored. A key's click counts no presses,
        // so it is never that one.
        if (e.detail === 0 || !dragged.current) toggle()
        dragged.current = false
      }}
      onPointerDown={down}
      onPointerMove={move}
      onPointerUp={up}
      onPointerCancel={cancel}
      onKeyDown={key}
      onKeyUp={commitKey}
      onBlur={commitKey}
    >
      <b>{cap(name)}</b>
      <span>{words}</span>
    </button>
  )
}

export function Lights({ lights, ...props }: { lights: Lights } & ControlProps) {
  const { run, failed, disabled } = props
  const entries = Object.entries(lights)
  const lit = entries.filter(([, l]) => l.status === "on").map(([name]) => name)

  const allOff = () => run("alloff", [["light", "off", lit]], "light", lit, { status: "off" })
  const automatic = (name: string, on: boolean) => {
    // Rooms that share an automation switch together.
    const sharing = entries.filter(([, l]) => l.automation === lights[name].automation).map(([n]) => n)
    const command = on ? "enable_autolights" : "disable_autolights"
    run(`auto:${name}`, [["light", command, [name]]], "light", sharing, { autolight_status: on ? "on" : "off" })
  }

  return (
    <section aria-label="Lights">
      <div className="section">
        <span><b>Lights</b> {lit.length ? `${lit.length} on` : "all off"}</span>
        <button
          type="button"
          className="link"
          style={{ visibility: lit.length || failed.has("alloff") ? "visible" : "hidden" }}
          disabled={disabled || !lit.length}
          onClick={allOff}
        >
          {failed.has("alloff") ? DIDNT : "Turn all off"}
        </button>
      </div>
      <div className="tiles">
        {entries.map(([name, light]) => <LightTile key={name} name={name} light={light} {...props} />)}
      </div>
      <div className="box autos">
        {entries.map(([name, light]) => {
          const on = light.autolight_status === "on"
          const dead = silent(light.autolight_status)
          return (
            <div className="row" key={name}>
              <span className="grow">{cap(name)}</span>
              <span className="sub">{dead ? "Not answering" : failed.has(`auto:${name}`) ? DIDNT : "Automatic"}</span>
              <button
                type="button"
                role="switch"
                className="switch"
                aria-checked={on}
                aria-label={`Automatic light, ${cap(name)}`}
                disabled={disabled || dead}
                onClick={() => automatic(name, !on)}
              />
            </div>
          )
        })}
      </div>
    </section>
  )
}
