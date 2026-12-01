import type { BrowserContext, Page } from '@playwright/test'
import { test, expect, EXTENSION_ID } from './fixtures'
import { mockClerkAndBackend, MOCK_ROOM_CODE, type AttendeeBody, type OrgScenario } from './mock-backend'

// Training rooms, both sides, against the stand-in server in
// mock-backend.ts. Each test plays the other side by changing what the
// server returns; the panel picks that up on its next 5-second check.

const SIDEPANEL = `chrome-extension://${EXTENSION_ID}/src/sidepanel/index.html`
const LIVE = { timeout: 12_000 }

function attendeeRoom(prompts: AttendeeBody['prompts'] = []): AttendeeBody {
  return {
    room: { code: MOCK_ROOM_CODE, name: 'Claude 101', live: true, expiresAt: new Date(Date.now() + 864e5).toISOString() },
    you: { id: 'm1', name: '' },
    prompts,
  }
}

function roomPrompt(id: string, name: string, used = false): AttendeeBody['prompts'][number] {
  return { id, name, promptText: `${name} text`, type: 'prompt', sentAt: new Date().toISOString(), used }
}

async function openPanel(context: BrowserContext, scenario: OrgScenario): Promise<Page> {
  const page = await context.newPage()
  page.on('dialog', (dialog) => void dialog.accept())
  await mockClerkAndBackend(page, scenario)
  await page.goto(SIDEPANEL)
  await page.waitForSelector('.wordmark')
  return page
}

async function join(page: Page, code = MOCK_ROOM_CODE, name = 'Sam'): Promise<void> {
  await page.getByRole('button', { name: 'Join room' }).click()
  await page.getByRole('textbox', { name: 'Room code' }).fill(code)
  await page.getByRole('textbox', { name: 'Your name' }).fill(name)
  await page.getByRole('button', { name: 'Join room' }).click()
}

async function joinAndWait(page: Page): Promise<void> {
  await join(page)
  await expect(page.locator('.room-section')).toBeVisible()
}

test('an attendee joins with a code and a name; prompts the trainer sends appear live, above their own', async ({
  context,
}) => {
  const scenario: OrgScenario = { email: 'x@aire.test', orgSession: { state: 'none' }, rooms: { attendee: attendeeRoom() } }
  const page = await openPanel(context, scenario)
  await join(page, ' aire 7k2qx ')
  await expect(page.locator('.room-section')).toBeVisible()

  const section = page.locator('.room-section')
  await expect(section.getByRole('heading', { name: 'Claude 101' })).toBeVisible()
  await expect(section).toContainText("You're in as Sam")
  // The room sits above the person's own prompts.
  expect(await page.evaluate(() => {
    const room = document.querySelector('.room-section')!
    const own = document.querySelector('.folder')!
    return Boolean(room.compareDocumentPosition(own) & Node.DOCUMENT_POSITION_FOLLOWING)
  })).toBe(true)
  // Only the code and the name were sent: nothing else about the person.
  expect(scenario.rooms?.posts?.[0]).toEqual({ action: 'join', code: 'aire 7k2qx', name: 'Sam' })

  // The trainer sends a prompt.
  scenario.rooms!.attendee!.prompts.push(roomPrompt('rp1', 'Draft an email'))
  await expect(section.getByRole('button', { name: 'Run Draft an email (new)' })).toBeVisible(LIVE)
  await expect(section.locator('.room-new-badge')).toHaveText('New')
  await expect(page.locator('#live-status')).toHaveText('Your trainer sent a prompt: Draft an email.')

  // Closing and reopening the panel keeps the room.
  await page.reload()
  await expect(page.locator('.room-section').getByRole('button', { name: /Run Draft an email/ })).toBeVisible()
})

test('a wrong code says so and keeps what was typed', async ({ context }) => {
  const scenario: OrgScenario = { email: 'x@aire.test', orgSession: { state: 'none' }, rooms: { attendee: attendeeRoom() } }
  const page = await openPanel(context, scenario)
  await join(page, 'AIRE-ZZZZZ', 'Priya')
  await expect(page.getByRole('alert')).toHaveText('No open room has that code. Check it and try again.')
  await expect(page.getByRole('textbox', { name: 'Room code' })).toHaveValue('AIRE-ZZZZZ')
  await expect(page.getByRole('textbox', { name: 'Your name' })).toHaveValue('Priya')
})

test('signed-in people join the same way, with their name filled in from their account', async ({ context }) => {
  const scenario: OrgScenario = {
    email: 'jamie.o-neill@acme.test',
    orgSession: { state: 'none' },
    rooms: { attendee: attendeeRoom() },
  }
  const page = await openPanel(context, scenario)
  await page.getByRole('button', { name: 'Settings' }).click()
  await page.getByRole('button', { name: 'Sign in' }).click()
  await page.getByRole('button', { name: 'Back to prompts' }).click()
  await page.getByRole('button', { name: 'Join room' }).click()
  await expect(page.getByRole('textbox', { name: 'Your name' })).toHaveValue('Jamie O Neill')
  await page.getByRole('textbox', { name: 'Room code' }).fill(MOCK_ROOM_CODE)
  await page.getByRole('button', { name: 'Join room' }).click()
  await expect(page.locator('.room-section')).toBeVisible()
  expect(JSON.stringify(scenario.rooms?.posts)).not.toContain('acme.test')
})

test('when the trainer ends the room, attendees can still keep its prompts', async ({ context }) => {
  const scenario: OrgScenario = {
    email: 'x@aire.test',
    orgSession: { state: 'none' },
    rooms: { attendee: attendeeRoom([roomPrompt('rp1', 'Plan a meeting', true), roomPrompt('rp2', 'Write a summary', true)]) },
  }
  const page = await openPanel(context, scenario)
  await joinAndWait(page)
  scenario.rooms!.attendee!.room.live = false
  await expect(page.locator('.room-section')).toContainText('Your trainer has ended this room', LIVE)
  await expect(page.locator('#live-status')).toHaveText('Your trainer has ended the training room.')

  await page.getByRole('button', { name: 'Keep these 2 prompts in a tab of your own' }).click()
  await expect(page.getByRole('tab', { name: /Claude 101/ })).toHaveAttribute('aria-selected', 'true')
  await expect(page.locator('.button-row-name')).toHaveText(['Plan a meeting', 'Write a summary'])
})

test('an attendee the trainer removes leaves the room on their next check', async ({ context }) => {
  const scenario: OrgScenario = { email: 'x@aire.test', orgSession: { state: 'none' }, rooms: { attendee: attendeeRoom() } }
  const page = await openPanel(context, scenario)
  await joinAndWait(page)
  scenario.rooms!.attendee = undefined
  await expect(page.locator('.room-section')).toHaveCount(0, LIVE)
  await expect(page.locator('#live-status')).toHaveText('You are no longer in the training room.')
  await expect(page.getByRole('button', { name: 'Join room' })).toBeVisible()
})

test('running a room prompt with no chat site open says what to do', async ({ context }) => {
  const scenario: OrgScenario = {
    email: 'x@aire.test',
    orgSession: { state: 'none' },
    rooms: { attendee: attendeeRoom([roomPrompt('rp1', 'Draft an email')]) },
  }
  const page = await openPanel(context, scenario)
  await joinAndWait(page)
  await page.getByRole('button', { name: /Run Draft an email/ }).click()
  await expect(page.locator('.room-section')).toContainText('Open Claude, ChatGPT, Copilot or Gemini to use this prompt.')
})

test('the trainer sees people join live, picks a library prompt to send, and can remove people and prompts', async ({
  context,
}) => {
  const scenario: OrgScenario = { email: 'trainer@aire.test', orgSession: { state: 'none' } }
  const page = await openPanel(context, scenario)
  await page.getByRole('button', { name: 'Settings' }).click()
  await page.getByRole('button', { name: 'Sign in' }).click()
  await page.getByRole('button', { name: 'Start a training room' }).click()
  await page.getByRole('textbox', { name: 'Room name' }).fill('Acme onboarding')
  await page.getByRole('button', { name: 'Start room' }).click()
  await expect(page.getByText('No one has joined yet.')).toBeVisible()
  await expect(page.locator('#live-status')).toHaveText('Your room is open. Its code is AIRE-7K2QX.')

  // People join: the trainer's screen updates on its own.
  scenario.rooms!.hosted!.members.push(
    { id: 'm1', name: 'Sam', joinedAt: new Date().toISOString(), present: true },
    { id: 'm2', name: 'Priya', joinedAt: new Date().toISOString(), present: false },
  )
  await expect(page.getByText('2 people joined · 1 here now')).toBeVisible(LIVE)
  await expect(page.getByRole('listitem').filter({ hasText: 'Sam' })).toContainText('Here')

  // Start from a library prompt: it fills the form, which can be edited.
  await page.getByRole('button', { name: 'Start from' }).click()
  await page.getByRole('option', { name: /Rewrite in plain English/ }).click()
  await expect(page.getByRole('textbox', { name: 'Name' })).toHaveValue('Rewrite in plain English')
  await expect(page.getByRole('textbox', { name: 'Prompt text' })).not.toHaveValue('')
  await page.getByRole('button', { name: 'Send to room' }).click()
  const sent = page.getByRole('listitem').filter({ hasText: 'Rewrite in plain English' })
  await expect(sent).toContainText('Used by 0 of 2')
  // The form is empty again for the next prompt.
  await expect(page.getByRole('textbox', { name: 'Name' })).toHaveValue('')

  await page.getByRole('button', { name: 'Remove Priya from the room' }).click()
  await expect(page.getByText('1 person joined')).toBeVisible()
  await page.getByRole('button', { name: 'Remove Rewrite in plain English from the room' }).click()
  await expect(page.getByText('Nothing sent yet.')).toBeVisible()

  // Back on the main list, the header leads back to the live room.
  await page.getByRole('button', { name: 'Back to prompts' }).click()
  await page.getByRole('button', { name: 'Your room' }).click()
  await expect(page.getByRole('heading', { name: 'Your training room' })).toBeVisible()
})

test('the trainer screen waits while a prompt is being typed, then catches up', async ({ context }) => {
  const scenario: OrgScenario = { email: 'trainer@aire.test', orgSession: { state: 'none' } }
  const page = await openPanel(context, scenario)
  await page.getByRole('button', { name: 'Settings' }).click()
  await page.getByRole('button', { name: 'Sign in' }).click()
  await page.getByRole('button', { name: 'Start a training room' }).click()
  await page.getByRole('textbox', { name: 'Room name' }).fill('Acme onboarding')
  await page.getByRole('button', { name: 'Start room' }).click()

  const text = page.getByRole('textbox', { name: 'Prompt text' })
  await text.click()
  await text.pressSequentially('Half typed')
  scenario.rooms!.hosted!.members.push({ id: 'm1', name: 'Sam', joinedAt: new Date().toISOString(), present: true })
  // Two checks pass while typing: nothing moves under the trainer.
  await page.waitForTimeout(11_000)
  await expect(page.getByText('0 people joined')).toBeVisible()
  await expect(text).toHaveValue('Half typed')
  await expect(text).toBeFocused()
  // Done typing: the screen catches up, and the draft is still there.
  await page.getByRole('heading', { name: 'Your training room' }).click()
  await expect(page.getByText('1 person joined · 1 here now')).toBeVisible(LIVE)
  await expect(text).toHaveValue('Half typed')
})

test('leaving only clears the room once the server has removed the attendee', async ({ context }) => {
  const scenario: OrgScenario = { email: 'x@aire.test', orgSession: { state: 'none' }, rooms: { attendee: attendeeRoom() } }
  const page = await openPanel(context, scenario)
  await joinAndWait(page)
  await page.route('**/api/room', (route) =>
    route.request().method() === 'POST' ? route.fulfill({ status: 503, json: { error: 'down' } }) : route.fallback(),
  )
  await page.getByRole('button', { name: 'Leave room' }).click()
  await expect(page.locator('#live-status')).toHaveText('Could not leave the room. Check your connection and try again.')
  await expect(page.locator('.room-section')).toBeVisible()

  await page.unroute('**/api/room')
  await page.getByRole('button', { name: 'Leave room' }).click()
  await expect(page.locator('.room-section')).toHaveCount(0)
  await expect(page.locator('#live-status')).toHaveText('You left Claude 101.')
})
