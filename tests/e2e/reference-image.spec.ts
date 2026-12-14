import { expect, test } from '@playwright/test'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { idle, launch } from './app'

const png = readFileSync(resolve('build/icon.png'))

test('reference image: import, texture, opacity, visibility and position lock', async () => {
  const { app, win } = await launch()
  try {
    await expect(win.getByTestId('tb-reference')).toBeVisible()
    await expect(win.getByTestId('add-reference')).toHaveCount(0)
    await win.evaluate(async (bytes) => {
      await (window as any).__cad.actions.importReferenceData(new Uint8Array(bytes).buffer, 'pixel.png')
    }, [...png])
    await idle(win)
    await expect(win.getByTestId('reference-fields')).toBeVisible()
    await win.waitForFunction(() => {
      const c = (window as any).__cad
      const id = c.doc.value.nodes[0].id
      const obj = c.viewport.sync.objects.get(id)
      return !!obj?.mesh?.material?.map?.image
    })
    const id = await win.evaluate(() => (window as any).__cad.doc.value.nodes[0].id)
    await win.getByTestId('reference-opacity').fill('35')
    await win.getByTestId('reference-opacity').press('Enter')
    expect(await win.evaluate((id) => (window as any).__cad.viewport.sync.objects.get(id).mesh.material.opacity, id)).toBe(0.35)
    await win.screenshot({ path: 'test-results/reference-image.png' })

    await win.getByTestId('reference-visible').uncheck()
    expect(await win.evaluate((id) => (window as any).__cad.viewport.sync.objects.get(id).visible, id)).toBe(false)
    await win.getByTestId('reference-visible').check()
    await win.getByTestId('reference-locked').click()
    await expect(win.getByTestId('reference-fields')).toHaveCount(0)
    expect(await win.evaluate(() => (window as any).__cad.selection.value)).toEqual([])

    await win.evaluate((id) => ((window as any).__cad.selection.value = [id]), id)
    await expect(win.getByTestId('reference-fields')).toBeVisible()
    await expect(win.getByTestId('pos-0')).toBeDisabled()
    expect(await win.evaluate((id) => (window as any).__cad.viewport.sync.objects.get(id).visible, id)).toBe(true)
  } finally {
    await app.close()
  }
})
