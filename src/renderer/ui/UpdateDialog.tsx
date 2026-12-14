import { useEffect, useRef, useState } from 'preact/hooks'
import type { UpdateInfo } from '../../main/updateInfo'
import { lang, t } from '../i18n'

/** A quiet startup check; only a genuinely newer, not skipped version opens this dialog. */
export function UpdateDialog() {
  const [info, setInfo] = useState<UpdateInfo | null>(null)
  const [busy, setBusy] = useState(false)
  const downloadButton = useRef<HTMLButtonElement>(null)

  useEffect(() => {
    let live = true
    void window.api.updateCheck().then((update) => {
      if (live && update) setInfo(update)
    }).catch(() => undefined)
    return () => {
      live = false
    }
  }, [])

  useEffect(() => {
    if (info) downloadButton.current?.focus()
  }, [info])

  useEffect(() => {
    if (!info) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !busy) setInfo(null)
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [info, busy])

  if (!info) return null
  const notes = typeof info.notes === 'string'
    ? info.notes
    : info.notes?.[lang.value] ?? info.notes?.en ?? info.notes?.ru ?? Object.values(info.notes ?? {})[0]

  const download = async () => {
    setBusy(true)
    const opened = await window.api.updateDownload(info.download)
    setBusy(false)
    if (opened) setInfo(null)
  }
  const skip = async () => {
    setBusy(true)
    await window.api.updateSkip(info.version)
    setInfo(null)
  }

  return (
    <div class="modal-back update-back">
      <div class="modal update-dialog" role="dialog" aria-modal="true" aria-labelledby="update-title" data-testid="update-dialog">
        <div class="modal-head">
          <h2 id="update-title">{t('update.title')}</h2>
        </div>
        <p class="update-message">{t('update.message', { v: info.version })}</p>
        <p class="update-current">{t('update.current', { v: __APP_VERSION__ })}</p>
        {notes && <p class="update-notes" data-testid="update-notes">{notes}</p>}
        <div class="update-actions">
          <button type="button" class="btn primary" ref={downloadButton} disabled={busy} onClick={() => void download()} data-testid="update-download">
            {t('update.download')}
          </button>
          <button type="button" class="btn" disabled={busy} onClick={() => setInfo(null)} data-testid="update-later">
            {t('update.later')}
          </button>
          <button type="button" class="btn" disabled={busy} onClick={() => void skip()} data-testid="update-skip">
            {t('update.skip')}
          </button>
        </div>
      </div>
    </div>
  )
}
