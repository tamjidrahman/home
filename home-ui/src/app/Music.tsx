"use client"

import { useState } from "react"
import { Pause, Play, SkipBack, SkipForward, Volume2, VolumeX } from "lucide-react"
import { cap } from "@/lib/format"
import { musicTargets, silent, type Speaker } from "@/lib/home"
import type { Command } from "@/lib/useHome"
import { DIDNT, type ControlProps } from "./props"

function VolumeRow({ name, speaker, run, failed, disabled }: { name: string; speaker: Speaker } & ControlProps) {
  const [draft, setDraft] = useState<number | null>(null)
  const control = `volume:${name}`
  const muted = speaker.is_muted === true

  if (silent(speaker.status))
    return (
      <div className="row">
        <span className="speaker"><span className="icon" />{cap(name)}</span>
        <span className="sub">Not answering</span>
      </div>
    )

  const shown = draft ?? (muted ? 0 : (speaker.volume ?? 0))
  const mute = () =>
    run(control, [["speaker", muted ? "volume_unmute" : "volume_mute", [name]]], "speaker", [name], { is_muted: !muted })
  const commit = () => {
    if (draft === null) return
    setDraft(null)
    const commands: Command[] = [["speaker", "volume_set", [name], { volume: draft }]]
    // Home Assistant keeps a muted speaker muted when its volume is set.
    if (muted) commands.push(["speaker", "volume_unmute", [name]])
    run(control, commands, "speaker", [name], { volume: draft, is_muted: false })
  }

  return (
    <div className="row">
      <span className="speaker">
        <button
          type="button"
          className="icon"
          aria-label={`${muted ? "Unmute" : "Mute"} ${cap(name)}`}
          disabled={disabled}
          onClick={mute}
        >
          {muted ? <VolumeX /> : <Volume2 />}
        </button>
        {cap(name)}
      </span>
      <input
        type="range"
        min={0}
        max={100}
        value={shown}
        aria-label={`${cap(name)} volume`}
        disabled={disabled}
        onChange={(e) => setDraft(Number(e.target.value))}
        onPointerUp={commit}
        onPointerCancel={() => setDraft(null)}
        onKeyUp={commit}
        onBlur={commit}
      />
      <output>{failed.has(control) ? DIDNT : muted && draft === null ? "Muted" : `${shown}%`}</output>
    </div>
  )
}

export function Music({ speakers, ...props }: { speakers: Record<string, Speaker> } & ControlProps) {
  const { run, failed, disabled } = props
  const all = Object.values(speakers)
  const targets = musicTargets(speakers)
  const titled =
    all.find((s) => s.status === "playing" && s.media_title) ?? all.find((s) => !silent(s.status) && s.media_title)
  const rooms = all.filter((s) => s.status === "playing").length
  const state = rooms
    ? `${rooms} room${rooms > 1 ? "s" : ""}`
    : all.some((s) => s.status === "paused") ? "paused" : ""
  const dead = !targets.leaders.length

  const send = (command: string, status?: string) =>
    run(
      "music",
      // One request each, so that one group's failure does not stop the others.
      targets.leaders.map((leader): Command => ["speaker", command, [leader]]),
      "speaker",
      targets.members,
      status ? { status } : null
    )

  return (
    <section className="box" aria-label="Music">
      <div className="line">
        <div>
          <b>{titled?.media_title ?? "Nothing playing"}</b>
          <span className="sub">
            {failed.has("music") ? DIDNT : [titled?.media_artist, state].filter(Boolean).join(" · ")}
          </span>
        </div>
        <button type="button" className="icon" aria-label="Previous song" disabled={disabled || dead} onClick={() => send("previous")}>
          <SkipBack fill="currentColor" />
        </button>
        <button
          type="button"
          className="icon strong"
          aria-label={targets.playing ? "Pause" : "Play"}
          disabled={disabled || dead}
          onClick={() => (targets.playing ? send("pause", "paused") : send("play", "playing"))}
        >
          {targets.playing ? <Pause fill="currentColor" /> : <Play fill="currentColor" />}
        </button>
        <button type="button" className="icon" aria-label="Next song" disabled={disabled || dead} onClick={() => send("next")}>
          <SkipForward fill="currentColor" />
        </button>
      </div>
      {Object.entries(speakers).map(([name, speaker]) => (
        <VolumeRow key={name} name={name} speaker={speaker} {...props} />
      ))}
    </section>
  )
}
