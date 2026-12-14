import type { Run } from "@/lib/useHome"

export type ControlProps = {
  run: Run
  // Controls whose last command failed.
  failed: Set<string>
  disabled: boolean
}

export const DIDNT = "Didn’t change"
