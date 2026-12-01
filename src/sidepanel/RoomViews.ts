import type { HostedRoom, JoinedRoom } from '../shared/rooms'
import { joinLink } from '../shared/rooms'
import { badgeFor } from '../shared/badge'
import { createDropdown } from './Dropdown'

// Training room screens: the attendee's room section (above their own
// prompts), the join form, the trainer's room, and the projector window.

function el<K extends keyof HTMLElementTagNameMap>(tag: K, className: string, text?: string): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag)
  node.className = className
  if (text !== undefined) node.textContent = text
  return node
}

function button(label: string, className: string, onClick: () => void): HTMLButtonElement {
  const b = el('button', className, label)
  b.type = 'button'
  b.addEventListener('click', onClick)
  return b
}

function backButton(label: string, onClick: () => void): HTMLButtonElement {
  const b = el('button', 'settings-back-button')
  b.type = 'button'
  b.innerHTML = '<span class="gi" aria-hidden="true">←</span> '
  b.append(label)
  b.addEventListener('click', onClick)
  return b
}

function errorLine(text: string | null): HTMLElement | null {
  if (!text) return null
  const p = el('p', 'settings-error', text)
  p.setAttribute('role', 'alert')
  return p
}

function plural(n: number, one: string, many = `${one}s`): string {
  return `${n} ${n === 1 ? one : many}`
}

// --- Attendee: the room in the sidebar -------------------------------------

export interface RoomSectionContext {
  onRun: (prompt: JoinedRoom['prompts'][number]) => void
  onKeep: () => void
  onLeave: () => void
  runError: string | null
  /** Prompts that arrived while the panel was open: briefly highlighted. */
  justArrived: ReadonlySet<string>
}

export function renderRoomSection(joined: JoinedRoom, context: RoomSectionContext): HTMLElement {
  const section = el('section', 'room-section')
  section.setAttribute('aria-labelledby', 'room-section-title')

  const head = el('div', 'room-section-head')
  const titles = el('div', 'room-section-titles')
  titles.appendChild(el('span', 'eyebrow room-eyebrow', joined.room.live ? 'Training room' : 'Training room · ended'))
  const title = el('h2', 'room-section-title', joined.room.name)
  title.id = 'room-section-title'
  titles.appendChild(title)
  head.appendChild(titles)
  head.appendChild(el('span', 'room-code-chip', joined.room.code))
  section.appendChild(head)

  if (!joined.room.live) {
    section.appendChild(
      el('p', 'room-note', 'Your trainer has ended this room. Keep its prompts to use them later, then leave.'),
    )
  } else if (joined.prompts.length === 0) {
    section.appendChild(el('p', 'room-note', `You're in as ${joined.you.name}. Prompts your trainer sends will appear here.`))
  }

  if (joined.prompts.length > 0) {
    const list = el('ul', 'team-list room-list')
    for (const prompt of joined.prompts) {
      const item = el('li', 'team-row room-row')
      if (context.justArrived.has(prompt.id)) item.classList.add('room-row-arrived')
      const badgeChar = badgeFor(prompt.type, prompt.promptText)
      if (badgeChar) {
        const badge = el('span', 'skill-badge', badgeChar)
        badge.setAttribute('aria-hidden', 'true')
        item.appendChild(badge)
      }
      const name = button(prompt.name, 'team-row-name', () => context.onRun(prompt))
      name.setAttribute('aria-label', `Run ${prompt.name}${prompt.used ? '' : ' (new)'}`)
      item.appendChild(name)
      if (!prompt.used) item.appendChild(el('span', 'room-new-badge', 'New'))
      list.appendChild(item)
    }
    section.appendChild(list)
  }

  const runError = errorLine(context.runError)
  if (runError) {
    runError.className = 'button-row-status button-row-status-error'
    section.appendChild(runError)
  }

  const actions = el('div', 'room-section-actions')
  if (joined.prompts.length > 0) {
    const keep = button('Keep these prompts', 'folder-link', context.onKeep)
    keep.setAttribute('aria-label', `Keep these ${plural(joined.prompts.length, 'prompt')} in a tab of your own`)
    actions.appendChild(keep)
  }
  actions.appendChild(button('Leave room', 'folder-link room-leave', context.onLeave))
  section.appendChild(actions)
  return section
}

// --- Attendee: join form -----------------------------------------------------

export interface JoinRoomContext {
  code: string
  name: string
  busy: boolean
  error: string | null
  signedIn: boolean
  onJoin: (code: string, name: string) => void
  onStartRoom: () => void
  onBack: () => void
}

export function renderJoinRoom(context: JoinRoomContext): HTMLElement {
  const container = el('div', 'settings-panel room-panel')
  container.appendChild(backButton('Back to prompts', context.onBack))
  container.appendChild(el('h2', 'settings-heading', 'Join a training room'))
  container.appendChild(
    el('p', 'settings-hint', 'Enter the code your trainer shows. Prompts they send will appear at the top of your sidebar.'),
  )

  const form = el('form', 'edit-form room-join-form')
  const codeLabel = el('label', '', 'Room code')
  const codeInput = el('input', 'room-code-input')
  codeInput.type = 'text'
  codeInput.name = 'room-code'
  codeInput.required = true
  codeInput.autocomplete = 'off'
  codeInput.spellcheck = false
  codeInput.placeholder = 'AIRE-XXXXX'
  codeInput.value = context.code
  codeInput.setAttribute('autocapitalize', 'characters')
  codeLabel.appendChild(codeInput)

  const nameLabel = el('label', '', 'Your name')
  const nameInput = el('input', '')
  nameInput.type = 'text'
  nameInput.name = 'room-name'
  nameInput.required = true
  nameInput.maxLength = 40
  nameInput.autocomplete = 'name'
  nameInput.value = context.name
  nameLabel.appendChild(nameInput)

  const privacy = el('p', 'settings-hint', 'Your trainer sees the name you enter and which prompts you use. Nothing else about you is shared.')

  const actions = el('div', 'edit-form-actions')
  const submit = el('button', '', context.busy ? 'Joining...' : 'Join room')
  submit.type = 'submit'
  submit.disabled = context.busy
  actions.appendChild(submit)

  form.append(codeLabel, nameLabel, privacy, actions)
  form.addEventListener('submit', (event) => {
    event.preventDefault()
    const code = codeInput.value.trim()
    const name = nameInput.value.trim()
    if (code && name) context.onJoin(code, name)
  })
  container.appendChild(form)
  const error = errorLine(context.error)
  if (error) container.appendChild(error)

  if (context.signedIn) {
    const host = el('p', 'settings-hint room-host-link')
    host.append('Running a session? ')
    host.appendChild(button('Start a training room', 'folder-link', context.onStartRoom))
    container.appendChild(host)
  }
  return container
}

// --- Trainer -----------------------------------------------------------------

export interface HostRoomContext {
  signedIn: boolean
  hosted: HostedRoom | null
  loading: boolean
  busy: boolean
  error: string | null
  /** Prompts the trainer can start from: their own, then the AIRE library. */
  picks: { group: string; name: string; promptText: string; type: 'prompt' | 'skill' }[]
  copied: boolean
  onSignIn: () => void
  onCreate: (name: string) => void
  onSend: (data: { name: string; promptText: string; type: 'prompt' | 'skill' }) => void
  onUnsend: (promptId: string) => void
  onRemoveMember: (memberId: string, name: string) => void
  onProjector: () => void
  onCopyLink: () => void
  onEnd: () => void
  onBack: () => void
}

/** The send form's unsent text survives the screen refreshing. */
let sendDraft = { pick: '', name: '', text: '', type: 'prompt' as 'prompt' | 'skill' }

export function clearSendDraft(): void {
  sendDraft = { pick: '', name: '', text: '', type: 'prompt' }
}

function renderStartForm(context: HostRoomContext): HTMLElement {
  const frag = el('div', 'room-start')
  frag.appendChild(
    el(
      'p',
      'settings-hint',
      'Start a room for a class. Attendees join with a code and their name, and every prompt you send appears in their sidebar, ready to use on Claude, ChatGPT, Copilot or Gemini. Rooms close after 24 hours.',
    ),
  )
  if (!context.signedIn) {
    const actions = el('div', 'settings-actions')
    actions.appendChild(button('Sign in to start a room', 'settings-action-button settings-action-primary', context.onSignIn))
    frag.appendChild(actions)
    return frag
  }
  const form = el('form', 'edit-form')
  const label = el('label', '', 'Room name')
  const input = el('input', '')
  input.type = 'text'
  input.name = 'new-room-name'
  input.required = true
  input.maxLength = 60
  input.placeholder = 'e.g. Claude 101, Acme Ltd'
  label.appendChild(input)
  const actions = el('div', 'edit-form-actions')
  const submit = el('button', '', context.busy ? 'Starting...' : 'Start room')
  submit.type = 'submit'
  submit.disabled = context.busy
  actions.appendChild(submit)
  form.append(label, actions)
  form.addEventListener('submit', (event) => {
    event.preventDefault()
    const name = input.value.trim()
    if (name) context.onCreate(name)
  })
  frag.appendChild(form)
  return frag
}

function renderSendForm(context: HostRoomContext): HTMLElement {
  const wrap = el('div', 'room-send')
  wrap.appendChild(el('h3', 'team-section-heading', 'Send a prompt'))

  const form = el('form', 'edit-form')
  const nameInput = el('input', '')
  const textInput = el('textarea', '')

  if (context.picks.length > 0) {
    const pickLabel = el('label', '', 'Start from')
    pickLabel.appendChild(
      createDropdown({
        ariaLabel: 'Start from',
        value: sendDraft.pick,
        options: [
          { value: '', label: 'Write a new prompt' },
          ...context.picks.map((p, i) => ({ value: String(i), label: `${p.group}: ${p.name}` })),
        ],
        onChange: (value) => {
          sendDraft.pick = value
          const pick = context.picks[Number(value)]
          if (value !== '' && pick) {
            sendDraft.name = nameInput.value = pick.name
            sendDraft.text = textInput.value = pick.promptText
            sendDraft.type = pick.type
          }
        },
      }),
    )
    form.appendChild(pickLabel)
  }

  const nameLabel = el('label', '', 'Name')
  nameInput.type = 'text'
  nameInput.name = 'room-prompt-name'
  nameInput.required = true
  nameInput.maxLength = 80
  nameInput.value = sendDraft.name
  nameInput.addEventListener('input', () => (sendDraft.name = nameInput.value))
  nameLabel.appendChild(nameInput)

  const textLabel = el('label', '', 'Prompt text')
  textInput.name = 'room-prompt-text'
  textInput.required = true
  textInput.rows = 5
  textInput.value = sendDraft.text
  textInput.addEventListener('input', () => (sendDraft.text = textInput.value))
  textLabel.appendChild(textInput)

  const actions = el('div', 'edit-form-actions')
  const submit = el('button', '', context.busy ? 'Sending...' : 'Send to room')
  submit.type = 'submit'
  submit.disabled = context.busy
  actions.appendChild(submit)
  form.append(nameLabel, textLabel, actions)
  form.addEventListener('submit', (event) => {
    event.preventDefault()
    const name = nameInput.value.trim()
    const promptText = textInput.value.trim()
    if (name && promptText) context.onSend({ name, promptText, type: sendDraft.type })
  })
  wrap.appendChild(form)
  return wrap
}

function renderLiveRoom(hosted: HostedRoom, context: HostRoomContext): HTMLElement {
  const frag = el('div', 'room-live')
  const here = hosted.members.filter((m) => m.present).length

  const card = el('section', 'room-host-card')
  card.setAttribute('aria-label', 'Room code')
  card.appendChild(el('span', 'eyebrow room-eyebrow', 'Live training room'))
  card.appendChild(el('h3', 'room-host-name', hosted.room.name))
  const code = el('p', 'room-code', hosted.room.code)
  code.setAttribute('aria-label', `Room code ${hosted.room.code.split('').join(' ')}`)
  card.appendChild(code)
  card.appendChild(
    el(
      'p',
      'settings-hint',
      `${plural(hosted.members.length, 'person', 'people')} joined · ${here} here now`,
    ),
  )
  const actions = el('div', 'settings-actions')
  actions.appendChild(button('Show code on projector', 'settings-action-button settings-action-primary', context.onProjector))
  actions.appendChild(button(context.copied ? 'Link copied' : 'Copy join link', 'settings-action-button', context.onCopyLink))
  card.appendChild(actions)
  frag.appendChild(card)

  frag.appendChild(renderSendForm(context))
  const error = errorLine(context.error)
  if (error) frag.appendChild(error)

  frag.appendChild(el('h3', 'team-section-heading', `Sent prompts (${hosted.prompts.length})`))
  if (hosted.prompts.length === 0) {
    frag.appendChild(el('p', 'settings-hint', 'Nothing sent yet.'))
  } else {
    const list = el('ul', 'roster-list')
    for (const prompt of [...hosted.prompts].reverse()) {
      const row = el('li', 'roster-row')
      row.appendChild(el('span', 'roster-row-email', prompt.name))
      row.appendChild(el('span', 'roster-row-status', `Used by ${prompt.usedBy} of ${hosted.members.length}`))
      const actions = el('div', 'roster-row-actions')
      const remove = button('×', 'icon-button icon-button-danger', () => context.onUnsend(prompt.id))
      remove.setAttribute('aria-label', `Remove ${prompt.name} from the room`)
      actions.appendChild(remove)
      row.appendChild(actions)
      list.appendChild(row)
    }
    frag.appendChild(list)
  }

  frag.appendChild(el('h3', 'team-section-heading', `People (${hosted.members.length})`))
  if (hosted.members.length === 0) {
    frag.appendChild(el('p', 'settings-hint', 'No one has joined yet. Show the code on the projector to get started.'))
  } else {
    const list = el('ul', 'roster-list')
    for (const member of hosted.members) {
      const row = el('li', 'roster-row')
      row.appendChild(el('span', 'roster-row-email', member.name))
      const status = el('span', `roster-row-status room-presence${member.present ? ' is-present' : ''}`, member.present ? 'Here' : 'Away')
      row.appendChild(status)
      const actions = el('div', 'roster-row-actions')
      const remove = button('×', 'icon-button icon-button-danger', () => context.onRemoveMember(member.id, member.name))
      remove.setAttribute('aria-label', `Remove ${member.name} from the room`)
      actions.appendChild(remove)
      row.appendChild(actions)
      list.appendChild(row)
    }
    frag.appendChild(list)
  }

  const end = el('div', 'settings-actions room-end')
  end.appendChild(button('End room', 'settings-action-button settings-action-danger', context.onEnd))
  frag.appendChild(end)
  return frag
}

export function renderHostRoom(context: HostRoomContext): HTMLElement {
  const container = el('div', 'settings-panel room-panel')
  container.appendChild(backButton('Back to prompts', context.onBack))
  container.appendChild(el('h2', 'settings-heading', context.hosted ? 'Your training room' : 'Start a training room'))
  if (context.loading && !context.hosted) {
    container.appendChild(el('p', 'loading-line', 'Checking for your room...'))
  } else if (context.hosted) {
    container.appendChild(renderLiveRoom(context.hosted, context))
  } else {
    container.appendChild(renderStartForm(context))
    const error = errorLine(context.error)
    if (error) container.appendChild(error)
  }
  return container
}

// --- Projector window --------------------------------------------------------

export function renderProjector(hosted: HostedRoom | null, state: 'loading' | 'ready' | 'ended' | 'error'): HTMLElement {
  const page = el('main', 'projector')
  if (state === 'loading') {
    page.appendChild(el('p', 'projector-status', 'Loading your room...'))
    return page
  }
  if (!hosted || state === 'ended') {
    page.appendChild(el('h1', 'projector-title', 'This training room has ended'))
    page.appendChild(el('p', 'projector-status', 'You can close this window.'))
    return page
  }
  page.appendChild(el('p', 'projector-eyebrow', hosted.room.name))
  page.appendChild(el('h1', 'projector-title', 'Join the training room'))
  const steps = el('ol', 'projector-steps')
  for (const step of [
    'Open the AI Ready Tools extension',
    'Click Join room',
    'Enter this code and your name',
  ]) {
    steps.appendChild(el('li', '', step))
  }
  page.appendChild(steps)
  const code = el('p', 'projector-code', hosted.room.code)
  code.setAttribute('aria-label', `Room code ${hosted.room.code.split('').join(' ')}`)
  page.appendChild(code)
  page.appendChild(el('p', 'projector-link', joinLink(hosted.room.code).replace(/^https:\/\//, '')))
  const count = el('p', 'projector-count', `${plural(hosted.members.length, 'person', 'people')} joined`)
  count.setAttribute('role', 'status')
  page.appendChild(count)
  if (state === 'error') page.appendChild(el('p', 'projector-status', 'Reconnecting...'))
  return page
}
