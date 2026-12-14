import { describe, expect, it } from 'vitest'
import { compareVersions, parseUpdateInfo, validDownloadUrl } from '../../src/main/updateInfo'

describe('update versions', () => {
  it('compares numeric release parts instead of comparing strings', () => {
    expect(compareVersions('0.3.10', '0.3.2')).toBeGreaterThan(0)
    expect(compareVersions('0.3.2', '0.3.10')).toBeLessThan(0)
    expect(compareVersions('1.0.0', '0.99.99')).toBeGreaterThan(0)
    expect(compareVersions('v0.3.2', '0.3.2+build.4')).toBe(0)
  })

  it('orders prereleases before their stable release', () => {
    expect(compareVersions('0.3.3', '0.3.3-rc.1')).toBeGreaterThan(0)
    expect(compareVersions('0.3.3-alpha.10', '0.3.3-alpha.2')).toBeGreaterThan(0)
    expect(compareVersions('0.3.3-beta', '0.3.3-alpha')).toBeGreaterThan(0)
    expect(compareVersions('not-a-version', '0.3.2')).toBe(0)
  })
})

describe('update manifest', () => {
  it('accepts a release and localized release notes', () => {
    expect(parseUpdateInfo({
      version: 'v0.3.3',
      download: 'https://nerpacad.ru/download',
      notes: { ru: 'Случайные числа', en: 'Random numbers' }
    })).toEqual({
      version: '0.3.3',
      download: 'https://nerpacad.ru/download',
      notes: { ru: 'Случайные числа', en: 'Random numbers' }
    })
  })

  it('rejects malformed versions and unsafe or malformed download addresses', () => {
    expect(parseUpdateInfo({ version: 'latest', download: 'https://nerpacad.ru/download' })).toBeNull()
    expect(parseUpdateInfo({ version: '0.3.3', download: 'javascript:alert(1)' })).toBeNull()
    expect(parseUpdateInfo({ version: '0.3.3', download: 'http://nerpacad.ru/download' })).toBeNull()
    expect(parseUpdateInfo({ version: '0.3.3', download: 'https://user:pass@nerpacad.ru/' })).toBeNull()
    expect(parseUpdateInfo(null)).toBeNull()
    expect(validDownloadUrl('https://nerpacad.ru/download')).toBe(true)
  })
})
