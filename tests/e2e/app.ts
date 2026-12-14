import { _electron as electron, type ElectronApplication, type Page } from '@playwright/test'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'

/**
 * Start the app. Each start gets an autosave folder, an (empty) mods folder and an empty list of
 * recent projects of its own (a project autosaved by one test must not be offered to the next),
 * unless `env` names them.
 */
export async function launch(env: Record<string, string> = {}): Promise<{ app: ElectronApplication; win: Page }> {
  // Linux CI containers usually have no GPU: fall back to software WebGL there.
  const extra =
    process.platform === 'linux'
      ? ['--no-sandbox', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist']
      : []
  // A killed app can leave its renderer/GPU children holding the profile briefly. Isolate each
  // launch so that this cannot lock the next test's cache or single-instance check on Windows.
  const userDataDir = env.CAD_USER_DATA_DIR || mkdtempSync(join(tmpdir(), 'nerpa-profile-'))
  const app = await electron.launch({
    args: [resolve(__dirname, '../..'), `--user-data-dir=${userDataDir}`, ...extra],
    env: {
      ...process.env,
      CAD_SKIP_CLOSE_PROMPT: '1',
      // update tests opt in explicitly; the rest of the suite never depends on the network
      CAD_DISABLE_UPDATE_CHECK: '1',
      ELECTRON_RENDERER_URL: '',
      CAD_AUTOSAVE_DIR: mkdtempSync(join(tmpdir(), 'nerpa-autosave-')),
      // no mods unless a test brings its own (the developer's mods/ folder is not used)
      CAD_MODS_DIR: mkdtempSync(join(tmpdir(), 'nerpa-mods-')),
      // no recent projects (no start screen) unless a test brings its own list
      CAD_RECENT_FILE: join(mkdtempSync(join(tmpdir(), 'nerpa-recent-')), 'recent.json'),
      ...env
    } as Record<string, string>
  })
  const win = await app.firstWindow()
  await win.setViewportSize({ width: 1400, height: 860 })
  await win.waitForSelector('[data-testid=viewport] canvas')
  await win.evaluate(() => localStorage.setItem('cad.lang', 'ru'))
  return { app, win }
}

/** Screen position of a world point. */
export function project(win: Page, x: number, y: number, z: number) {
  return win.evaluate(
    ([a, b, c]) => (window as any).__cad.project(a, b, c) as { x: number; y: number },
    [x, y, z]
  )
}

export async function idle(win: Page) {
  await win.waitForFunction(() => (window as any).__cad.geomBusy() === 0)
  await win.waitForTimeout(120)
}

export const nodes = (win: Page) => win.evaluate(() => (window as any).__cad.doc.value.nodes)
export const selection = (win: Page) => win.evaluate(() => (window as any).__cad.selection.value)
