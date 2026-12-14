/** Update manifest validation and semantic-version comparison, independent of Electron. */

export interface UpdateInfo {
  version: string
  download: string
  notes?: string | Partial<Record<'ru' | 'en' | 'zh', string>>
}

interface Version {
  numbers: [number, number, number]
  prerelease: (string | number)[]
}

const VERSION = /^v?(\d+)\.(\d+)\.(\d+)(?:-([0-9A-Za-z.-]+))?(?:\+[0-9A-Za-z.-]+)?$/

function parseVersion(value: unknown): Version | null {
  if (typeof value !== 'string') return null
  const m = VERSION.exec(value.trim())
  if (!m) return null
  const numbers = m.slice(1, 4).map(Number)
  if (numbers.some((n) => !Number.isSafeInteger(n))) return null
  const prerelease = m[4]
    ? m[4].split('.').map((part) => (/^\d+$/.test(part) ? Number(part) : part))
    : []
  if (prerelease.some((part) => part === '' || (typeof part === 'number' && !Number.isSafeInteger(part)))) return null
  return { numbers: numbers as [number, number, number], prerelease }
}

/** Compare semantic versions: a positive result means that `a` is newer than `b`. */
export function compareVersions(a: string, b: string): number {
  const av = parseVersion(a)
  const bv = parseVersion(b)
  if (!av || !bv) return 0
  for (let i = 0; i < 3; i++) if (av.numbers[i] !== bv.numbers[i]) return av.numbers[i] - bv.numbers[i]
  if (av.prerelease.length === 0 || bv.prerelease.length === 0) {
    return av.prerelease.length === bv.prerelease.length ? 0 : av.prerelease.length === 0 ? 1 : -1
  }
  for (let i = 0; i < Math.max(av.prerelease.length, bv.prerelease.length); i++) {
    const x = av.prerelease[i]
    const y = bv.prerelease[i]
    if (x === undefined || y === undefined) return x === undefined ? -1 : 1
    if (x === y) continue
    if (typeof x === 'number' && typeof y === 'number') return x - y
    if (typeof x === 'number' || typeof y === 'number') return typeof x === 'number' ? -1 : 1
    return x < y ? -1 : 1
  }
  return 0
}

/** Only HTTPS download pages are accepted from the remote manifest. */
export function validDownloadUrl(value: unknown): value is string {
  if (typeof value !== 'string' || value.length > 2048) return false
  try {
    const url = new URL(value)
    return url.protocol === 'https:' && !url.username && !url.password
  } catch {
    return false
  }
}

/** Parse the small public latest.json file. Invalid or unexpectedly large fields are rejected. */
export function parseUpdateInfo(value: unknown): UpdateInfo | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null
  const raw = value as Record<string, unknown>
  if (!parseVersion(raw.version) || !validDownloadUrl(raw.download)) return null
  const version = (raw.version as string).trim().replace(/^v/, '')
  let notes: UpdateInfo['notes']
  if (typeof raw.notes === 'string' && raw.notes.length <= 12_000) notes = raw.notes
  else if (raw.notes && typeof raw.notes === 'object' && !Array.isArray(raw.notes)) {
    const localized: Partial<Record<'ru' | 'en' | 'zh', string>> = {}
    for (const key of ['ru', 'en', 'zh'] as const) {
      const text = (raw.notes as Record<string, unknown>)[key]
      if (typeof text === 'string' && text.length <= 12_000) localized[key] = text
    }
    notes = localized
  }
  return { version, download: raw.download as string, ...(notes !== undefined ? { notes } : {}) }
}
