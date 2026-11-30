import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  PERMISSION_MODES,
  autoBlockedNotice,
  isPermissionMode,
  modeFailedNotice,
  modeRefusedNotice,
  modeReported,
  modeSendFailed,
  modeSent,
  modeSyncStart,
  nextPermissionMode,
  planTarget,
  withMode
} from './permissionModes.ts'

test('only the four offered modes are modes', () => {
  for (const mode of PERMISSION_MODES) assert.equal(isPermissionMode(mode), true)
  for (const value of ['bypassPermissions', 'dontAsk', '', 'AUTO', null, 3, undefined]) {
    assert.equal(isPermissionMode(value), false)
  }
})

test('Shift+Tab steps through the modes in menu order and wraps', () => {
  assert.equal(nextPermissionMode('default'), 'acceptEdits')
  assert.equal(nextPermissionMode('acceptEdits'), 'plan')
  assert.equal(nextPermissionMode('plan'), 'auto')
  assert.equal(nextPermissionMode('auto'), 'default')
})

test('going into PLAN remembers the mode it left, and only then', () => {
  const start = { mode: 'auto', beforePlan: 'default' } as const
  const planning = withMode(start, 'plan')
  assert.deepEqual(planning, { mode: 'plan', beforePlan: 'auto' })
  // Picking PLAN again keeps what it was entered from.
  assert.deepEqual(withMode(planning, 'plan'), planning)
  // Leaving PLAN keeps the memory, which matters only the next time PLAN is entered.
  assert.deepEqual(withMode(planning, 'acceptEdits'), { mode: 'acceptEdits', beforePlan: 'auto' })
})

test('an approved plan goes on in the mode PLAN was entered from', () => {
  assert.equal(planTarget({ mode: 'plan', beforePlan: 'auto' }), 'auto')
  assert.equal(planTarget({ mode: 'plan', beforePlan: 'default' }), 'default')
})

test('a mode picked while the plan waits wins', () => {
  assert.equal(planTarget({ mode: 'acceptEdits', beforePlan: 'auto' }), 'acceptEdits')
})

test('a broken memory of PLAN itself falls back to Manual', () => {
  assert.equal(planTarget({ mode: 'plan', beforePlan: 'plan' }), 'default')
})

test('auto mode notices name the tool and keep the reason short and on one line', () => {
  assert.equal(autoBlockedNotice('Bash', null), 'Auto mode blocked Bash.')
  assert.equal(autoBlockedNotice('Bash', '  '), 'Auto mode blocked Bash.')
  assert.equal(
    autoBlockedNotice('Bash', 'Deletes files\noutside the project.'),
    'Auto mode blocked Bash: Deletes files outside the project.'
  )
  const long = autoBlockedNotice('Write', 'x'.repeat(500))
  assert.equal(long.length, 'Auto mode blocked Write: '.length + 300)
  assert.ok(long.endsWith('...'))
})

test('a refused mode names both modes', () => {
  assert.equal(
    modeRefusedNotice('auto', 'default'),
    'Claude Code did not take Auto mode, so Claude is in Manual mode.'
  )
})

test('a failed change names the mode wanted and the mode Claude is still in', () => {
  assert.equal(
    modeFailedNotice('default', 'auto'),
    'Could not switch Claude to Manual mode. Claude is still in Auto mode.'
  )
})

test('the first init in another mode than asked is a refusal', () => {
  const { sync, refused } = modeReported(modeSyncStart('auto'), 'default', 'first-init')
  assert.equal(refused, 'default')
  assert.deepEqual(sync, { asked: 'default', pending: 0 })
  assert.equal(modeReported(modeSyncStart('auto'), 'auto', 'first-init').refused, null)
})

test('a later init never counts: it may be older than the latest pick', () => {
  const sent = modeSent(modeSyncStart('default'), 'auto')
  // The next turn's init still carries the old mode: the change was read after it was made.
  const { sync, refused } = modeReported(sent, 'default', 'init')
  assert.equal(refused, null)
  assert.deepEqual(sync, sent)
})

test('the status answering the only change settles it', () => {
  const sent = modeSent(modeSyncStart('default'), 'auto')
  const { sync, refused } = modeReported(sent, 'auto', 'status')
  assert.equal(refused, null)
  assert.deepEqual(sync, { asked: 'auto', pending: 0 })
})

test('the status answering the last change, in another mode, is a refusal', () => {
  const sent = modeSent(modeSyncStart('default'), 'auto')
  const { sync, refused } = modeReported(sent, 'default', 'status')
  assert.equal(refused, 'default')
  assert.deepEqual(sync, { asked: 'default', pending: 0 })
})

test('fast picks round to the start and back raise no false refusal', () => {
  // A, B, A: three changes sent, three statuses answer in order.
  let sync = modeSyncStart('default')
  sync = modeSent(sync, 'acceptEdits')
  sync = modeSent(sync, 'plan')
  sync = modeSent(sync, 'acceptEdits')
  for (const reported of ['acceptEdits', 'plan', 'acceptEdits'] as const) {
    const next = modeReported(sync, reported, 'status')
    assert.equal(next.refused, null)
    sync = next.sync
  }
  assert.deepEqual(sync, { asked: 'acceptEdits', pending: 0 })
})

test('a change that failed to send goes back to the mode Claude is in', () => {
  const sent = modeSent(modeSyncStart('auto'), 'default')
  assert.deepEqual(modeSendFailed(sent, 'auto'), { asked: 'auto', pending: 0 })
  assert.deepEqual(modeSendFailed(modeSyncStart('auto'), 'auto'), { asked: 'auto', pending: 0 })
})
