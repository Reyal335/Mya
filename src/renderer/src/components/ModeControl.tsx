import { useEffect, useId, useRef, useState, type KeyboardEvent } from 'react'
import { MODE_INFO, PERMISSION_MODES, type PermissionModeId } from '../../../shared/permissionModes'
import { usePermissionMode } from '../hooks/usePermissionMode'
import './ModeControl.css'

// On a Claude chat only: the permission mode, as a chip in the composer's toolbar. It opens a menu
// of the four modes above the composer. A pick applies at once, to every Claude chat, and to a run
// that is going. Shift+Tab in the message box steps through the modes (see Composer).
function ModeControl(): React.JSX.Element | null {
  const { state, setMode } = usePermissionMode()
  const [open, setOpen] = useState(false)
  const id = useId()
  const controlRef = useRef<HTMLButtonElement>(null)
  const menuRef = useRef<HTMLDivElement>(null)

  // Focus moves onto the selected mode when the menu opens.
  useEffect(() => {
    if (!open) return
    menuRef.current?.querySelector<HTMLElement>('.mode-control__row[aria-pressed="true"]')?.focus()
  }, [open])

  // A click anywhere outside closes it. Focus stays where the click put it.
  useEffect(() => {
    if (!open) return
    function onPointerDown(event: MouseEvent): void {
      const target = event.target as Node
      if (menuRef.current?.contains(target) || controlRef.current?.contains(target)) return
      setOpen(false)
    }
    document.addEventListener('mousedown', onPointerDown)
    return () => document.removeEventListener('mousedown', onPointerDown)
  }, [open])

  if (state === null) return null
  const info = MODE_INFO[state.mode]

  function close(): void {
    setOpen(false)
    controlRef.current?.focus()
  }

  function pick(mode: PermissionModeId): void {
    setMode(mode)
    close()
  }

  function handleKeyDown(event: KeyboardEvent<HTMLDivElement>): void {
    if (event.key === 'Escape') {
      event.preventDefault()
      event.stopPropagation()
      close()
      return
    }
    if (event.key !== 'ArrowUp' && event.key !== 'ArrowDown') return
    const rows = [...(menuRef.current?.querySelectorAll<HTMLElement>('.mode-control__row') ?? [])]
    const index = rows.indexOf(event.target as HTMLElement)
    if (index < 0) return
    event.preventDefault()
    const step = event.key === 'ArrowUp' ? -1 : 1
    rows[(index + step + rows.length) % rows.length].focus()
  }

  return (
    <>
      <button
        ref={controlRef}
        type="button"
        className={`mode-control${open ? ' mode-control--open' : ''}`}
        data-mode={state.mode}
        aria-expanded={open}
        aria-haspopup="dialog"
        aria-controls={open ? id : undefined}
        aria-label={`Permission mode: ${info.name}`}
        title={`${info.name}. Shift+Tab in the message box switches modes.`}
        onClick={() => (open ? close() : setOpen(true))}
        onKeyDown={(event) => {
          if (open && event.key === 'Escape') {
            event.preventDefault()
            close()
          }
        }}
      >
        <span className="mode-control__square" aria-hidden="true" />
        <span className="mode-control__label">{info.label}</span>
        {/* The menu opens upward, so the caret points up while it is closed. */}
        <span className="mode-control__caret" aria-hidden="true">
          {open ? 'v' : '^'}
        </span>
      </button>

      {open && (
        <div
          ref={menuRef}
          id={id}
          role="dialog"
          aria-label="Permission mode"
          className="mode-control__menu"
          onKeyDown={handleKeyDown}
        >
          <div className="mode-control__head">
            <h2 className="mode-control__title">MODE</h2>
            <span className="mode-control__keys" aria-hidden="true">
              ⇧TAB TO SWITCH
            </span>
          </div>
          <div className="mode-control__rows" role="group" aria-label="Modes">
            {PERMISSION_MODES.map((mode) => (
              <button
                key={mode}
                type="button"
                data-mode={mode}
                aria-pressed={mode === state.mode}
                className={`mode-control__row${mode === state.mode ? ' mode-control__row--selected' : ''}`}
                onClick={() => pick(mode)}
              >
                <span className="mode-control__square" aria-hidden="true" />
                <span className="mode-control__row-text">
                  <span className="mode-control__row-name">{MODE_INFO[mode].name}</span>
                  <span className="mode-control__row-description">
                    {MODE_INFO[mode].description}
                  </span>
                </span>
              </button>
            ))}
          </div>
          <p className="mode-control__note">
            For every Claude chat, from the next tool call. Agents you call follow it.
          </p>
        </div>
      )}
    </>
  )
}

export default ModeControl
