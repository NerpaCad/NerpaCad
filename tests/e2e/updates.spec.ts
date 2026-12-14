import { expect, test } from '@playwright/test'
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { launch } from './app'

function updateEnv(manifest: unknown): Record<string, string> {
  const dir = mkdtempSync(join(tmpdir(), 'nerpa-update-'))
  const file = join(dir, 'latest.json')
  writeFileSync(file, typeof manifest === 'string' ? manifest : JSON.stringify(manifest))
  return {
    CAD_DISABLE_UPDATE_CHECK: '0',
    CAD_UPDATE_URL: pathToFileURL(file).href,
    CAD_UPDATE_PREFS_FILE: join(dir, 'updates.json')
  }
}

const release = {
  version: '0.3.3',
  download: 'https://nerpacad.ru/download',
  notes: { ru: 'Случайные числа и уведомления об обновлениях', en: 'Random numbers and update notifications' }
}

test('updates: a newer release opens the dialog and Download uses the system browser', async () => {
  const { app, win } = await launch(updateEnv(release))
  try {
    await expect(win.getByTestId('update-dialog')).toBeVisible()
    await expect(win.getByTestId('update-notes')).toHaveText(release.notes.ru)
    await win.screenshot({ path: 'test-results/update-dialog.png' })
    await app.evaluate(({ shell }) => {
      const state = globalThis as typeof globalThis & { openedUpdateUrl?: string }
      shell.openExternal = async (url: string) => {
        state.openedUpdateUrl = url
      }
    })
    await win.getByTestId('update-download').click()
    await expect(win.getByTestId('update-dialog')).toHaveCount(0)
    const opened = await app.evaluate(() => (globalThis as typeof globalThis & { openedUpdateUrl?: string }).openedUpdateUrl)
    expect(opened).toBe(release.download)
  } finally {
    await app.close()
  }
})

test('updates: Later closes until the next launch without persisting a skip', async () => {
  const env = updateEnv(release)
  const first = await launch(env)
  try {
    await expect(first.win.getByTestId('update-dialog')).toBeVisible()
    await first.win.getByTestId('update-later').click()
    await expect(first.win.getByTestId('update-dialog')).toHaveCount(0)
  } finally {
    await first.app.close()
  }
  const second = await launch(env)
  try {
    await expect(second.win.getByTestId('update-dialog')).toBeVisible()
  } finally {
    await second.app.close()
  }
})

test('updates: Skip persists for this release but not for a newer one', async () => {
  const env = updateEnv(release)
  const first = await launch(env)
  try {
    await expect(first.win.getByTestId('update-dialog')).toBeVisible()
    await first.win.getByTestId('update-skip').click()
    await expect(first.win.getByTestId('update-dialog')).toHaveCount(0)
    expect(JSON.parse(readFileSync(env.CAD_UPDATE_PREFS_FILE, 'utf8'))).toEqual({ skipped: '0.3.3' })
    expect(await first.win.evaluate(() => window.api.updateCheck())).toBeNull()
    writeFileSync(new URL(env.CAD_UPDATE_URL), JSON.stringify({ ...release, version: '0.3.4' }))
    expect((await first.win.evaluate(() => window.api.updateCheck()))?.version).toBe('0.3.4')
  } finally {
    await first.app.close()
  }
  const second = await launch(env)
  try {
    await expect(second.win.getByTestId('update-dialog')).toBeVisible()
    await expect(second.win.getByTestId('update-dialog')).toContainText('0.3.4')
  } finally {
    await second.app.close()
  }
})

test('updates: a broken manifest is silent and the app stays usable', async () => {
  const { app, win } = await launch(updateEnv('{broken json'))
  const errors: string[] = []
  win.on('pageerror', (e) => errors.push(String(e)))
  try {
    expect(await win.evaluate(() => window.api.updateCheck())).toBeNull()
    await expect(win.getByTestId('update-dialog')).toHaveCount(0)
    await expect(win.getByTestId('viewport')).toBeVisible()
    expect(errors).toEqual([])
  } finally {
    await app.close()
  }
})
