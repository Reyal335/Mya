// Claude's permission mode: how much Claude may do without asking. One mode for every Claude
// chat, kept in settings.json. Codex and Gemini never ask (see providers.ts), so this is
// Claude's only. The values are Claude Code's own; bypassPermissions and dontAsk are not offered.

export type PermissionModeId = 'default' | 'acceptEdits' | 'plan' | 'auto'

// The menu's order, and the order Shift+Tab steps through.
export const PERMISSION_MODES: readonly PermissionModeId[] = [
  'default',
  'acceptEdits',
  'plan',
  'auto'
]

export const DEFAULT_PERMISSION_MODE: PermissionModeId = 'default'

export const MODE_INFO: Record<
  PermissionModeId,
  {
    // The chip's text, in the pixel font.
    label: string
    // The menu row's name.
    name: string
    description: string
  }
> = {
  default: {
    label: 'MANUAL',
    name: 'Manual',
    description: 'Claude asks before every edit, file write, and command.'
  },
  acceptEdits: {
    label: 'EDIT AUTO',
    name: 'Edit automatically',
    description: 'Claude edits and writes files without asking. Most commands still ask.'
  },
  plan: {
    label: 'PLAN',
    name: 'Plan',
    description:
      'Claude reads and plans, and changes nothing. You approve the plan before it starts.'
  },
  auto: {
    label: 'AUTO',
    name: 'Auto',
    description:
      'A safety check approves routine actions and blocks risky ones. Claude asks when the check cannot decide.'
  }
}

// The mode, and the mode that was on before PLAN: an approved plan goes on in that one.
export type ModeState = { mode: PermissionModeId; beforePlan: PermissionModeId }

export function isPermissionMode(value: unknown): value is PermissionModeId {
  return typeof value === 'string' && (PERMISSION_MODES as readonly string[]).includes(value)
}

// The next mode for Shift+Tab, wrapping round to the first.
export function nextPermissionMode(mode: PermissionModeId): PermissionModeId {
  const index = PERMISSION_MODES.indexOf(mode)
  return PERMISSION_MODES[(index + 1) % PERMISSION_MODES.length]
}

// The state after a change to `mode`. Going into PLAN remembers the mode it left.
export function withMode(state: ModeState, mode: PermissionModeId): ModeState {
  if (mode === 'plan' && state.mode !== 'plan') return { mode, beforePlan: state.mode }
  return { mode, beforePlan: state.beforePlan }
}

// The mode an approved plan goes on in: the mode picked now if it is not PLAN (picked while
// the plan waited), otherwise the one PLAN was entered from.
export function planTarget(state: ModeState): PermissionModeId {
  if (state.mode !== 'plan') return state.mode
  return state.beforePlan === 'plan' ? DEFAULT_PERMISSION_MODE : state.beforePlan
}

// The notice for a call auto mode's check refused. The reason is Claude Code's own, cut short.
const REASON_MAX = 300

export function autoBlockedNotice(toolName: string, reason: string | null): string {
  const text = reason?.replace(/\s+/g, ' ').trim() ?? ''
  const cut = text.length > REASON_MAX ? `${text.slice(0, REASON_MAX - 3)}...` : text
  return cut === '' ? `Auto mode blocked ${toolName}.` : `Auto mode blocked ${toolName}: ${cut}`
}

// The notice when Claude Code runs in another mode than the one asked for.
export function modeRefusedNotice(asked: PermissionModeId, got: PermissionModeId): string {
  return `Claude Code did not take ${MODE_INFO[asked].name} mode, so Claude is in ${MODE_INFO[got].name} mode.`
}

// The notice when a change could not be sent to a run that is going.
export function modeFailedNotice(wanted: PermissionModeId, still: PermissionModeId): string {
  return `Could not switch Claude to ${MODE_INFO[wanted].name} mode. Claude is still in ${MODE_INFO[still].name} mode.`
}

// A run's view of its mode: the mode last asked of Claude Code, and how many changes were sent
// that Claude Code has not yet answered with a status message (it sends one per change).
export type ModeSync = { asked: PermissionModeId; pending: number }

export function modeSyncStart(mode: PermissionModeId): ModeSync {
  return { asked: mode, pending: 0 }
}

// A change sent to Claude Code.
export function modeSent(sync: ModeSync, mode: PermissionModeId): ModeSync {
  return { asked: mode, pending: sync.pending + 1 }
}

// A change that never reached Claude Code: back to the mode it is still in.
export function modeSendFailed(sync: ModeSync, previous: PermissionModeId): ModeSync {
  return { asked: previous, pending: Math.max(0, sync.pending - 1) }
}

// A mode Claude Code reports. Only two reports are trusted to say it refused a mode: the first init
// of the run, before any change was sent, and the status that answers the last change sent. A
// later init, or a status while other changes are on their way, may be older than the latest
// pick, so it changes nothing. A missed refusal is cheaper than a false one that rewrites the
// saved mode. `refused` is the mode Claude Code is in instead, or null.
export function modeReported(
  sync: ModeSync,
  reported: PermissionModeId,
  kind: 'first-init' | 'init' | 'status'
): { sync: ModeSync; refused: PermissionModeId | null } {
  if (kind === 'init') return { sync, refused: null }
  const pending = kind === 'status' ? Math.max(0, sync.pending - 1) : sync.pending
  if (pending > 0 || reported === sync.asked) return { sync: { ...sync, pending }, refused: null }
  return { sync: { asked: reported, pending }, refused: reported }
}
