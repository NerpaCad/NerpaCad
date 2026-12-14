import { expect, test } from '@playwright/test'
import { idle, launch, nodes } from './app'

test('twist field deforms a cube, preserves its transform and supports undo', async () => {
  const { app, win } = await launch()
  const errors: string[] = []
  win.on('pageerror', (e) => errors.push(e.message))

  await win.getByTestId('shape-box').focus()
  await win.keyboard.press('Enter')
  await idle(win)
  await win.screenshot({ path: 'test-results/twist-before.png' })
  const before = (await nodes(win))[0]

  await expect(win.getByTestId('param-twist')).toHaveCount(0)
  await win.getByTestId('twist-enabled').check()
  const angle = win.getByTestId('param-twist')
  await expect(angle).toHaveValue('0')
  await angle.fill('90')
  await angle.press('Enter')
  await idle(win)

  const after = (await nodes(win))[0]
  expect(after.params.twist).toBe(90)
  expect(after.transform).toEqual(before.transform)
  expect(await win.evaluate((id) => (window as any).__cad.viewport.sync.objects.get(id).edges === null, after.id)).toBe(true)
  await expect(win.getByTestId('param-twist')).toHaveValue('90')
  await win.screenshot({ path: 'test-results/twist-90.png' })

  await win.keyboard.press('Control+z')
  await idle(win)
  expect((await nodes(win))[0].params.twist).toBeUndefined()
  await win.keyboard.press('Control+y')
  await idle(win)
  expect((await nodes(win))[0].params.twist).toBe(90)

  await win.getByTestId('twist-reset').click()
  await idle(win)
  expect((await nodes(win))[0].params.twist).toBeUndefined()
  expect(errors).toEqual([])
  await app.close()
})

test('top-face twist handle drags and Escape cancels the gesture', async () => {
  const { app, win } = await launch()
  const errors: string[] = []
  win.on('pageerror', (e) => errors.push(e.message))

  await win.getByTestId('shape-box').focus()
  await win.keyboard.press('Enter')
  await idle(win)
  await win.getByTestId('twist-enabled').check()
  await win.getByTestId('param-twist').fill('30')
  await win.getByTestId('param-twist').press('Enter')
  await idle(win)

  const handle = await win.evaluate(() => {
    const v = (window as any).__cad.viewport
    const h = v.gizmo.handles.find((x: any) => x.spec.kind === 'twist')
    v.gizmo.update(v.camera, v.renderer.domElement.clientHeight)
    h.obj.updateWorldMatrix(true, true)
    const center3 = h.obj.getWorldPosition(h.obj.position.clone())
    const attr = h.pick.geometry.getAttribute('position')
    const point3 = new h.obj.position.constructor().fromBufferAttribute(attr, 0).applyMatrix4(h.pick.matrixWorld)
    const center = v.toScreen(center3)
    const point = v.toScreen(point3)
    const r = v.renderer.domElement.getBoundingClientRect()
    return { cx: center.x + r.left, cy: center.y + r.top, x: point.x + r.left, y: point.y + r.top }
  })

  await win.mouse.move(handle.x, handle.y)
  await win.mouse.down()
  await win.mouse.move(handle.cx + 70, handle.cy, { steps: 12 })
  await idle(win)
  expect((await nodes(win))[0].params.twist).not.toBe(30)
  await win.keyboard.press('Escape')
  await win.mouse.up()
  await idle(win)
  expect((await nodes(win))[0].params.twist).toBe(30)
  expect(errors).toEqual([])
  await app.close()
})

test('twist checkbox hides the controls and repeated large twists show no internal edges', async () => {
  const { app, win } = await launch()
  const errors: string[] = []
  win.on('pageerror', (e) => errors.push(e.message))
  await win.getByTestId('shape-polygon').focus()
  await win.keyboard.press('Enter')
  await idle(win)
  const id = (await nodes(win))[0].id

  await win.getByTestId('twist-enabled').check()
  await win.getByTestId('param-twist').fill('85')
  await win.getByTestId('param-twist').press('Enter')
  await idle(win)
  expect(await win.evaluate((id) => (window as any).__cad.viewport.sync.objects.get(id).edges === null, id)).toBe(true)

  await win.getByTestId('twist-enabled').uncheck()
  await idle(win)
  await expect(win.getByTestId('param-twist')).toHaveCount(0)
  expect(await win.evaluate(() => (window as any).__cad.viewport.gizmo.handles.find((h: any) => h.spec.kind === 'twist').obj.visible)).toBe(false)
  expect(await win.evaluate((id) => (window as any).__cad.viewport.sync.objects.get(id).edges !== null, id)).toBe(true)
  expect((await nodes(win))[0].params.twist).toBe(85)

  await win.getByTestId('twist-enabled').check()
  await expect(win.getByTestId('param-twist')).toHaveValue('85')
  await win.getByTestId('param-twist').fill('-270')
  await win.getByTestId('param-twist').press('Enter')
  await idle(win)
  await win.getByTestId('param-twist').fill('270')
  await win.getByTestId('param-twist').press('Enter')
  await idle(win)
  expect(await win.evaluate((id) => (window as any).__cad.viewport.sync.objects.get(id).edges === null, id)).toBe(true)
  await win.screenshot({ path: 'test-results/twist-repeated-270.png' })
  expect(errors).toEqual([])
  await app.close()
})
