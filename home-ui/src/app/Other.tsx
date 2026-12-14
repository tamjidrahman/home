"use client"

import { useState } from "react"
import { CircleHelp, DoorClosed, DoorOpen, Lock, LockOpen } from "lucide-react"
import { cap } from "@/lib/format"
import { silent, type Door, type Vacuum as VacuumState } from "@/lib/home"
import { DIDNT, type ControlProps } from "./props"

function doorIcon({ state, lock_status }: Door) {
  // A padlock only for a door that has a lock.
  if (lock_status !== undefined) return lock_status === "locked" ? Lock : silent(lock_status) ? CircleHelp : LockOpen
  return silent(state) ? CircleHelp : state === "open" ? DoorOpen : DoorClosed
}

export function Doors({ doors }: { doors: Record<string, Door> }) {
  return (
    <section className="box" aria-label="Doors">
      {Object.entries(doors).map(([name, door]) => {
        const Icon = doorIcon(door)
        const lock = door.lock_status
        const words = lock === undefined
          ? cap(door.state)
          : `${cap(door.state)}, ${silent(lock) ? "lock unavailable" : lock}`
        return (
          <div className="line" key={name}>
            <Icon aria-hidden="true" />
            <div>
              <b>{cap(name)}</b>
              {lock !== undefined && <span className="sub">{words}</span>}
            </div>
            {lock === undefined && <span className="sub">{words}</span>}
          </div>
        )
      })}
    </section>
  )
}

export function Vacuum({ vacuums, run, failed, disabled }: { vacuums: Record<string, VacuumState> } & ControlProps) {
  const [open, setOpen] = useState(false)
  const [picked, setPicked] = useState<string[]>([])

  return Object.entries(vacuums).map(([name, { status, rooms }]) => {
    const dead = silent(status)
    const busy = status === "cleaning" || status === "returning"
    const off = disabled || dead
    const command = (command: string, next: string, params?: Record<string, string[]>) =>
      run("vacuum", [["vacuum", command, [name], params]], "vacuum", [name], { status: next })
    const clean = () => {
      command("clean_room", "cleaning", { rooms: picked })
      setOpen(false)
      setPicked([])
    }
    return (
      <section className="box" key={name} aria-label="Vacuum">
        <div className="line">
          <div>
            <b>Vacuum</b>
            <span className="sub">{failed.has("vacuum") ? DIDNT : dead ? "Not answering" : cap(status)}</span>
          </div>
          {!busy && status !== "paused" && (
            <button type="button" className="btn" aria-expanded={open} disabled={off || !rooms.length} onClick={() => setOpen(!open)}>
              Rooms
            </button>
          )}
          {(busy || status === "paused") && (
            <button type="button" className="btn" disabled={off} onClick={() => command("stop", "idle")}>Stop</button>
          )}
          {!busy && (
            <button type="button" className="btn" disabled={off} onClick={() => command("start", "cleaning")}>Start</button>
          )}
        </div>
        {open && !busy && (
          <>
            <div className="chips">
              {rooms.map((room) => (
                <button
                  key={room}
                  type="button"
                  aria-pressed={picked.includes(room)}
                  disabled={off}
                  onClick={() => setPicked((p) => (p.includes(room) ? p.filter((r) => r !== room) : [...p, room]))}
                >
                  {room}
                </button>
              ))}
            </div>
            <button type="button" className="btn primary" disabled={off || !picked.length} onClick={clean}>
              {picked.length ? `Clean ${picked.length} room${picked.length > 1 ? "s" : ""}` : "Pick rooms"}
            </button>
          </>
        )}
      </section>
    )
  })
}
