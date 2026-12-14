import { describe, expect, it } from 'vitest'
import { emptyDoc, identityTransform } from '@/core/doc/model'
import { duplicateNodes, removeNodes, setTransform } from '@/core/doc/ops'
import { createShape } from '@/core/doc/shapes'
import { parseDoc, serializeDoc } from '@/core/io/formats'
import { getEngine } from './helpers'

const PNG = 'data:image/png;base64,iVBORw0KGgo='

function referenceDoc() {
  const d = emptyDoc()
  const node = createShape('reference', 'Sketch', [0, 0, 0], {
    params: { reference: { imageId: 'image-1', width: 100, height: 50, opacity: 40, visible: true, locked: false } }
  })
  d.nodes = [node]
  d.images = { 'image-1': PNG }
  return d
}

describe('reference images', () => {
  it('round-trips the resource and plane settings', () => {
    const d = referenceDoc()
    const back = parseDoc(serializeDoc(d))
    expect(back.images).toEqual(d.images)
    expect(back.nodes).toEqual(d.nodes)
  })

  it('rejects missing resources and invalid display settings', () => {
    const missing = referenceDoc()
    missing.images = {}
    expect(() => parseDoc(serializeDoc(missing))).toThrow('bad node: reference')
    const invalid = referenceDoc()
    invalid.nodes[0].kind === 'prim' && (invalid.nodes[0].params.reference!.opacity = 120)
    expect(() => parseDoc(serializeDoc(invalid))).toThrow('bad node: reference')
  })

  it('removes an unused image resource but keeps a shared one', () => {
    const d = referenceDoc()
    const removed = removeNodes(d, [d.nodes[0].id])
    expect(removed.images).toBeUndefined()
  })

  it('keeps the resource while another plane still uses it', () => {
    const d = referenceDoc()
    const duplicated = duplicateNodes(d, [d.nodes[0].id]).doc
    const removed = removeNodes(duplicated, [duplicated.nodes[0].id])
    expect(removed.images).toEqual(d.images)
  })

  it('a locked plane cannot be transformed', () => {
    const d = referenceDoc()
    d.nodes[0].kind === 'prim' && (d.nodes[0].params.reference!.locked = true)
    const transform = { ...identityTransform(), position: [50, 0, 0] as [number, number, number] }
    expect(setTransform(d, d.nodes[0].id, transform)).toBe(d)
  })

  it('never contributes triangles to STL/OBJ export', async () => {
    const engine = await getEngine()
    const d = referenceDoc()
    const box = createShape('box', 'Box', [0, 0, 0])
    expect(engine.exportMesh(d.nodes).indices).toHaveLength(0)
    const both = engine.exportMesh([box, d.nodes[0]])
    expect(both.indices.length).toBeGreaterThan(0)
    expect(both.box.max[2]).toBe(20)
  })
})
