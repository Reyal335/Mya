import { useSyncExternalStore } from 'react'
import {
  DEFAULT_PERMISSION_MODE,
  nextPermissionMode,
  withMode,
  type ModeState,
  type PermissionModeId
} from '../../../shared/permissionModes'

// Claude's permission mode, one for every Claude chat. Shared by the composer's mode control and
// the plan's APPROVE line, and kept for the whole session. Main is the owner: a pick here shows at
// once and main's change event (also sent when an approved plan moves the mode) has the last word.
let cached: ModeState | null = null
let started = false
const listeners = new Set<() => void>()

function publish(next: ModeState): void {
  cached = next
  for (const listener of listeners) listener()
}

// Main's mode, read again. A first read that fails is tried again a few times: until one
// answers, the mode control stays hidden and Shift+Tab moves focus as usual.
const READ_TRIES = 3
const READ_RETRY_MS = 2_000

function readMode(triesLeft: number, overwrite: boolean): void {
  window.mya.agent
    .getMode()
    .then((state) => {
      // A change event that came first is newer, unless this read is a correction.
      if (overwrite || cached === null) publish(state)
    })
    .catch((err: unknown) => {
      console.error('Could not read the permission mode:', err)
      if (triesLeft > 1) setTimeout(() => readMode(triesLeft - 1, overwrite), READ_RETRY_MS)
    })
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener)
  if (!started) {
    started = true
    window.mya.agent.onModeChange(publish)
    readMode(READ_TRIES, false)
  }
  return () => {
    listeners.delete(listener)
  }
}

// Shows the pick at once. Main refusing it, or not answering, puts back main's own mode.
function setMode(mode: PermissionModeId): void {
  publish(withMode(cached ?? { mode, beforePlan: DEFAULT_PERMISSION_MODE }, mode))
  window.mya.agent
    .setMode(mode)
    .then((result) => {
      if (!result.ok) readMode(1, true)
    })
    .catch((err: unknown) => {
      console.error('Could not save the permission mode:', err)
      readMode(1, true)
    })
}

export type PermissionModeStore = {
  // null until main answers.
  state: ModeState | null
  setMode: (mode: PermissionModeId) => void
  // Shift+Tab: the next mode, which it returns. null before main has answered.
  cycle: () => PermissionModeId | null
}

export function usePermissionMode(): PermissionModeStore {
  const state = useSyncExternalStore(subscribe, () => cached)
  return {
    state,
    setMode,
    cycle: () => {
      if (cached === null) return null
      const next = nextPermissionMode(cached.mode)
      setMode(next)
      return next
    }
  }
}
