import type { Button } from '../shared/types'
import { badgeFor } from '../shared/badge'
import { renderPopoverMenu, type PopoverMenuItem } from './PopoverMenu'

export interface ButtonRowContext {
  isRunning: boolean
  runError: string | null
  /** When false, dragging and moving are off (the list is in most-used
   * order, so manual order is meaningless). */
  reorderable?: boolean
  isFirst?: boolean
  isLast?: boolean
  onRun: () => void
  onEdit: () => void
  onDelete: () => void
  onDrop: (draggedId: string, position: 'before' | 'after') => void
  onArrowMove: (direction: 'up' | 'down') => void
}

function dropPosition(event: DragEvent, item: HTMLElement): 'before' | 'after' {
  const rect = item.getBoundingClientRect()
  return event.clientY - rect.top > rect.height / 2 ? 'after' : 'before'
}

/** Everything but running the prompt sits behind ⋯. Move up / Move down are
 * here so reordering never depends on being able to drag. */
function renderRowMenu(button: Button, context: ButtonRowContext, reorderable: boolean): HTMLElement {
  const items: PopoverMenuItem[] = [{ label: 'Edit', ariaLabel: `Edit ${button.name}`, onSelect: context.onEdit }]
  if (reorderable) {
    items.push(
      { label: 'Move up', disabled: context.isFirst, onSelect: () => context.onArrowMove('up') },
      { label: 'Move down', disabled: context.isLast, onSelect: () => context.onArrowMove('down') },
    )
  }
  items.push({ label: 'Delete', ariaLabel: `Delete ${button.name}`, danger: true, onSelect: context.onDelete })
  return renderPopoverMenu(`tool-${button.id}`, `More actions for ${button.name}`, items)
}

/** The start of the prompt, as the hover tooltip. */
function preview(prompt: string): string {
  const text = prompt.trim()
  return text.length > 240 ? `${text.slice(0, 240)}…` : text
}

/**
 * One prompt. The whole row is the button: click it to put the prompt in
 * the chat box, drag it (or press Alt+Up / Alt+Down) to reorder.
 */
export function renderButtonRow(button: Button, context: ButtonRowContext): HTMLElement {
  const reorderable = context.reorderable ?? true

  const item = document.createElement('li')
  item.className = 'button-row-wrapper'

  const row = document.createElement('div')
  row.className = 'button-row'

  const badgeChar = badgeFor(button.type, button.prompt)
  if (badgeChar) {
    const badge = document.createElement('span')
    badge.className = 'skill-badge'
    badge.textContent = badgeChar
    badge.setAttribute('aria-hidden', 'true')
    row.appendChild(badge)
  }

  const name = document.createElement('button')
  name.type = 'button'
  name.className = 'button-row-name'
  name.dataset.buttonId = button.id
  name.title = preview(button.prompt)
  const label = document.createElement('span')
  label.className = 'button-row-label'
  label.textContent = button.name
  name.appendChild(label)
  name.setAttribute('aria-label', `Run ${button.name}`)
  // Not `disabled`: that would drop keyboard focus. main.ts ignores a
  // second click while a prompt is running.
  if (context.isRunning) name.setAttribute('aria-disabled', 'true')
  name.addEventListener('click', context.onRun)
  row.appendChild(name)

  row.appendChild(renderRowMenu(button, context, reorderable))
  item.appendChild(row)

  if (reorderable) {
    name.draggable = true
    name.setAttribute('aria-keyshortcuts', 'Alt+ArrowUp Alt+ArrowDown')
    name.addEventListener('dragstart', (event) => {
      event.dataTransfer?.setData('text/plain', button.id)
      if (event.dataTransfer) {
        event.dataTransfer.effectAllowed = 'move'
        event.dataTransfer.setDragImage(row, 16, 16)
      }
      item.classList.add('dragging')
    })
    name.addEventListener('dragend', () => item.classList.remove('dragging'))
    name.addEventListener('keydown', (event) => {
      if (!event.altKey || (event.key !== 'ArrowUp' && event.key !== 'ArrowDown')) return
      event.preventDefault()
      context.onArrowMove(event.key === 'ArrowUp' ? 'up' : 'down')
    })

    item.addEventListener('dragover', (event) => {
      event.preventDefault()
      const isAfter = dropPosition(event, item) === 'after'
      item.classList.toggle('drag-over-top', !isAfter)
      item.classList.toggle('drag-over-bottom', isAfter)
    })
    item.addEventListener('dragleave', () => {
      item.classList.remove('drag-over-top', 'drag-over-bottom')
    })
    item.addEventListener('drop', (event) => {
      event.preventDefault()
      item.classList.remove('drag-over-top', 'drag-over-bottom')
      const draggedId = event.dataTransfer?.getData('text/plain')
      if (!draggedId || draggedId === button.id) return
      context.onDrop(draggedId, dropPosition(event, item))
    })
  }

  if (context.isRunning || context.runError) {
    const status = document.createElement('p')
    status.className = context.isRunning ? 'button-row-status' : 'button-row-status button-row-status-error'
    status.textContent = context.isRunning ? 'Adding to the chat box...' : context.runError
    item.appendChild(status)
  }

  return item
}
