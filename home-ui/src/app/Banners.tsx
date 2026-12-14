import { LockOpen, WifiOff } from "lucide-react"
import type { Fault } from "@/lib/connection"
import type { Silent } from "@/lib/home"

const FAULTS: Record<Fault, { title: string; detail: string; action: string }> = {
  out: {
    title: "You’re signed out",
    detail: "Use the same account as your other homelab pages.",
    action: "Sign in",
  },
  house: {
    title: "Can’t reach the house",
    detail: "The page opened, but the house is not answering. Away from home? Turn on Tailscale.",
    action: "Try again",
  },
  ha: {
    title: "Home Assistant isn’t answering",
    detail: "The page works. Home Assistant, which runs the devices, does not.",
    action: "Try again",
  },
  token: {
    title: "Home Assistant refused the token",
    detail: "The server’s token was deleted or replaced. Save a new one in Vault.",
    action: "Try again",
  },
}

type ConnectionProps = { fault: Fault; goodAt: number | null; retry: () => void }

export function ConnectionBanner({ fault, goodAt, retry }: ConnectionProps) {
  const { title, detail, action } = FAULTS[fault]
  return (
    <div className="banner top" role="alert">
      <WifiOff aria-hidden="true" />
      <div>
        <b>{title}</b>
        <p>{detail}</p>
        {goodAt !== null && (
          <p className="asof">
            Shown as it was at {new Date(goodAt).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" })}. Wall
            switches still work.
          </p>
        )}
      </div>
      {/* Only a full load reaches the sign-in page. For any other fault it could
          swap the last known state for the browser's own error page. */}
      <button type="button" className="btn" onClick={fault === "out" ? () => window.location.reload() : retry}>
        {action}
      </button>
    </div>
  )
}

function summary(devices: Silent[]) {
  const word = devices.every((d) => d.word === "unavailable") ? "unavailable" : "not answering"
  return devices.length === 1 ? `${devices[0].label} is ${word}` : `${devices.length} devices are ${word}`
}

// One banner for an unlocked door and silent devices together: a second one would
// push the open tab's devices off a phone's screen.
export function AlertBanner({ title, silent }: { title: string; silent: Silent[] }) {
  return (
    <div className="banner" role="alert">
      <LockOpen aria-hidden="true" />
      <div>
        <b>{title}</b>
        <p>Lock it at the door.</p>
        {silent.length > 0 && <p className="asof">{summary(silent)}.</p>}
      </div>
    </div>
  )
}

export function SilentBanner({ devices }: { devices: Silent[] }) {
  if (!devices.length) return null
  return (
    <div className="banner" role="status">
      <div>
        <b>{summary(devices)}</b>
        <p>{devices.length > 1 && `${devices.map((d) => d.label).join(", ")}. `}Everything else works.</p>
      </div>
    </div>
  )
}
