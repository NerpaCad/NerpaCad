import { describe, expect, it } from 'vitest'
import { actorProgram, actorProgramRef, emptyDoc, programUseCount, sceneNodes, type PrimNode } from '@/core/doc/model'
import { duplicateNodes } from '@/core/doc/ops'
import { parseDoc, serializeDoc, TCAD_VERSION } from '@/core/io/formats'
import { robotNode, start, workspaceJson } from '@/core/robotics/demo'
import { RoboWorld } from '@/core/robotics/world'
import type { BlockJson } from '@/core/robotics/interpreter'

const number = (value: number) => ({ shadow: { type: 'robo_number', fields: { NUM: value } } })
const setVar = (value: number): BlockJson => ({ type: 'variables_set', fields: { VAR: { id: 'v' } }, inputs: { VALUE: number(value) } })
const forwardVar: BlockJson = {
  type: 'robo_forward',
  inputs: { POWER: { block: { type: 'variables_get', fields: { VAR: { id: 'v' } } } } }
}

function sharedDoc() {
  const first = robotNode(0, 0, 0, 'first', workspaceJson([start([])]))
  const second = robotNode(300, 0, 0, 'second', workspaceJson([start([])]))
  first.params.robot!.programRef = 'shared'
  second.params.robot!.programRef = 'shared'
  const program = {
    ...workspaceJson([
      start([setVar(0)]),
      { type: 'robo_when_clicked', next: { block: { ...setVar(1), next: { block: forwardVar } } } }
    ]),
    variables: [{ id: 'v', name: 'speed' }]
  }
  const d = emptyDoc()
  d.scene = 'robo'
  d.nodes = [first, second]
  d.programs = [{ id: 'shared', name: 'Drive', program }]
  return d
}

describe('shared actor programs', () => {
  it('round-trips the library and references as format 7 without losing local recovery copies', () => {
    const d = sharedDoc()
    const local = (d.nodes[0] as PrimNode).params.robot!.program
    const encoded = serializeDoc(d)
    expect(JSON.parse(encoded).version).toBe(7)
    expect(TCAD_VERSION).toBe(7)
    const back = parseDoc(encoded)
    const nodes = sceneNodes(back, 'robo') as PrimNode[]
    expect(back.programs).toEqual(d.programs)
    expect(nodes.map(actorProgramRef)).toEqual(['shared', 'shared'])
    expect(nodes[0].params.robot!.program).toEqual(local)
    expect(actorProgram(nodes[0], back.programs)).toEqual(d.programs![0].program)
    expect(programUseCount(back, 'shared')).toBe(2)
  })

  it('keeps old local-only projects working and rejects duplicate library ids', () => {
    const d = sharedDoc()
    const localOnly = { ...d, programs: undefined }
    localOnly.nodes = (d.nodes as PrimNode[]).map((n) => ({ ...n, params: { robot: { ...n.params.robot!, programRef: undefined } } }))
    const back = parseDoc(serializeDoc(localOnly))
    const nodes = sceneNodes(back, 'robo') as PrimNode[]
    expect(back.programs).toBeUndefined()
    expect(actorProgram(nodes[0], back.programs)).toEqual((localOnly.nodes[0] as PrimNode).params.robot!.program)

    const bad = { ...d, programs: [d.programs![0], d.programs![0]] }
    expect(() => parseDoc(serializeDoc(bad))).toThrow('bad shared program id')
  })

  it('duplicating an actor retains the shared assignment', () => {
    const d = sharedDoc()
    const copy = duplicateNodes(d, [d.nodes[0].id])
    expect(actorProgramRef(copy.doc.nodes[2])).toBe('shared')
    expect(programUseCount(copy.doc, 'shared')).toBe(3)
  })

  it('keeps 44 linked actors on independent Program instances', () => {
    const d = sharedDoc()
    for (let i = 2; i < 44; i++) {
      const n = robotNode(i * 300, 0, 0, `actor-${i}`)
      n.params.robot!.programRef = 'shared'
      d.nodes.push(n)
    }
    const w = RoboWorld.fromDoc(d)
    expect(w.programs()).toHaveLength(44)
    expect(new Set(w.programs().map((p) => p.program)).size).toBe(44)
    expect(programUseCount(d, 'shared')).toBe(44)
    w.click(d.nodes[43].id)
    w.run(1 / 60)
    expect(w.robots[43].left).toBe(1)
    expect(w.robots.slice(0, 43).every((r) => r.left === 0)).toBe(true)
  })

  it('runs separate variables and event threads for actors using the same blocks', () => {
    const d = sharedDoc()
    const w = RoboWorld.fromDoc(d)
    w.run(1 / 60)
    w.click(d.nodes[0].id)
    w.run(1 / 60)
    expect(w.robots[0].left).toBe(1)
    expect(w.robots[1].left).toBe(0)
    expect(w.robots[0].program).not.toBe(w.robots[1].program)
    expect(w.robots[0].program!.vars.get('v')).toBe(1)
    expect(w.robots[1].program!.vars.get('v')).toBe(0)
  })
})
