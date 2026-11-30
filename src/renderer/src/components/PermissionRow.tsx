import type { PermissionDecision, ToolInput } from '../../../shared/ipc'
import type { PermissionRequest } from '../hooks/useConversation'
import { relativePath } from '../../../shared/toolLabel'
import { MODE_INFO, planTarget } from '../../../shared/permissionModes'
import { usePermissionMode } from '../hooks/usePermissionMode'
import Markdown from './Markdown'
import './PermissionRow.css'

// A waiting tool call, in two parts the dialogue box places separately: the
// details scroll with the box body, and the actions stay pinned below it.

function stringField(input: ToolInput, key: string): string {
  const value = input[key]
  return typeof value === 'string' ? value : ''
}

// Claude's plan, handed over with ExitPlanMode in PLAN mode.
const PLAN_TOOL = 'ExitPlanMode'

// A labelled block of plain text that scrolls after about 12 lines.
function DetailBlock({ label, text }: { label: string; text: string }): React.JSX.Element {
  return (
    <div className="permission__field">
      <div className="permission__label">{label}</div>
      <pre className="permission__block">
        {text === '' ? <span className="permission__empty">(empty)</span> : text}
      </pre>
    </div>
  )
}

function Details({
  name,
  input,
  projectPath
}: {
  name: string
  input: ToolInput
  projectPath: string | null
}): React.JSX.Element {
  const path = relativePath(stringField(input, 'file_path'), projectPath)
  switch (name) {
    case 'Bash': {
      const description = stringField(input, 'description')
      return (
        <>
          <DetailBlock label="COMMAND" text={stringField(input, 'command')} />
          {description !== '' && <p className="permission__note">{description}</p>}
        </>
      )
    }
    case 'Edit':
      return (
        <>
          <p className="permission__path">{path}</p>
          <DetailBlock label="OLD TEXT" text={stringField(input, 'old_string')} />
          <DetailBlock label="NEW TEXT" text={stringField(input, 'new_string')} />
        </>
      )
    case 'Write':
      return (
        <>
          <p className="permission__path">{path}</p>
          <DetailBlock label="CONTENT" text={stringField(input, 'content')} />
        </>
      )
    case PLAN_TOOL: {
      // Drawn as Markdown, like a reply: a plan is Claude's writing, not a file's text.
      const plan = stringField(input, 'plan')
      return (
        <div className="permission__field">
          <div className="permission__label">PLAN</div>
          <div className="permission__block permission__plan">
            {plan === '' ? (
              <span className="permission__empty">(empty)</span>
            ) : (
              <Markdown source={plan} />
            )}
          </div>
        </div>
      )
    }
    default:
      return <DetailBlock label="INPUT" text={JSON.stringify(input, null, 2)} />
  }
}

function question(name: string, input: ToolInput, projectPath: string | null): string {
  const path = relativePath(stringField(input, 'file_path'), projectPath)
  switch (name) {
    case 'Edit':
      return `EDIT ${path}?`
    case 'Write':
      return `WRITE ${path}?`
    case 'Bash':
      return 'RUN THIS COMMAND?'
    case PLAN_TOOL:
      return 'START WITH THIS PLAN?'
    default:
      return `USE ${name.toUpperCase()}?`
  }
}

type PartProps = {
  name: string
  request: PermissionRequest
  projectPath: string | null
}

type DetailsProps = {
  name: string
  // Only what is shown, so the popup can pass a request from its own view.
  request: Pick<PermissionRequest, 'input' | 'truncated'>
  projectPath: string | null
}

// What the agent wants to do: plain text blocks that scroll after about 12 lines.
// Also the popup's details, in the compact popup and behind DETAILS.
export function PermissionDetails({ name, request, projectPath }: DetailsProps): React.JSX.Element {
  return (
    <div className="permission">
      <Details name={name} input={request.input} projectPath={projectPath} />
      {request.truncated && <p className="permission__note">Shown in part.</p>}
    </div>
  )
}

type ActionsProps = PartProps & {
  // Where this request is among those pending, shown as "1 of 2" when more than one.
  position: { index: number; total: number }
  onAnswer: (permissionId: string, decision: PermissionDecision) => void
}

// Under a plan: the mode Claude goes on in once it is approved. It follows the mode control, so
// picking another mode first changes it.
function PlanStart(): React.JSX.Element | null {
  const { state } = usePermissionMode()
  if (state === null) return null
  return (
    <span className="permission__plan-start">Goes on in {MODE_INFO[planTarget(state)].label}</span>
  )
}

// The APPROVE / DENY row from designs/2-conversation.html. Both buttons are
// disabled after one click. No keyboard shortcut and no automatic focus. For a plan, DENY
// reads KEEP PLANNING: Claude stays in PLAN and asks what to change.
export function PermissionActions({
  name,
  request,
  projectPath,
  position,
  onAnswer
}: ActionsProps): React.JSX.Element {
  return (
    <div className="permission__actions" role="group" aria-label="Permission request">
      {position.total > 1 && (
        <span className="permission__position">
          {position.index + 1} of {position.total}
        </span>
      )}
      <span
        className={`permission__question${name === PLAN_TOOL ? ' permission__question--plan' : ''}`}
      >
        {question(name, request.input, projectPath)}
      </span>
      {name === PLAN_TOOL && <PlanStart />}
      <button
        type="button"
        className="button button--primary"
        disabled={request.answering}
        onClick={() => onAnswer(request.permissionId, 'approve')}
      >
        APPROVE
      </button>
      <button
        type="button"
        className="button button--secondary"
        disabled={request.answering}
        onClick={() => onAnswer(request.permissionId, 'deny')}
      >
        {name === PLAN_TOOL ? 'KEEP PLANNING' : 'DENY'}
      </button>
    </div>
  )
}
