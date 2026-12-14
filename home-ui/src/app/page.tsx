"use client"

import { useState, type KeyboardEvent } from "react"
import { computeAlerts } from "@/lib/alerts"
import { useHome } from "@/lib/useHome"
import { silentDevices } from "@/lib/home"
import { Header } from "./Header"
import { AlertBanner, ConnectionBanner, SilentBanner } from "./Banners"
import { Lights } from "./Lights"
import { Climate } from "./Climate"
import { Music } from "./Music"
import { Doors, Vacuum } from "./Other"

const TABS = [
  { id: "lights", label: "Lights" },
  { id: "climate", label: "Climate" },
  { id: "music", label: "Music" },
  { id: "other", label: "Other" },
] as const

type Tab = (typeof TABS)[number]["id"]

export default function HomePage() {
  const { home, connection, fresh, goodAt, failed, run, retry } = useHome()
  const [tab, setTab] = useState<Tab>("lights")

  // A fault greys what was last read and stops presses that could not arrive.
  const stale = connection !== "ok" && connection !== "checking" && connection !== "connecting"
  const unlocked = home && !stale ? computeAlerts(home).filter((a) => a.severity === "warn") : []
  const silent = home && !stale ? silentDevices(home) : []
  const props = { run, failed, disabled: stale }

  const moveTab = (e: KeyboardEvent) => {
    const step = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0
    if (!step) return
    e.preventDefault()
    const next = TABS[(TABS.findIndex((t) => t.id === tab) + step + TABS.length) % TABS.length].id
    setTab(next)
    document.getElementById(`tab-${next}`)?.focus()
  }

  return (
    <main className="wrap">
      <Header connection={connection} failed={failed.size > 0} />

      {stale && <ConnectionBanner fault={connection} goodAt={goodAt} retry={retry} />}
      {unlocked.length === 0 && <SilentBanner devices={silent} />}
      {unlocked.map((a) => <AlertBanner key={a.id} title={a.title} silent={silent} />)}

      {home && (
        <>
          <div className="tabs" role="tablist" aria-label="Devices">
            {TABS.map((t) => (
              <button
                key={t.id}
                id={`tab-${t.id}`}
                type="button"
                role="tab"
                aria-selected={tab === t.id}
                aria-controls="panel"
                tabIndex={tab === t.id ? 0 : -1}
                onClick={() => setTab(t.id)}
                onKeyDown={moveTab}
              >
                {t.label}
              </button>
            ))}
          </div>
          <div id="panel" role="tabpanel" aria-labelledby={`tab-${tab}`} className={stale ? "panel stale" : "panel"}>
            {tab === "lights" && <Lights lights={home.light} {...props} />}
            {tab === "climate" && <Climate thermostats={home.thermostat} {...props} />}
            {tab === "music" && <Music speakers={home.speaker} {...props} />}
            {tab === "other" && (
              <>
                <Doors doors={home.door} fresh={fresh} />
                <Vacuum vacuums={home.vacuum} {...props} />
              </>
            )}
          </div>
        </>
      )}
    </main>
  )
}
