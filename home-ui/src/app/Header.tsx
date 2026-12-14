"use client"

import { useEffect, useRef, useState } from "react"
import { Ellipsis } from "lucide-react"
import type { Connection } from "@/lib/connection"
import { DIDNT } from "./props"

const STATUS: Record<Connection, string> = {
  connecting: "Connecting…",
  ok: "Updated just now",
  checking: "Checking…",
  out: "",
  house: "Not connected",
  ha: "Not connected",
  token: "Not connected",
}

export function Header({ connection, failed }: { connection: Connection; failed: boolean }) {
  const [open, setOpen] = useState(false)
  const [dark, setDark] = useState(false)
  const button = useRef<HTMLButtonElement>(null)

  // The script in the layout has already applied the saved or system colors.
  useEffect(() => {
    const system = window.matchMedia("(prefers-color-scheme: dark)")
    const apply = () => {
      const saved = localStorage.getItem("ha_theme")
      const next = saved === "dark" || (saved !== "light" && system.matches)
      document.documentElement.classList.toggle("dark", next)
      setDark(next)
    }
    apply()
    system.addEventListener("change", apply)
    return () => system.removeEventListener("change", apply)
  }, [])

  const toggleColors = () => {
    localStorage.setItem("ha_theme", dark ? "light" : "dark")
    document.documentElement.classList.toggle("dark", !dark)
    setDark(!dark)
    setOpen(false)
    button.current?.focus()
  }

  return (
    <header
      className="head"
      onKeyDown={(e) => {
        if (e.key !== "Escape" || !open) return
        setOpen(false)
        button.current?.focus()
      }}
    >
      <span className="mark" aria-hidden="true">◇</span>
      <h1>home</h1>
      <span className="status" role="status">{failed ? DIDNT : STATUS[connection]}</span>
      <button
        ref={button}
        type="button"
        className="icon"
        aria-expanded={open}
        aria-label="Menu"
        onClick={() => setOpen(!open)}
      >
        <Ellipsis />
      </button>
      {open && (
        <>
          <div className="shade" onClick={() => setOpen(false)} />
          <nav className="menu" aria-label="Menu">
            <button type="button" onClick={toggleColors}>{dark ? "Light" : "Dark"} colors</button>
            <a href="https://uptime.basha.cloud" target="_blank" rel="noopener noreferrer">Uptime</a>
            <a href="https://homeassistant.basha.cloud" target="_blank" rel="noopener noreferrer">Home Assistant</a>
            <a href="/sign-out">Sign out</a>
          </nav>
        </>
      )}
    </header>
  )
}
