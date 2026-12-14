import { describe, expect, it } from 'vitest'
import { type Doc, type DocNode, type PrimType, emptyDoc } from '@/core/doc/model'
import { addNodes, groupNodes, setTwist, setTwistEnabled } from '@/core/doc/ops'
import { geomKey } from '@/core/geom/engine'
import { FileFormatError, parseDoc, serializeDoc } from '@/core/io/formats'
import { at, getEngine, prim } from './helpers'
import { hasActiveTwist, twistActive } from '@/core/doc/twist'
import * as S from '@/core/doc/store'

const SUPPORTED: PrimType[] = [
  'box',
  'cylinder',
  'sphere',
  'hemisphere',
  'cone',
  'pyramid',
  'wedge',
  'roundRoof',
  'polygon',
  'icosahedron',
  'torus',
  'text'
]

const docOf = (...nodes: DocNode[]): Doc => addNodes(emptyDoc(), nodes)

function hasPoint(positions: Float32Array, point: [number, number, number], tolerance = 1e-4): boolean {
  for (let i = 0; i < positions.length; i += 3) {
    if (
      Math.abs(positions[i] - point[0]) <= tolerance &&
      Math.abs(positions[i + 1] - point[1]) <= tolerance &&
      Math.abs(positions[i + 2] - point[2]) <= tolerance
    ) {
      return true
    }
  }
  return false
}

function hasLinearlyTwistedCorner(positions: Float32Array, totalTwist: number, tolerance = 1e-4): boolean {
  const radius = 10 * Math.SQRT2
  for (let i = 0; i < positions.length; i += 3) {
    const z = positions[i + 2]
    if (z <= tolerance || z >= 20 - tolerance) continue
    const angle = Math.PI / 4 + (totalTwist * Math.PI / 180) * (z / 20)
    if (
      Math.abs(positions[i] - radius * Math.cos(angle)) <= tolerance &&
      Math.abs(positions[i + 1] - radius * Math.sin(angle)) <= tolerance
    ) {
      return true
    }
  }
  return false
}

describe('twisted primitive geometry', () => {
  it('zero twist is exactly the ordinary geometry', async () => {
    const e = await getEngine()
    const plain = prim('box')
    const zero = prim('box', { params: { twist: 0 } })
    const a = e.evaluate(plain)
    const b = e.evaluate(zero)

    expect(b.error).toBeUndefined()
    expect(Array.from(b.positions)).toEqual(Array.from(a.positions))
    expect(Array.from(b.indices)).toEqual(Array.from(a.indices))
    expect(b.box).toEqual(a.box)
    expect(b.volume).toBeCloseTo(a.volume, 8)
  })

  it('twists a cube by +90 degrees with linear intermediate interpolation', async () => {
    const r = (await getEngine()).evaluate(prim('box', { params: { twist: 90 } }))

    // The bottom is fixed, the top turns counter-clockwise, and intermediate rings interpolate.
    expect(hasPoint(r.positions, [10, 10, 0])).toBe(true)
    expect(hasPoint(r.positions, [-10, 10, 20])).toBe(true)
    expect(hasLinearlyTwistedCorner(r.positions, 90)).toBe(true)
  })

  it('keeps the cube closed, valid, and at the same volume and height', async () => {
    const e = await getEngine()
    const n = prim('box', { params: { twist: 90 } })
    const r = e.evaluate(n)

    expect(r.error).toBeUndefined()
    expect(e.manifoldOf(n).status()).toBe('NoError')
    expect(r.indices.length).toBeGreaterThan(0)
    expect(r.indices.length % 3).toBe(0)
    expect(r.positions.every(Number.isFinite)).toBe(true)
    expect(Math.abs(r.volume - 8000) / 8000).toBeLessThan(0.01)
    expect(r.box.min[2]).toBeCloseTo(0, 6)
    expect(r.box.max[2]).toBeCloseTo(20, 6)
  })

  it('a negative angle twists in the opposite direction', async () => {
    const r = (await getEngine()).evaluate(prim('box', { params: { twist: -90 } }))

    expect(hasPoint(r.positions, [10, 10, 0])).toBe(true)
    expect(hasPoint(r.positions, [10, -10, 20])).toBe(true)
    expect(hasLinearlyTwistedCorner(r.positions, -90)).toBe(true)
    expect(hasLinearlyTwistedCorner(r.positions, 90)).toBe(false)
  })

  it.each(SUPPORTED)('%s supports a 45 degree twist', async (type) => {
    const e = await getEngine()
    const base = e.evaluate(prim(type))
    const r = e.evaluate(prim(type, { params: type === 'text' ? { text: 'Привет', twist: 45 } : { twist: 45 } }))

    expect(r.error).toBeUndefined()
    expect(r.volume).toBeGreaterThan(0)
    expect(Math.abs(r.volume - base.volume) / base.volume).toBeLessThan(0.01)
    expect(r.indices.length % 3).toBe(0)
    expect(r.indices.length / 3).toBeGreaterThan(0)
    // Generous enough for curved primitives and text while still catching runaway tessellation.
    expect(r.indices.length / 3).toBeLessThan(200_000)
  })

  it('export uses twisted geometry without changing its volume', async () => {
    const n = at(prim('box', { params: { twist: 90 } }), 30, 0, 0)
    const r = (await getEngine()).exportMesh([n])

    expect(r.skipped).toBe(0)
    expect(Math.abs(r.volume - 8000) / 8000).toBeLessThan(0.01)
    expect((r.box.min[0] + r.box.max[0]) / 2).toBeCloseTo(30, 5)
    expect((r.box.min[1] + r.box.max[1]) / 2).toBeCloseTo(0, 5)
    expect(r.box.min[2]).toBeCloseTo(0, 5)
    expect(r.box.max[2]).toBeCloseTo(20, 5)
  })

  it('a twisted primitive works as a hole in a group', async () => {
    const outer = prim('box', { transform: { position: [0, 0, 0], rotation: [0, 0, 0], scale: [2, 2, 2] } })
    const hole = prim('box', { isHole: true, params: { twist: 90 } })
    const grouped = groupNodes(docOf(outer, hole), [outer.id, hole.id], [0, 0, 0], 'G')!
    const r = (await getEngine()).evaluate(grouped.doc.nodes[0])
    expect(Math.abs(r.volume - 56_000) / 56_000).toBeLessThan(0.01)
    expect(hasActiveTwist(grouped.doc.nodes[0])).toBe(true)
  })
})

describe('twist geometry keys', () => {
  it('changes with the angle but not with the node transform', () => {
    const n = prim('box', { params: { twist: 30 } })
    const moved = {
      ...n,
      transform: { position: [4, 5, 6] as [number, number, number], rotation: [10, 20, 30] as [number, number, number], scale: [2, 3, 4] as [number, number, number] }
    }
    const otherAngle = { ...n, params: { ...n.params, twist: 31 } }

    expect(geomKey(moved)).toBe(geomKey(n))
    expect(geomKey(otherAngle)).not.toBe(geomKey(n))
    expect(geomKey(prim('box', { params: { twist: 0 } }))).toBe(geomKey(prim('box')))
  })
})

describe('setTwist', () => {
  it('updates only params, preserves the transform, and never mutates the input', () => {
    const n = prim('box', {
      transform: { position: [3, 4, 5], rotation: [10, 20, 30], scale: [2, 1, 0.5] }
    })
    const doc = docOf(n)
    const snapshot = JSON.stringify(doc)
    const changed = setTwist(doc, n.id, 45)
    const result = changed.nodes[0]

    expect(result.kind).toBe('prim')
    if (result.kind !== 'prim') return
    expect(result.params.twist).toBe(45)
    expect(result.transform).toEqual(n.transform)
    expect({ ...result, params: n.params }).toEqual(n)
    expect(JSON.stringify(doc)).toBe(snapshot)
  })

  it('clamps both ends of the supported angle range', () => {
    const n = prim('box')
    const doc = docOf(n)

    const high = setTwist(doc, n.id, 1000).nodes[0]
    const low = setTwist(doc, n.id, -1000).nodes[0]
    expect(high.kind === 'prim' && high.params.twist).toBe(360)
    expect(low.kind === 'prim' && low.params.twist).toBe(-360)
  })

  it('zero removes twist and preserves unrelated parameters without mutating the old node', () => {
    const n = prim('cylinder', { params: { segments: 24, twist: 75 } })
    const doc = docOf(n)
    const changed = setTwist(doc, n.id, 0)
    const result = changed.nodes[0]

    expect(result.kind).toBe('prim')
    if (result.kind !== 'prim') return
    expect(result.params).toEqual({ segments: 24 })
    expect('twist' in result.params).toBe(false)
    expect(n.params).toEqual({ segments: 24, twist: 75 })
  })

  it('a drag is one undo step and a cancelled drag restores the angle', () => {
    S.loadDoc(emptyDoc(), null, null)
    const n = prim('box')
    S.commit(addNodes(S.doc.value, [n]), [n.id])
    const base = S.beginGesture()
    S.previewGesture(setTwist(base, n.id, 45))
    S.previewGesture(setTwist(base, n.id, 90))
    S.endGesture()
    expect((S.doc.value.nodes[0] as any).params.twist).toBe(90)
    S.undo()
    expect((S.doc.value.nodes[0] as any).params.twist).toBeUndefined()
    S.redo()
    expect((S.doc.value.nodes[0] as any).params.twist).toBe(90)

    const again = S.beginGesture()
    S.previewGesture(setTwist(again, n.id, -45))
    S.cancelGesture()
    expect((S.doc.value.nodes[0] as any).params.twist).toBe(90)
  })

  it('returns the same node for a no-op and does not add a reset undo step', () => {
    S.loadDoc(emptyDoc(), null, null)
    const n = prim('box')
    S.commit(addNodes(S.doc.value, [n]), [n.id])
    const before = S.doc.value
    const same = setTwist(before, n.id, 0)
    expect(same).toBe(before)
    expect(same.nodes[0]).toBe(before.nodes[0])
    S.commit(same)
    S.undo()
    expect(S.doc.value.nodes).toHaveLength(0)
  })

  it('leaves groups, unsupported primitives, and missing ids unchanged', () => {
    const a = prim('box')
    const b = prim('sphere')
    const grouped = groupNodes(docOf(a, b), [a.id, b.id], [0, 0, 0], 'G')!
    const afterGroup = setTwist(grouped.doc, grouped.id, 45)
    expect(afterGroup).toEqual(grouped.doc)
    expect(afterGroup.nodes[0]).toEqual(grouped.doc.nodes[0])

    const meshDoc = docOf(prim('mesh', { params: { meshId: 'm' } }))
    expect(setTwist(meshDoc, meshDoc.nodes[0].id, 45)).toEqual(meshDoc)
    expect(setTwist(grouped.doc, 'missing', 45)).toEqual(grouped.doc)
  })
})

describe('twist enable checkbox', () => {
  it('switches geometry off without losing the angle and restores it when enabled', async () => {
    const e = await getEngine()
    const n = prim('box', { params: { twist: 85 } })
    const original = docOf(n)
    const disabled = setTwistEnabled(original, n.id, false)
    const disabledNode = disabled.nodes[0]
    expect(disabledNode.kind === 'prim' && disabledNode.params).toEqual({ twist: 85, twistEnabled: false })
    expect(e.evaluate(disabledNode).volume).toBeCloseTo(8000, 5)
    expect(geomKey(disabledNode)).toBe(geomKey(prim('box')))

    const enabled = setTwistEnabled(disabled, n.id, true)
    const enabledNode = enabled.nodes[0]
    expect(enabledNode.kind === 'prim' && twistActive(enabledNode.params)).toBe(true)
    expect(enabledNode.kind === 'prim' && enabledNode.params.twist).toBe(85)
    expect(e.evaluate(enabledNode).box.max[0]).toBeGreaterThan(10)
    expect(original.nodes[0]).toBe(n)
  })

  it('an enabled zero angle is active and no-op toggles preserve identity', () => {
    const n = prim('box')
    const doc = docOf(n)
    const enabled = setTwistEnabled(doc, n.id, true)
    const node = enabled.nodes[0]
    expect(node.kind === 'prim' && twistActive(node.params)).toBe(true)
    expect(node.kind === 'prim' && node.params.twist).toBeUndefined()
    expect(setTwistEnabled(enabled, n.id, true)).toBe(enabled)
    expect(setTwistEnabled(doc, n.id, false)).toBe(doc)
  })

  it('legacy nonzero twist counts as enabled without migration', () => {
    const n = prim('box', { params: { twist: 45 } })
    expect(n.kind === 'prim' && twistActive(n.params)).toBe(true)
  })
})

describe('twist project files', () => {
  it('round-trips twist and the rest of the document', () => {
    const n = at(prim('cylinder', { params: { segments: 40, twist: -135 } }), 1, 2, 3)
    const doc = docOf(n)

    expect(parseDoc(serializeDoc(doc))).toEqual(doc)
  })

  it('round-trips the enabled flag and a preserved zero angle', () => {
    const n = prim('box', { params: { twistEnabled: false, twist: 0 } })
    expect(parseDoc(serializeDoc(docOf(n)))).toEqual(docOf(n))
  })

  it('rejects a non-boolean enabled flag', () => {
    const file = JSON.parse(serializeDoc(docOf(prim('box'))))
    file.doc.nodes[0].params.twistEnabled = 'yes'
    expect(() => parseDoc(JSON.stringify(file))).toThrow(FileFormatError)
  })

  it.each(['90', null, true, 361, -361])('rejects invalid twist %s', (twist) => {
    const file = JSON.parse(serializeDoc(docOf(prim('box'))))
    file.doc.nodes[0].params.twist = twist

    expect(() => parseDoc(JSON.stringify(file))).toThrow(FileFormatError)
  })
})
