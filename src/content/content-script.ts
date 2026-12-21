import { insertPrompt, watchForSend, pageKind } from './claude-adapter'
import { initUsageWidget, refreshWidget, siteUsage } from './usage-widget'
import type { GetUsageRequest, InsertPromptRequest, PromptSentMessage } from '../shared/messages'
import { installContentQaCapture, qaContentDefect } from './qa-report'

import { contentSiteForHost as siteForHost } from './site-inputs'

// Off unless built with AIRE_USAGE=1 (vite.config.ts). When off, the usage
// code is left out of the bundle, so no site's usage is ever read. Checked
// here rather than through src/shared/usage-sharing.ts: see qa-report.ts
// for why this script shares no runtime module with the side panel.
const USAGE_ENABLED = typeof __AIRE_USAGE__ !== 'undefined' && __AIRE_USAGE__ === true
const STALE_USAGE_MS = 60 * 60 * 1000

// The side panel adds this script to an already-open chat tab when it
// can't reach one (src/shared/chat-tab.ts). If a live copy is already
// running in this tab, don't set up a second one -- two copies would type
// every prompt twice. A copy left over from before the extension was
// reloaded is dead (its chrome.runtime is gone), so it doesn't count.
const marker = window as unknown as { __aireContentAlive?: () => boolean }
const liveCopyRunning = (() => {
  try {
    return marker.__aireContentAlive?.() === true
  } catch {
    return false
  }
})()

if (!liveCopyRunning) {
  marker.__aireContentAlive = () => {
    try {
      return Boolean(chrome.runtime?.id)
    } catch {
      return false
    }
  }
  start()
}

function start(): void {
  // Tester build: record this script's own errors (never the site's own).
  installContentQaCapture()

  console.debug('[Claude Tools] content script loaded')

  const site = siteForHost(location.hostname)
  if (USAGE_ENABLED) startUsage(site?.id ?? 'claude')

  chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
    if (!message || (message as InsertPromptRequest).type !== 'INSERT_PROMPT') return undefined
    const { prompt, runToken } = message as InsertPromptRequest
    insertPrompt(prompt)
      .then((response) => {
        sendResponse(response)
        // The extension's most likely break: a site changing its chat box.
        if (!response.ok) {
          qaContentDefect(`insert_${response.error}`, response.message, {
            site: site?.id ?? 'unknown',
            page: pageKind(),
            editables: document.querySelectorAll('[contenteditable="true"], textarea').length,
          })
        }
        if (USAGE_ENABLED) void refreshWidget()
        if (response.ok && runToken) {
          watchForSend(() => {
            const sent: PromptSentMessage = { type: 'PROMPT_SENT', runToken }
            chrome.runtime.sendMessage(sent).catch(() => {
              /* sidebar closed -- nothing to report to */
            })
          })
        }
      })
      .catch((error) => {
        console.error('[Claude Tools] unexpected error during insertPrompt', error)
        sendResponse({
          ok: false,
          error: 'insert_failed',
          message: 'Something went wrong inserting the prompt. Please try again.',
        })
      })
    return true
  })
}

/** The usage box (Claude, ChatGPT and Gemini; Copilot shows no usage), and
 * answering the side panel when it asks for the numbers. */
function startUsage(siteId: string): void {
  initUsageWidget().catch((error) => {
    console.debug('[Claude Tools] usage box could not start', error)
  })

  chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
    if (!message || (message as GetUsageRequest).type !== 'GET_USAGE') return undefined
    const usage = siteUsage()
    if (!usage) {
      sendResponse({ ok: false })
      return undefined
    }
    usage
      .fetch()
      .then((result) => {
        // Kept numbers (Gemini) older than an hour aren't sent to the
        // organisation: the server stamps reports "updated now", so old
        // numbers would look current to admins.
        const stale = result.ok && result.savedAt !== undefined && Date.now() - result.savedAt > STALE_USAGE_MS
        sendResponse(result.ok && !stale ? { ok: true, usage: result.usage, site: siteId } : { ok: false })
      })
      .catch((error) => {
        console.error('[Claude Tools] unexpected error during fetchUsage', error)
        sendResponse({ ok: false })
      })
    return true
  })
}
