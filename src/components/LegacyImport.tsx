import { useId, useLayoutEffect, useRef, useState } from 'react'
import DecisionDialog from './DecisionDialog'

type Source = 'guest' | 'backup'
type Summary = { level: number; gold: number; tilesPlaced: number; xp: number }
type Preview = { current: Summary; incoming: Summary }
type Props = {
  lang: 'pt' | 'en'
  account: string
  available: boolean
  hasBackup: boolean
  disabled: boolean
  onPreview: (source: Source) => Preview | 'invalid' | 'busy'
  onConfirm: (ownsGuest: boolean) => Promise<'failed' | 'changed' | 'busy' | 'done'>
  onCancel: () => void
}

const button = 'w-full rounded-lg border border-slate-200 dark:border-slate-700 px-2 py-1.5 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-50'

export default function LegacyImport({ lang, account, available, hasBackup, disabled, onPreview, onConfirm, onCancel }: Props) {
  const trigger = useRef<HTMLButtonElement | null>(null)
  const sending = useRef(false)
  const id = useId()
  const [preview, setPreview] = useState<(Preview & { source: Source; account: string }) | null>(null)
  const [owner, setOwner] = useState(false)
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<'invalid' | 'busy' | 'failed' | 'changed' | null>(null)
  const en = lang === 'en'
  const guest = preview?.source === 'guest'
  const switched = preview !== null && preview.account !== account
  const stale = switched || !(guest ? available : hasBackup)
  const canConfirm = preview && !stale && !disabled && !pending && (!guest || owner)
  const importLabel = en ? 'Import local progress' : 'Importar progresso local'
  const restoreLabel = en ? 'Restore backup' : 'Voltar ao backup'
  const messages = {
    invalid: en ? 'This save is invalid or unavailable.' : 'Este save é inválido ou está indisponível.',
    busy: en ? 'Another operation is in progress. Try again shortly.' : 'Há outra operação em andamento. Tente de novo em instantes.',
    failed: en ? 'Could not complete the operation. Try again.' : 'Não foi possível concluir a operação. Tente novamente.',
    changed: en ? 'The data changed. Open a new preview to review it.' : 'Os dados mudaram. Abra uma nova prévia para conferir.',
  }
  const rows: [keyof Summary, string][] = [
    ['level', en ? 'Level' : 'Nível'],
    ['xp', 'XP'],
    ['gold', en ? 'Gold' : 'Ouro'],
    ['tilesPlaced', en ? 'Tiles placed' : 'Peças colocadas'],
  ]

  useLayoutEffect(() => {
    if (!preview) {
      trigger.current?.focus()
      trigger.current = null
    }
  }, [preview])

  useLayoutEffect(() => {
    if (!switched || pending) return
    setPreview(null)
    setError('changed')
    onCancel()
  }, [switched, pending, onCancel])

  function open(source: Source, button: HTMLButtonElement) {
    if (disabled || preview || sending.current) return
    const result = onPreview(source)
    if (typeof result === 'string') {
      setError(result)
      return
    }
    trigger.current = button
    setError(null)
    setOwner(false)
    setPreview({ ...result, account, source })
  }

  function cancel() {
    if (sending.current) return
    setPreview(null)
    setError(null)
    onCancel()
  }

  async function confirm() {
    if (!canConfirm || sending.current) return
    sending.current = true
    setPending(true)
    setError(null)
    try {
      const result = await onConfirm(owner)
      if (result === 'changed') onCancel()
      if (result === 'done' || result === 'changed') setPreview(null)
      if (result !== 'done') setError(result)
    } catch {
      setError('failed')
    } finally {
      sending.current = false
      setPending(false)
    }
  }

  return (
    <>
      {available && (
        <button type="button" data-testid="legacy-import" aria-haspopup="dialog" className={button}
          disabled={disabled || pending} onClick={event => open('guest', event.currentTarget)}>
          {importLabel}
        </button>
      )}
      {hasBackup && (
        <button type="button" data-testid="legacy-restore" aria-haspopup="dialog" className={button}
          disabled={disabled || pending} onClick={event => open('backup', event.currentTarget)}>
          {restoreLabel}
        </button>
      )}
      {!preview && error && <p role="alert" className="text-xs text-red-700 dark:text-red-300">{messages[error]}</p>}
      {preview && (
        <DecisionDialog
          data-testid="legacy-dialog"
          titleId={id}
          descriptionId={id + '-warning'}
          onCancel={pending ? undefined : cancel}
          className="m-auto w-[calc(100%-2rem)] max-w-md max-h-[90dvh] overflow-y-auto rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-5 text-left text-sm text-slate-800 dark:text-slate-100 shadow-2xl backdrop:bg-black/60"
        >
          <h2 id={id} tabIndex={-1} className="text-lg font-bold">{guest ? importLabel : restoreLabel}</h2>
          {!switched && <p className="mt-1 break-all">{en ? 'Account' : 'Conta'}: <strong>{preview.account}</strong></p>}
          <p id={id + '-warning'} className="mt-3 text-amber-800 dark:text-amber-300">
            {guest
              ? en
                ? 'Importing replaces your account progress, including the cloud save. The local original stays intact. Your previous account progress will be backed up in this browser.'
                : 'A importação substitui o progresso da conta, inclusive na nuvem. O original local fica intacto. O progresso anterior da conta ficará como backup neste navegador.'
              : en
                ? 'The backup will replace your account progress, including the cloud save. Your current progress will become the new backup in this browser.'
                : 'O backup substituirá o progresso da conta, inclusive na nuvem. O progresso atual será o novo backup neste navegador.'}
          </p>
          <table className="my-4 w-full table-fixed text-right text-xs tabular-nums [overflow-wrap:anywhere]">
            <thead>
              <tr>
                <th scope="col" className="text-left">{en ? 'Progress' : 'Progresso'}</th>
                <th scope="col">{en ? 'Current' : 'Atual'}</th>
                <th scope="col">{guest ? 'Local' : 'Backup'}</th>
              </tr>
            </thead>
            <tbody>
              {!switched && rows.map(([key, label]) => (
                <tr key={key} className="border-t border-slate-200 dark:border-slate-700">
                  <th scope="row" className="py-1.5 text-left font-medium">{label}</th>
                  <td>{preview.current[key].toLocaleString(en ? 'en-US' : 'pt-BR')}</td>
                  <td className="font-bold">{preview.incoming[key].toLocaleString(en ? 'en-US' : 'pt-BR')}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {guest && !switched && (
            <label className="flex items-start gap-2">
              <input type="checkbox" data-testid="legacy-owner" className="mt-0.5 size-4 shrink-0 accent-indigo-600"
                checked={owner} disabled={pending} onChange={event => setOwner(event.target.checked)} />
              {en ? 'I confirm that this local progress belongs to me.' : 'Confirmo que este progresso local me pertence.'}
            </label>
          )}
          {!pending && (stale || error) && (
            <p role="alert" className="mt-3 text-xs text-red-700 dark:text-red-300">{messages[stale ? 'changed' : error!]}</p>
          )}
          <div className="mt-4 flex flex-col gap-2 sm:flex-row">
            <button type="button" data-testid="legacy-cancel" className={button} disabled={pending} onClick={cancel}>
              {en ? 'Cancel' : 'Cancelar'}
            </button>
            <button type="button" data-testid="legacy-confirm" disabled={!canConfirm} onClick={confirm}
              className="w-full rounded-lg bg-red-600 px-3 py-2 text-xs font-bold text-white hover:bg-red-700 disabled:opacity-50">
              {pending ? (en ? 'Saving…' : 'Salvando…') : guest
                ? (en ? 'Import and replace' : 'Importar e substituir')
                : (en ? 'Replace with backup' : 'Substituir pelo backup')}
            </button>
          </div>
        </DecisionDialog>
      )}
    </>
  )
}
