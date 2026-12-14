import type { DocNode, PrimParams, PrimType } from './model'

/** Basic primitives that can be twisted around their local Z axis. */
export const TWIST_PRIMS: PrimType[] = [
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

export const TWIST_MIN = -360
export const TWIST_MAX = 360

export const clampTwist = (angle: number): number =>
  Math.max(TWIST_MIN, Math.min(TWIST_MAX, Number.isFinite(angle) ? angle : 0))

/** Projects from the first Twist version have no enabled flag: a nonzero angle means enabled. */
export const twistActive = (p: PrimParams): boolean => p.twistEnabled ?? (p.twist !== undefined && p.twist !== 0)
export const twistAngle = (p: PrimParams): number => (twistActive(p) ? clampTwist(p.twist ?? 0) : 0)

/** Whether a node or anything inside a group has a visible twist. */
export const hasActiveTwist = (n: DocNode): boolean =>
  n.kind === 'group' ? n.children.some(hasActiveTwist) : twistActive(n.params) && (n.params.twist ?? 0) !== 0

export const canTwistPrim = (type: PrimType): boolean => TWIST_PRIMS.includes(type)
export const canTwist = (n: DocNode | undefined): boolean => n?.kind === 'prim' && canTwistPrim(n.prim)
