import type { Manifold, ManifoldToplevel } from 'manifold-3d'

/**
 * Twist a closed solid around its local Z axis. The bottom stays fixed, the top gets `degrees`,
 * and every intermediate vertex turns linearly with its height. Consumes `source` on success.
 */
export function twistManifold(w: ManifoldToplevel, source: Manifold, degrees: number): Manifold {
  if (!degrees || source.isEmpty()) return source
  const b = source.boundingBox()
  const height = b.max[2] - b.min[2]
  if (height < 1e-9) return source

  // More turn needs more intermediate rings. Keep the meshes light enough for interactive drags.
  const layers = Math.max(8, Math.min(24, Math.ceil(Math.abs(degrees) / 15)))
  const refined = source.refineToLength(height / layers)
  const mesh = refined.getMesh()
  const stride = mesh.numProp
  const vertices = new Float32Array(mesh.vertProperties)
  const cx = (b.min[0] + b.max[0]) / 2
  const cy = (b.min[1] + b.max[1]) / 2
  const full = (degrees * Math.PI) / 180
  for (let i = 0; i < vertices.length; i += stride) {
    const x = vertices[i] - cx
    const y = vertices[i + 1] - cy
    const t = Math.max(0, Math.min(1, (vertices[i + 2] - b.min[2]) / height))
    const a = full * t
    const c = Math.cos(a)
    const s = Math.sin(a)
    vertices[i] = cx + x * c - y * s
    vertices[i + 1] = cy + x * s + y * c
  }
  const twisted = new w.Manifold(
    new w.Mesh({ numProp: stride, vertProperties: vertices, triVerts: new Uint32Array(mesh.triVerts) })
  )
  refined.delete()
  if (twisted.status() !== 'NoError' || twisted.isEmpty()) {
    twisted.delete()
    return source
  }
  source.delete()
  return twisted
}
