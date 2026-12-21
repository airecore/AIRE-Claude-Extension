import { defineConfig, type Plugin } from 'vite'
import { crx, type ManifestV3Export } from '@crxjs/vite-plugin'
import { execSync } from 'node:child_process'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import manifest from './manifest.config'

// The Chrome Web Store build (`pnpm run build:store`) leaves tester QA
// logging out entirely; every other build is a tester build.
const STORE_BUILD = process.env.AIRE_STORE_BUILD === '1'

// The usage box, and sharing usage levels with admins, are switched off for
// now. Build with AIRE_USAGE=1 to bring them back.
const USAGE = process.env.AIRE_USAGE === '1'

/**
 * The Alfabet fonts in the repository are a DEMO version that may not be
 * distributed commercially, so the store build drops them and uses the
 * system font. Once the licensed files are in src/sidepanel/fonts/, build
 * with AIRE_LICENSED_FONTS=1 to include them.
 */
function dropDemoFonts(): Plugin {
  return {
    name: 'aire-drop-demo-fonts',
    enforce: 'pre',
    transform(code, id) {
      if (!STORE_BUILD || process.env.AIRE_LICENSED_FONTS === '1') return
      if (!id.split('?')[0].endsWith('/sidepanel/style.css')) return
      // The name goes too, or a PC with Alfabet installed (ours) would still
      // show it, and store screenshots taken there would mislead.
      return { code: code.replace(/@font-face\s*\{[^}]*\}/g, '').replace("'Alfabet', ", ''), map: null }
    },
  }
}

/** Short commit SHA, so a defect report says exactly which build it came
 * from. CI sets GITHUB_SHA; a local build asks git. */
function buildId(): string {
  if (process.env.GITHUB_SHA) return process.env.GITHUB_SHA.slice(0, 7)
  try {
    return execSync('git rev-parse --short=7 HEAD', { stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim()
  } catch {
    return 'local'
  }
}

/**
 * CRXJS lists the content script as a web-accessible resource on every
 * chat site, for the loader it uses when a content script is split into
 * chunks. Ours is one self-contained file and needs no loader, and the
 * entry would let those websites detect that the extension is installed.
 * So it is removed from the built manifest. (e2e tests check the content
 * script still runs everywhere.)
 */
function dropWebAccessibleResources(): Plugin {
  let manifestPath = ''
  return {
    name: 'aire-drop-web-accessible-resources',
    enforce: 'post',
    configResolved(config) {
      manifestPath = resolve(config.root, config.build.outDir, 'manifest.json')
    },
    // After CRXJS has written the manifest.
    closeBundle() {
      if (!existsSync(manifestPath)) return
      const built = JSON.parse(readFileSync(manifestPath, 'utf8')) as Record<string, unknown>
      if (!('web_accessible_resources' in built)) return
      delete built.web_accessible_resources
      writeFileSync(manifestPath, JSON.stringify(built, null, 2))
    },
  }
}

export default defineConfig({
  define: {
    __AIRE_QA__: JSON.stringify(!STORE_BUILD),
    __AIRE_USAGE__: JSON.stringify(USAGE),
    __AIRE_BUILD_ID__: JSON.stringify(buildId()),
  },
  plugins: [
    dropDemoFonts(),
    // Cast past CRXJS's bundled manifest type: side_panel is a valid MV3
    // key but the plugin's own type definitions can lag behind newer
    // manifest keys. Our own ExtensionManifest type is the real safety net.
    crx({ manifest: manifest as ManifestV3Export }),
    dropWebAccessibleResources(),
  ],
})
