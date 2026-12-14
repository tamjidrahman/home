"use client"

import { useCallback, useEffect, useRef, useState } from "react"
import { fetchHome, invokeCommand } from "./api"
import { ConnectionError, describeConnection, type Link } from "./connection"
import type { HomeData, Kind } from "./home"
import { hold, settle, withChanges, type Change } from "./changes"

const POLL_MS = 2000
const FAILED_MS = 4000
// How late the page may notice that an answer has grown old.
const TICK_MS = 500

export type Command = [kind: Kind, command: string, names: string[], params?: Record<string, string | number | boolean | string[]>]

export function useHome() {
  const [data, setData] = useState<HomeData | null>(null)
  // The clock starts when the page does, not when it was built.
  const [link, setLink] = useState<Link>({ since: 0, goodAt: null, error: null })
  const [now, setNow] = useState(0)
  const [changes, setChanges] = useState<Change[]>([])
  const [failed, setFailed] = useState<Record<string, number>>({})
  const [away, setAway] = useState(false)
  const reading = useRef(false)
  const timesHidden = useRef(0)
  const signedOut = useRef(false)
  const nextId = useRef(0)

  const read = useCallback(async () => {
    // Only a fresh sign-in helps once it has ended, and each refused read starts another one.
    if (reading.current || signedOut.current || document.hidden) return
    reading.current = true
    const readAt = Date.now()
    const hiddenBefore = timesHidden.current
    try {
      const home = await fetchHome()
      // A hidden page can be suspended, so this answer may be hours old.
      if (timesHidden.current !== hiddenBefore) return
      const at = Date.now()
      setData(home)
      setLink({ since: at, goodAt: at, error: null })
      setChanges((held) => settle(held, home, readAt))
    } catch (e) {
      const error = e as ConnectionError
      signedOut.current = error.fault === "out"
      // Keep the last good state; the page says it is not current.
      setLink((l) => ({ ...l, error }))
    } finally {
      reading.current = false
      setNow(Date.now())
    }
  }, [])

  useEffect(() => {
    let poll: ReturnType<typeof setInterval> | undefined
    const watch = () => {
      clearInterval(poll)
      // Drawn on the way out, so that the frame shown on return makes no claim about now.
      setAway(document.hidden)
      if (document.hidden) {
        timesHidden.current++
        return
      }
      const at = Date.now()
      // Time spent hidden is not the house being silent.
      setLink((l) => ({ ...l, since: at, error: l.error?.fault === "out" ? l.error : null }))
      setNow(at)
      read()
      poll = setInterval(read, POLL_MS)
    }
    watch()
    document.addEventListener("visibilitychange", watch)
    const clock = setInterval(() => setNow(Date.now()), TICK_MS)
    return () => {
      document.removeEventListener("visibilitychange", watch)
      clearInterval(poll)
      clearInterval(clock)
    }
  }, [read])

  const run = useCallback((control: string, commands: Command[], kind: Kind, names: string[], set: Change["set"] | null) => {
    const id = ++nextId.current
    if (set) setChanges((held) => hold(held, names.map((name) => ({ id, kind, name, set }))))
    setFailed((f) => Object.fromEntries(Object.entries(f).filter(([key]) => key !== control)))
    Promise.all(commands.map((c) => invokeCommand(...c))).then(
      () => setChanges((held) => held.map((c) => (c.id === id ? { ...c, doneAt: Date.now() } : c))),
      (error: ConnectionError) => {
        setChanges((held) => held.filter((c) => c.id !== id))
        setFailed((f) => ({ ...f, [control]: Date.now() }))
        if (error.fault === "out") {
          signedOut.current = true
          setLink((l) => ({ ...l, error }))
        }
      }
    )
  }, [])

  const recent = Object.keys(failed).filter((key) => now - failed[key] < FAILED_MS)

  const connection = now ? describeConnection(link, now) : ("connecting" as const)

  return {
    home: data && withChanges(data, changes),
    connection,
    fresh: !away && connection === "ok",
    goodAt: link.goodAt,
    failed: new Set(recent),
    run,
    retry: read,
  }
}

export type Run = ReturnType<typeof useHome>["run"]
