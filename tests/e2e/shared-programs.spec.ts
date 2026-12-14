import { expect, test } from '@playwright/test'
import { idle, launch } from './app'

function driveProgram(power: number) {
  return {
    blocks: {
      languageVersion: 0,
      blocks: [{
        type: 'robo_start',
        id: `start-${power}`,
        next: {
          block: {
            type: 'robo_forward',
            id: `drive-${power}`,
            inputs: { POWER: { shadow: { type: 'robo_number', fields: { NUM: power } } } }
          }
        }
      }]
    }
  }
}

test('shared programs: assign, edit for all, rename and make independent', async () => {
  const { app, win } = await launch()
  try {
    await win.getByTestId('mode-robotics').click()
    const ids = await win.evaluate(() => {
      const c = (window as any).__cad
      const first = c.actions.addRobot([150, 150])
      const second = c.actions.addRobot([450, 150])
      c.selection.value = [first]
      return { first, second }
    })
    await idle(win)
    await expect(win.getByTestId('program-library')).toBeVisible()
    await win.getByTestId('program-share').click()
    const sharedId = await win.evaluate(() => (window as any).__cad.doc.value.programs[0].id)
    await expect(win.getByTestId('program-select')).toHaveValue(sharedId)
    await expect(win.getByTestId('program-uses')).toHaveText('Исполнителей: 1')

    await win.evaluate((id) => ((window as any).__cad.selection.value = [id]), ids.second)
    await win.getByTestId('program-select').selectOption(sharedId)
    await expect(win.getByTestId('program-uses')).toHaveText('Исполнителей: 2')

    const firstProgram = driveProgram(25)
    await win.evaluate((p) => {
      const c = (window as any).__cad
      c.actions.setProgram(c.selection.value[0], p)
    }, firstProgram)
    expect(await win.evaluate(() => (window as any).__cad.doc.value.programs[0].program)).toEqual(firstProgram)

    await win.getByTestId('program-rename').click()
    await win.getByTestId('prompt-input').fill('Общий ход')
    await win.locator('.blockly-prompt .btn.primary').click()
    await expect(win.getByTestId('program-select').locator('option:checked')).toHaveText('Общий ход')

    await win.getByTestId('program-select').selectOption('')
    await expect(win.getByTestId('program-share')).toBeVisible()
    await expect(win.getByTestId('program-uses')).toHaveCount(0)
    const secondProgram = driveProgram(70)
    await win.evaluate((p) => {
      const c = (window as any).__cad
      c.selection.value = [c.doc.value.nodes[0].id]
      c.actions.setProgram(c.selection.value[0], p)
    }, secondProgram)
    const state = await win.evaluate(() => {
      const d = (window as any).__cad.doc.value
      return {
        refs: d.nodes.map((n: any) => n.params.robot.programRef ?? null),
        shared: d.programs[0].program,
        secondLocal: d.nodes[1].params.robot.program,
        uses: d.programs.length
      }
    })
    expect(state.refs).toEqual([sharedId, null])
    expect(state.shared).toEqual(secondProgram)
    expect(state.secondLocal).toEqual(firstProgram)
    expect(state.uses).toBe(1)
    await win.screenshot({ path: 'test-results/shared-programs.png' })
  } finally {
    await app.close()
  }
})
