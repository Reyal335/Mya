import { app } from 'electron'
import { readFile, stat } from 'fs/promises'
import { basename, join } from 'path'
import type { PartyPanelMode, ProjectInfo } from '../shared/ipc'
import { DEFAULT_MASCOT_ID } from '../shared/mascotRules'
import { AUTO, providerOf, type ModelChoice, type ProviderId } from '../shared/models'
import {
  DEFAULT_PERMISSION_MODE,
  isPermissionMode,
  type ModeState
} from '../shared/permissionModes'
import { savedDefault } from '../shared/providers'
import { DEFAULT_THEME, isValidFade, type ThemeChoice } from '../shared/themes'
import { writeFileSafely } from './safeWrite'

type RawSettings = Record<string, unknown>

function settingsPath(): string {
  return join(app.getPath('userData'), 'settings.json')
}

// A missing or corrupt file means empty settings, never a crash.
async function readSettings(): Promise<RawSettings> {
  try {
    const parsed: unknown = JSON.parse(await readFile(settingsPath(), 'utf8'))
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      return parsed as RawSettings
    }
  } catch {
    // Fall through to empty settings.
  }
  return {}
}

// One read-change-write at a time, so two settings never overwrite each other.
// Keys this version does not know are kept.
let queue: Promise<unknown> = Promise.resolve()

function updateSettings(patch: RawSettings): Promise<void> {
  const task = async (): Promise<void> => {
    const next = { ...(await readSettings()), ...patch }
    await writeFileSafely(settingsPath(), JSON.stringify(next, null, 2))
  }
  const result = queue.then(task, task)
  queue = result.catch(() => {})
  return result
}

async function isDirectory(path: string): Promise<boolean> {
  try {
    return (await stat(path)).isDirectory()
  } catch {
    return false
  }
}

export function toProjectInfo(path: string): ProjectInfo {
  return { path, name: basename(path) || path }
}

// The project open in this app session. Loaded once at startup.
let currentProject: ProjectInfo | null = null

export async function loadProject(): Promise<void> {
  const { projectPath } = await readSettings()
  currentProject =
    typeof projectPath === 'string' && (await isDirectory(projectPath))
      ? toProjectInfo(projectPath)
      : null
}

export function getProject(): ProjectInfo | null {
  return currentProject
}

export async function setProject(path: string): Promise<ProjectInfo> {
  currentProject = toProjectInfo(path)
  try {
    await updateSettings({ projectPath: path })
  } catch (err) {
    // The project still opens for this session; it just won't be remembered.
    console.error('Could not save settings:', err instanceof Error ? err.message : err)
  }
  return currentProject
}

// The chosen mascot's id as saved. The caller checks it still exists and works.
export async function getActiveMascotId(): Promise<string> {
  const { activeMascotId } = await readSettings()
  return typeof activeMascotId === 'string' ? activeMascotId : DEFAULT_MASCOT_ID
}

export function setActiveMascotId(id: string): Promise<void> {
  return updateSettings({ activeMascotId: id })
}

// The party panel as I last left it with its collapse button, or null before I
// have chosen.
export async function getPartyPanel(): Promise<PartyPanelMode | null> {
  const { partyPanel } = await readSettings()
  return partyPanel === 'open' || partyPanel === 'rail' ? partyPanel : null
}

export function setPartyPanel(mode: PartyPanelMode): Promise<void> {
  return updateSettings({ partyPanel: mode })
}

// The model and thinking choice a new chat starts from. AUTO and AUTO until I save
// one with "Use for new chats too". A value that is not text reads as AUTO.
export async function getDefaultChoice(): Promise<ModelChoice> {
  const { defaultModel, defaultEffort } = await readSettings()
  return {
    model: typeof defaultModel === 'string' && defaultModel !== '' ? defaultModel : AUTO,
    effort: typeof defaultEffort === 'string' && defaultEffort !== '' ? defaultEffort : AUTO
  }
}

export function setDefaultChoice(choice: ModelChoice): Promise<void> {
  return updateSettings({ defaultModel: choice.model, defaultEffort: choice.effort })
}

// The model and level a new chat of each provider starts on, kept in settings.json as
// providerDefaults: { claude?, codex?, gemini? }. "Use for new <Provider> chats too" saves a pick
// here. Before there was one default per provider, settings.json held a single defaultModel and
// defaultEffort: it counts as the default of the provider its model belongs to. null means nothing
// was saved for the provider, and the caller works out its start from the models it offers.
export async function getProviderDefault(provider: ProviderId): Promise<ModelChoice | null> {
  return savedDefault(await readSettings(), provider)
}

export async function setProviderDefault(
  provider: ProviderId,
  choice: ModelChoice
): Promise<void> {
  if (providerOf(choice.model) !== provider) return
  const { providerDefaults } = await readSettings()
  const all =
    providerDefaults !== null && typeof providerDefaults === 'object'
      ? { ...(providerDefaults as Record<string, unknown>) }
      : {}
  all[provider] = { model: choice.model, effort: choice.effort }
  await updateSettings({ providerDefaults: all })
}

// The chat theme new chats and chats with no theme of their own use. Tokyo Night at
// 60% fade until I save another. A saved value that is not a theme and a fade reads
// as that default.
export async function getDefaultTheme(): Promise<ThemeChoice> {
  const { defaultTheme } = await readSettings()
  if (
    defaultTheme !== null &&
    typeof defaultTheme === 'object' &&
    typeof (defaultTheme as ThemeChoice).themeId === 'string' &&
    isValidFade((defaultTheme as ThemeChoice).fade)
  ) {
    const { themeId, fade } = defaultTheme as ThemeChoice
    return { themeId, fade }
  }
  return DEFAULT_THEME
}

export function setDefaultTheme(theme: ThemeChoice): Promise<void> {
  return updateSettings({ defaultTheme: { themeId: theme.themeId, fade: theme.fade } })
}

// Popups are on until I turn them off.
export async function getPopups(): Promise<boolean> {
  const { popups } = await readSettings()
  return popups !== false
}

export function setPopups(on: boolean): Promise<void> {
  return updateSettings({ popups: on })
}

// AUTO on CHAT's dialogue box: collapse while I scroll back, open for new replies. On until
// I turn it off.
export async function getDialogueAutoCollapse(): Promise<boolean> {
  const { dialogueAutoCollapse } = await readSettings()
  return dialogueAutoCollapse !== false
}

export function setDialogueAutoCollapse(on: boolean): Promise<void> {
  return updateSettings({ dialogueAutoCollapse: on })
}

// The project's own test command for boss fights, or '' to use the usual runners. Kept
// in settings.json as testCommands[projectPath].
const MAX_TEST_COMMAND = 200

export async function getTestCommand(projectPath: string): Promise<string> {
  const { testCommands } = await readSettings()
  if (!testCommands || typeof testCommands !== 'object') return ''
  const value = (testCommands as Record<string, unknown>)[projectPath]
  return typeof value === 'string' ? value : ''
}

// Returns the command as saved (trimmed, one line), or null when it is not text.
export async function setTestCommand(projectPath: string, raw: unknown): Promise<string | null> {
  if (typeof raw !== 'string') return null
  const command = raw
    .replace(/[\r\n]+/g, ' ')
    .trim()
    .slice(0, MAX_TEST_COMMAND)
  const { testCommands } = await readSettings()
  const all =
    testCommands && typeof testCommands === 'object'
      ? { ...(testCommands as Record<string, unknown>) }
      : {}
  if (command === '') delete all[projectPath]
  else all[projectPath] = command
  await updateSettings({ testCommands: all })
  return command
}

// Claude's permission mode for every Claude chat, and the mode PLAN was entered from. MANUAL
// until I pick another. A saved value that is not one of the four modes reads as MANUAL.
export async function getModeState(): Promise<ModeState> {
  const { permissionMode, permissionModeBeforePlan } = await readSettings()
  return {
    mode: isPermissionMode(permissionMode) ? permissionMode : DEFAULT_PERMISSION_MODE,
    beforePlan: isPermissionMode(permissionModeBeforePlan)
      ? permissionModeBeforePlan
      : DEFAULT_PERMISSION_MODE
  }
}

export function setModeState(state: ModeState): Promise<void> {
  return updateSettings({ permissionMode: state.mode, permissionModeBeforePlan: state.beforePlan })
}

// OPEN IN EDITOR is off until I turn it on.
export async function getOpenInEditor(): Promise<boolean> {
  const { openInEditor } = await readSettings()
  return openInEditor === true
}

export function setOpenInEditor(on: boolean): Promise<void> {
  return updateSettings({ openInEditor: on })
}

// The bosses I turned POOL off for, by id. A missing list means every boss is in. An entry that
// is not text is dropped, and an id is kept once.
export async function getBossesOutOfPool(): Promise<string[]> {
  const { bossesOutOfPool } = await readSettings()
  if (!Array.isArray(bossesOutOfPool)) return []
  return [...new Set(bossesOutOfPool.filter((id): id is string => typeof id === 'string'))]
}

export function setBossesOutOfPool(ids: string[]): Promise<void> {
  return updateSettings({ bossesOutOfPool: [...new Set(ids)] })
}
