"use client"

import { useEffect, useState, useCallback } from "react"
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs"
import { Sun, Moon, LogOut } from "lucide-react"
import {
  fetchDeviceStatus, fetchDeviceCommands, invokeCommand, type Command,
} from "@/lib/api"
import { describeConnection, ConnectionError } from "@/lib/connection"
import { computeAlerts, type Alert } from "@/lib/alerts"
import { SuiteSwitcher } from "./SuiteSwitcher"
import { AlertsBell, AlertBanners } from "./Alerts"
import { ThermostatCard } from "./ThermostatCard"
import { LightTile } from "./LightTile"
import { MediaPlayerControllerCard } from "./MediaPlayerControllerCard"
import { OtherDeviceCard } from "./OtherDeviceCard"
import { ConnectionWarning } from "./ConnectionWarning"
import { cn } from "@/lib/utils"

const ENTITY_TYPES = ["light", "speaker", "thermostat", "vacuum", "door"]

const TABS = [
  { id: "lights", label: "Lights", types: ["light"] },
  { id: "thermostat", label: "Thermostat", types: ["thermostat"] },
  { id: "media", label: "Media", types: ["speaker"] },
  { id: "other", label: "Other", types: ["vacuum", "door"] },
]

type ThemePref = "light" | "dark" | "system"

export default function HomePage() {
  const [data, setData] = useState<Record<string, Record<string, any>>>({})
  const [commands, setCommands] = useState<Record<string, Command[]>>({})
  const [errors, setErrors] = useState<Record<string, ConnectionError | null>>({})
  const [activeTab, setActiveTab] = useState("lights")
  const [dismissed, setDismissed] = useState<string[]>([])

  // ---- theme (system + manual toggle, persisted) ----
  const [theme, setTheme] = useState<ThemePref>("system")
  const [sysDark, setSysDark] = useState(false)

  useEffect(() => {
    const saved = localStorage.getItem("ha_theme") as ThemePref | null
    if (saved) setTheme(saved)
    const mq = window.matchMedia("(prefers-color-scheme: dark)")
    setSysDark(mq.matches)
    const onChange = (e: MediaQueryListEvent) => setSysDark(e.matches)
    mq.addEventListener("change", onChange)
    return () => mq.removeEventListener("change", onChange)
  }, [])

  const dark = theme === "dark" || (theme === "system" && sysDark)
  useEffect(() => {
    document.documentElement.classList.toggle("dark", dark)
  }, [dark])
  const setThemePref = (t: ThemePref) => {
    setTheme(t)
    localStorage.setItem("ha_theme", t)
  }

  // ---- data ----
  const refreshEntity = useCallback(async (type: string) => {
    try {
      const r = await fetchDeviceStatus(type)
      setData((prev) => ({ ...prev, [type]: r }))
      setErrors((prev) => ({ ...prev, [type]: null }))
    } catch (e) {
      // Keep the last good state; the warning says it is not current.
      setErrors((prev) => ({ ...prev, [type]: e as ConnectionError }))
    }
  }, [])

  useEffect(() => { ENTITY_TYPES.forEach(refreshEntity) }, [refreshEntity])

  const connection = describeConnection(ENTITY_TYPES, errors)
  const failing = connection.state === "down" || connection.state === "partial" ? connection : null
  const signedOut = failing?.signedOut ?? false

  // Commands are read once a type answers, so they return after an outage.
  const answering = ENTITY_TYPES.filter((t) => errors[t] === null).join()
  useEffect(() => {
    for (const type of answering ? answering.split(",") : []) {
      fetchDeviceCommands(type).then(
        (c) => setCommands((prev) => ({ ...prev, [type]: c })),
        () => {} // the status poll reports the failure
      )
    }
  }, [answering])

  // Poll the active tab's types every 2s. After any failure poll them all, so
  // the warning covers what is failing now rather than only the open tab.
  const anyFailing = failing != null
  useEffect(() => {
    // Only a fresh sign-in helps now, and each refused poll starts another one.
    if (signedOut) return
    const types = anyFailing ? ENTITY_TYPES : TABS.find((t) => t.id === activeTab)?.types ?? []
    const iv = setInterval(() => types.forEach(refreshEntity), 2000)
    return () => clearInterval(iv)
  }, [activeTab, anyFailing, signedOut, refreshEntity])

  // ---- alerts ----
  const alerts = computeAlerts(data).filter((a) => !dismissed.includes(a.id))
  const onAlertAction = (a: Alert) => {
    if (!a.action) return
    invokeCommand(a.action.type, a.action.command, [a.action.name]).finally(() =>
      refreshEntity(a.action!.type)
    )
  }
  const onDismiss = (id: string) => setDismissed((d) => [...d, id])

  // ---- derived ----
  const lights = data.light ?? {}
  const thermostats = data.thermostat ?? {}
  const speakers = data.speaker ?? {}
  const lightsOn = Object.values(lights).filter((l: any) => l.status === "on").length
  const others: [string, string, any][] = []
  for (const t of ["vacuum", "door"]) {
    for (const [n, s] of Object.entries(data[t] ?? {})) others.push([t, n, s])
  }

  // A dash, not a zero, for what has not been read.
  const counts: Record<string, string | number> = {
    lights: data.light ? `${lightsOn}/${Object.keys(lights).length}` : "–",
    thermostat: data.thermostat ? Object.keys(thermostats).length : "–",
    media: data.speaker ? Object.keys(speakers).length : "–",
    other: data.vacuum || data.door ? others.length : "–",
  }

  return (
    <div className="max-w-[940px] mx-auto px-6 pt-7 pb-28">
      {/* App bar */}
      <header className="flex items-center justify-between mb-6">
        <SuiteSwitcher />
        <div className="flex items-center gap-2">
          <span
            className={cn(
              "inline-flex items-center gap-1.5 h-[30px] px-3 rounded-full text-[12.5px] font-medium mr-1",
              failing || alerts.length ? "text-warm bg-warm/15" : "text-muted-foreground bg-muted"
            )}
          >
            <span
              className={cn(
                "w-1.5 h-1.5 rounded-full",
                failing || alerts.length
                  ? "bg-warm"
                  : connection.state === "ok"
                    ? "bg-[oklch(0.72_0.17_150)]"
                    : "bg-muted-foreground"
              )}
            />
            {failing
              ? failing.state === "down" ? "Not connected" : "Partly connected"
              : alerts.length
                ? `${alerts.length} alert${alerts.length > 1 ? "s" : ""}`
                : connection.state === "ok" ? "All systems ok" : "Connecting…"}
          </span>
          <AlertsBell alerts={alerts} onAction={onAlertAction} onDismiss={onDismiss} />
          <button
            onClick={() => setThemePref(dark ? "light" : "dark")}
            title="Toggle theme"
            className="w-9 h-9 rounded-[9px] border border-border bg-card grid place-items-center hover:bg-muted transition-colors cursor-pointer"
          >
            {dark ? <Sun className="w-[18px] h-[18px]" /> : <Moon className="w-[18px] h-[18px]" />}
          </button>
          <a
            href="/outpost.goauthentik.io/sign_out"
            title="Sign out"
            aria-label="Sign out"
            className="w-9 h-9 rounded-[9px] border border-border bg-card grid place-items-center hover:bg-muted transition-colors"
          >
            <LogOut className="w-[18px] h-[18px]" />
          </a>
        </div>
      </header>

      {failing && <ConnectionWarning {...failing} />}
      <AlertBanners alerts={alerts} onAction={onAlertAction} onDismiss={onDismiss} />

      <Tabs value={activeTab} onValueChange={setActiveTab}>
        <TabsList className="bg-muted rounded-xl p-1 h-auto gap-1">
          {TABS.map((t) => (
            <TabsTrigger
              key={t.id}
              value={t.id}
              className="rounded-lg px-4 py-1.5 text-[13.5px] font-medium data-[state=active]:bg-card data-[state=active]:shadow-sm"
            >
              {t.label}
              <span className="ml-1.5 text-[11px] px-1.5 py-0.5 rounded-full bg-black/5 dark:bg-white/10 text-muted-foreground">
                {counts[t.id]}
              </span>
            </TabsTrigger>
          ))}
        </TabsList>

        <TabsContent value="lights" className="mt-6">
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3.5">
            {Object.entries(lights).map(([name, state]) => (
              <LightTile
                key={name}
                name={name}
                state={state}
                refresh={() => refreshEntity("light")}
              />
            ))}
          </div>
        </TabsContent>

        <TabsContent value="thermostat" className="mt-6">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {Object.entries(thermostats).map(([name, state]) => (
              <ThermostatCard
                key={name}
                name={name}
                state={state}
                refresh={() => refreshEntity("thermostat")}
              />
            ))}
          </div>
        </TabsContent>

        <TabsContent value="media" className="mt-6">
          <div className="max-w-[560px] mx-auto">
            <MediaPlayerControllerCard
              state={speakers}
              refresh={() => refreshEntity("speaker")}
            />
          </div>
        </TabsContent>

        <TabsContent value="other" className="mt-6">
          <div className="flex flex-col gap-3">
            {others.map(([type, name, state]) => (
              <OtherDeviceCard
                key={`${type}:${name}`}
                type={type}
                name={name}
                state={state}
                commands={commands[type] ?? []}
                refresh={() => refreshEntity(type)}
              />
            ))}
          </div>
        </TabsContent>
      </Tabs>
    </div>
  )
}
