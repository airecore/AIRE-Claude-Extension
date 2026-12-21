import { test, expect } from './fixtures'

// Covers docs/qa-checklist.md sections 1-2 (lifecycle, personal buttons) --
// the parts that need no sign-in, no backend, and no claude.ai tab.

test('starts empty with the add button visible', async ({ sidepanel: page }) => {
  await expect(page.getByText(/no prompts in this tab yet/i)).toBeVisible()
  await expect(page.getByRole('button', { name: /add prompt/i })).toBeVisible()
})

test('add, edit, and delete a button', async ({ sidepanel: page }) => {
  await page.getByRole('button', { name: /add prompt/i }).click()
  await page.getByRole('button', { name: /write your own/i }).click()
  await page.getByLabel('Name').fill('My Test Prompt')
  await page.getByRole('textbox', { name: 'Prompt' }).fill('Summarize the above in three bullets.')
  await page.getByRole('button', { name: 'Save' }).click()

  const row = page.getByRole('listitem').filter({ hasText: 'My Test Prompt' })
  await expect(row).toBeVisible()

  // Edit and Delete live in the row's ⋯ menu.
  await row.getByRole('button', { name: 'More actions for My Test Prompt' }).click()
  await row.getByRole('menuitem', { name: 'Edit' }).click()
  await page.getByLabel('Name').fill('My Renamed Prompt')
  await page.getByRole('button', { name: 'Save' }).click()
  await expect(page.getByRole('listitem').filter({ hasText: 'My Renamed Prompt' })).toBeVisible()
  await expect(page.getByRole('listitem').filter({ hasText: 'My Test Prompt' })).toHaveCount(0)

  page.once('dialog', (dialog) => dialog.accept())
  const renamed = page.getByRole('listitem').filter({ hasText: 'My Renamed Prompt' })
  await renamed.getByRole('button', { name: 'More actions for My Renamed Prompt' }).click()
  await renamed.getByRole('menuitem', { name: 'Delete' }).click()
  await expect(page.getByRole('listitem')).toHaveCount(0)
  await expect(page.getByText(/no prompts in this tab yet/i)).toBeVisible()
})

test('a skill button shows the / badge and inserts as typed', async ({ sidepanel: page }) => {
  await page.getByRole('button', { name: /add prompt/i }).click()
  await page.getByRole('button', { name: /write your own/i }).click()
  await page.getByRole('radio', { name: 'Skill' }).check()
  await page.getByLabel('Name').fill('Doc summary')
  await page.getByLabel('Skill invocation').fill('/doc-summary')
  await page.getByRole('button', { name: 'Save' }).click()

  const row = page.getByRole('listitem').filter({ hasText: 'Doc summary' })
  await expect(row).toBeVisible()
  await expect(row.locator('.skill-badge')).toHaveText('/')
})

test('reorders prompts with the keyboard, the ⋯ menu and by dragging', async ({ sidepanel: page }) => {
  for (const name of ['First', 'Second']) {
    await page.getByRole('button', { name: /add prompt/i }).click()
    await page.getByRole('button', { name: /write your own/i }).click()
    await page.getByLabel('Name').fill(name)
    await page.getByRole('textbox', { name: 'Prompt' }).fill('placeholder text')
    await page.getByRole('button', { name: 'Save' }).click()
  }

  const namesInOrder = () => page.locator('.button-row-name').allInnerTexts()
  await expect.poll(namesInOrder).toEqual(['First', 'Second'])

  await page.getByRole('button', { name: 'Run First' }).focus()
  await page.keyboard.press('Alt+ArrowDown')
  await expect.poll(namesInOrder).toEqual(['Second', 'First'])
  // Focus follows the prompt, so it can be moved again straight away.
  await expect(page.getByRole('button', { name: 'Run First' })).toBeFocused()
  await page.keyboard.press('Alt+ArrowUp')
  await expect.poll(namesInOrder).toEqual(['First', 'Second'])

  await page.getByRole('button', { name: 'More actions for First' }).click()
  await expect(page.getByRole('menuitem', { name: 'Move up' })).toBeDisabled()
  await page.getByRole('menuitem', { name: 'Move down' }).click()
  await expect.poll(namesInOrder).toEqual(['Second', 'First'])

  await page.getByRole('button', { name: 'Run First' }).dragTo(page.getByRole('button', { name: 'Run Second' }), {
    targetPosition: { x: 20, y: 2 },
  })
  await expect.poll(namesInOrder).toEqual(['First', 'Second'])
})

test('keyboard: arrows move along the tabs and through a ⋯ menu, keeping focus', async ({ sidepanel: page }) => {
  for (const name of ['Second', 'Third']) {
    await page.getByRole('button', { name: 'Add tab' }).click()
    await expect(page.getByRole('textbox', { name: /tab name/i })).toBeFocused()
    await page.keyboard.type(name)
    await page.keyboard.press('Enter')
    await expect(page.getByRole('tab', { name })).toBeVisible()
  }
  await page.getByRole('tab', { name: 'General' }).click()
  await expect(page.getByRole('tab', { name: 'General' })).toBeFocused()
  for (const name of ['Second', 'Third']) {
    await page.keyboard.press('ArrowRight')
    await expect(page.getByRole('tab', { name })).toBeFocused()
  }

  await page.getByRole('button', { name: 'Tab options for Third' }).click()
  await expect(page.getByRole('menuitemcheckbox', { name: 'Most used first' })).toBeFocused()
  await page.keyboard.press('ArrowDown')
  await expect(page.getByRole('menuitem', { name: 'Rename tab' })).toBeFocused()
  await page.keyboard.press('End')
  await expect(page.getByRole('menuitem', { name: 'Delete tab Third' })).toBeFocused()
  await page.keyboard.press('Escape')
  await expect(page.getByRole('menu')).toHaveCount(0)
})

test('narrow: nothing is cut off at 240px, and Settings opens the slim window', async ({ sidepanel: page, context }) => {
  await page.setViewportSize({ width: 240, height: 640 })
  // The tab row scrolls by design; nothing else may be wider than the page.
  const cutOff = () =>
    page.evaluate(() => {
      const limit = document.documentElement.clientWidth
      return Array.from(document.querySelectorAll<HTMLElement>('#app *'))
        .filter((el) => !el.closest('.folder-tabs-row, .sr-only, [popover]') && el.getBoundingClientRect().right > limit + 0.5)
        .map((el) => `${el.tagName}.${el.className}`)
    })

  await page.getByRole('button', { name: /add prompt/i }).click()
  await expect(page.getByRole('heading', { name: /add prompts to/i })).toBeVisible()
  expect(await cutOff(), 'library').toEqual([])
  await page.getByRole('button', { name: /write your own/i }).click()
  await page.getByLabel('Name').fill('A very long prompt name that would never fit on one line in here')
  await page.getByRole('textbox', { name: 'Prompt' }).fill('text')
  expect(await cutOff(), 'edit form').toEqual([])
  await page.getByRole('button', { name: 'Save' }).click()
  await expect(page.locator('.button-row')).toBeVisible()
  expect(await cutOff(), 'prompt list').toEqual([])
  await page.getByRole('button', { name: 'Join room' }).click()
  await expect(page.getByRole('textbox', { name: 'Room code' })).toBeVisible()
  expect(await cutOff(), 'join room').toEqual([])
  await page.getByRole('button', { name: 'Back to prompts' }).click()
  await page.getByRole('button', { name: 'Settings' }).click()
  await expect(page.getByRole('heading', { name: 'Settings' })).toBeVisible()
  expect(await cutOff(), 'settings').toEqual([])

  // Note the width Chrome gives the window: Playwright resizes every new
  // window to its own viewport a moment later.
  await page.evaluate(() => {
    const create = chrome.windows.create.bind(chrome.windows)
    chrome.windows.create = (async (data: chrome.windows.CreateData) => {
      const created = await create(data)
      document.title = `width ${created?.width}`
      return created
    }) as typeof chrome.windows.create
  })
  const opened = context.waitForEvent('page')
  await page.getByRole('button', { name: 'Open', exact: true }).click()
  const slim = await opened
  await expect(slim.locator('.button-row')).toBeVisible()
  await expect.poll(() => page.title()).toBe('width 240')
})

test('creating a tab and moving a button to it filters the list by tab', async ({ sidepanel: page }) => {
  await page.getByRole('button', { name: /add prompt/i }).click()
  await page.getByRole('button', { name: /write your own/i }).click()
  await page.getByLabel('Name').fill('General item')
  await page.getByRole('textbox', { name: 'Prompt' }).fill('placeholder text')
  await page.getByRole('button', { name: 'Save' }).click()

  // Add tab -> the new tab's name is typed in place on the tab itself,
  // already focused with "New tab" selected.
  await page.getByRole('button', { name: 'Add tab' }).click()
  const nameInput = page.getByRole('textbox', { name: /tab name/i })
  await expect(nameInput).toBeFocused()
  await page.keyboard.type('Research')
  await page.keyboard.press('Enter')

  // Both tabs now show as chips in the main strip; the new one is active
  // (onAddTab switches to it), so the tab we just made should be empty.
  await expect(page.getByRole('tab', { name: 'Research' })).toBeVisible()
  await expect(page.getByText(/no prompts in this tab yet/i)).toBeVisible()

  // Move "General item" into Research via its edit form's tab picker.
  await page.getByRole('tab', { name: 'General' }).click()
  const generalItem = page.getByRole('listitem').filter({ hasText: 'General item' })
  await generalItem.getByRole('button', { name: 'More actions for General item' }).click()
  await generalItem.getByRole('menuitem', { name: 'Edit' }).click()
  // Exact: the list view's "Add tab" button also contains "Tab", and can
  // still be on screen for a moment before the form renders.
  await page.getByRole('button', { name: 'Tab', exact: true }).click() // dropdown trigger
  await page.getByRole('option', { name: 'Research' }).click()
  await page.getByRole('button', { name: 'Save' }).click()

  await expect(page.getByRole('listitem').filter({ hasText: 'General item' })).toHaveCount(0)
  await page.getByRole('tab', { name: 'Research' }).click()
  await expect(page.getByRole('listitem').filter({ hasText: 'General item' })).toBeVisible()
})

test('Escape on a just-made tab removes it; double-click renames a tab in place', async ({ sidepanel: page }) => {
  await page.getByRole('button', { name: 'Add tab' }).click()
  await expect(page.getByRole('textbox', { name: /tab name/i })).toBeFocused()
  await page.keyboard.press('Escape')
  await expect(page.getByRole('tab')).toHaveCount(1)
  await expect(page.getByRole('tab', { name: 'General' })).toHaveAttribute('aria-selected', 'true')

  await page.getByRole('tab', { name: 'General' }).dblclick()
  // Wait for the rename box: typing before it renders loses keystrokes.
  await expect(page.getByRole('textbox', { name: /tab name/i })).toBeFocused()
  await page.keyboard.type('📌 Pinned')
  await page.keyboard.press('Enter')
  await expect(page.getByRole('tab', { name: '📌 Pinned' })).toBeVisible()
})

test('tab menu moves a tab and deletes it', async ({ sidepanel: page }) => {
  await page.getByRole('button', { name: 'Add tab' }).click()
  await expect(page.getByRole('textbox', { name: /tab name/i })).toBeFocused()
  await page.keyboard.type('Second')
  await page.keyboard.press('Enter')

  const tabNames = () => page.getByRole('tab').allInnerTexts()
  await page.getByRole('button', { name: 'Tab options for Second' }).click()
  await page.getByRole('menuitem', { name: 'Move left' }).click()
  await expect.poll(async () => (await tabNames()).map((t) => t.replace(/\d+$/, '').trim())).toEqual([
    'Second',
    'General',
  ])

  page.once('dialog', (dialog) => dialog.accept())
  await page.getByRole('button', { name: 'Tab options for Second' }).click()
  await page.getByRole('menuitem', { name: 'Delete tab Second' }).click()
  await expect(page.getByRole('tab')).toHaveCount(1)
})

test('adds tools from the library into the active tab', async ({ sidepanel: page }) => {
  await page.getByRole('button', { name: /add prompt/i }).click()
  await expect(page.getByRole('heading', { name: /add prompts to general/i })).toBeVisible()

  await page.getByRole('button', { name: 'Add Rewrite in plain English' }).click()
  await expect(page.getByRole('button', { name: 'Rewrite in plain English is added' })).toBeVisible()
  await page.getByRole('button', { name: 'Add Create a Word document' }).click()

  await page.getByRole('button', { name: /back to general/i }).click()
  await expect(page.locator('.button-row-name')).toHaveText(['Rewrite in plain English', 'Create a Word document'])
})

test('many tabs: the tab row scrolls with the mouse wheel and keeps its place', async ({ sidepanel: page }) => {
  await page.setViewportSize({ width: 360, height: 700 })
  for (const name of ['Sales team', 'Customer service', 'Marketing ideas', 'Operations', 'Research notes', 'Weekly reports', 'Onboarding']) {
    await page.getByRole('button', { name: 'Add tab' }).click()
    await expect(page.getByRole('textbox', { name: /tab name/i })).toBeFocused()
    await page.keyboard.type(name)
    await page.keyboard.press('Enter')
    await expect(page.getByRole('tab', { name: new RegExp(name) })).toBeVisible()
  }
  const row = page.locator('.folder-tabs-list')
  await expect.poll(() => row.evaluate((el) => el.scrollWidth > el.clientWidth)).toBe(true)

  // The last-made tab is active and was brought into view; scroll back to the start.
  await row.evaluate((el) => (el.scrollLeft = 0))
  await row.hover()
  await page.mouse.wheel(0, 200)
  await expect.poll(() => row.evaluate((el) => el.scrollLeft)).toBeGreaterThan(0)

  // Clicking a tab redraws the row: it must not jump back to the start.
  const before = await row.evaluate((el) => el.scrollLeft)
  await page.getByRole('tab', { name: /Operations/ }).click()
  await expect(page.getByRole('tab', { name: /Operations/ })).toHaveAttribute('aria-selected', 'true')
  await expect.poll(() => row.evaluate((el) => el.scrollLeft)).toBeGreaterThan(0)
  expect(before).toBeGreaterThan(0)
})
