"use client"

import { useState } from "react"
import {
  Play, Pause, SkipBack, SkipForward,
  Volume2, VolumeX, Disc3,
} from "lucide-react"
import { Card, CardContent } from "@/components/ui/card"
import { Slider } from "@/components/ui/slider"
import { invokeCommand } from "@/lib/api"
import { cap } from "@/lib/format"

type SpeakerState = {
  is_muted: boolean
  volume: number | null
  image_url?: string
  media_title?: string
  media_artist?: string
  media_album_name?: string
  media_playlist?: string
  status?: string
}

export function MediaPlayerControllerCard({
  state,
  refresh,
}: {
  state: Record<string, SpeakerState>
  refresh: () => void
}) {
  const rooms = Object.entries(state)
  const rep = Object.values(state).find((s) => s.image_url || s.media_title) || {}
  const {
    image_url, media_title, media_artist, media_album_name, media_playlist,
  } = rep as SpeakerState

  const [vol, setVol] = useState<Record<string, number>>({})
  const [playing, setPlaying] = useState(
    () => String((rep as SpeakerState).status ?? "playing").toLowerCase() !== "paused"
  )

  const transport = (command: string) => invokeCommand("speaker", command).finally(refresh)
  const togglePlay = () => {
    const next = playing ? "pause" : "play"
    setPlaying(!playing)
    transport(next)
  }
  const handleMute = (name: string, muted: boolean) =>
    invokeCommand("speaker", muted ? "volume_mute" : "volume_unmute", [name]).finally(refresh)
  const handleVolume = (name: string, value: number[]) =>
    invokeCommand("speaker", "volume_set", [name], { volume: value[0] }).finally(refresh)

  return (
    <Card className="p-5 w-full">
      <CardContent className="flex flex-col gap-5 p-0">
        {/* Now playing */}
        <div className="flex gap-4 items-center">
          <div className="w-[104px] h-[104px] rounded-xl bg-muted grid place-items-center overflow-hidden shrink-0 shadow-sm">
            {image_url ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={image_url} alt="" className="w-full h-full object-cover" />
            ) : (
              <Disc3 className="w-9 h-9 text-muted-foreground" />
            )}
          </div>
          <div className="flex-1 min-w-0 flex flex-col gap-4">
            <div className="min-w-0">
              <div className="text-base font-semibold tracking-tight truncate">
                {media_title || "Nothing playing"}
              </div>
              {media_artist && (
                <div className="text-sm text-muted-foreground truncate">{media_artist}</div>
              )}
              {(media_album_name || media_playlist) && (
                <div className="text-xs text-muted-foreground italic truncate">
                  {media_album_name ?? media_playlist}
                </div>
              )}
            </div>
            <div className="flex items-center gap-2">
              <button
                onClick={() => transport("previous")}
                className="w-10 h-10 rounded-full grid place-items-center hover:bg-muted transition-colors cursor-pointer"
              >
                <SkipBack className="w-5 h-5 fill-current" />
              </button>
              <button
                onClick={togglePlay}
                className="w-12 h-12 rounded-full grid place-items-center bg-primary text-primary-foreground hover:opacity-90 transition-opacity cursor-pointer"
              >
                {playing ? <Pause className="w-5 h-5 fill-current" /> : <Play className="w-5 h-5 fill-current" />}
              </button>
              <button
                onClick={() => transport("next")}
                className="w-10 h-10 rounded-full grid place-items-center hover:bg-muted transition-colors cursor-pointer"
              >
                <SkipForward className="w-5 h-5 fill-current" />
              </button>
            </div>
          </div>
        </div>

        {/* Speakers */}
        <div className="flex flex-col gap-3">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
              {rooms.length} speakers
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-4">
            {rooms.map(([room, data]) => {
              const unavailable = data.status === "unavailable"
              return (
              <div key={room} className="min-w-0">
                <div className="flex items-center justify-between mb-1.5">
                  <button
                    onClick={() => handleMute(room, !data.is_muted)}
                    disabled={unavailable}
                    className="inline-flex items-center gap-2 text-sm font-medium cursor-pointer disabled:text-muted-foreground disabled:cursor-not-allowed"
                  >
                    {data.is_muted || unavailable ? (
                      <VolumeX className="w-4 h-4 text-muted-foreground" />
                    ) : (
                      <Volume2 className="w-4 h-4 text-accent-active" />
                    )}
                    <span>{cap(room)}</span>
                  </button>
                  <span className="text-xs text-muted-foreground">
                    {unavailable
                      ? "unavailable"
                      : data.is_muted
                        ? "muted"
                        : data.volume != null && `${Math.round(data.volume)}%`}
                  </span>
                </div>
                <Slider
                  value={[data.is_muted ? 0 : (vol[room] ?? data.volume ?? 0)]}
                  disabled={unavailable}
                  min={0}
                  max={100}
                  step={1}
                  onValueChange={(v) => setVol((p) => ({ ...p, [room]: v[0] }))}
                  onValueCommit={(v) => handleVolume(room, v)}
                />
              </div>
              )
            })}
          </div>
        </div>
      </CardContent>
    </Card>
  )
}
