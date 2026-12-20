import { useId, useLayoutEffect, useRef, useState } from 'react'
import DecisionDialog from './DecisionDialog'
import { SANDBOX_SLOTS, type SandboxSlot } from '../core/saveContext'
import { saveContext } from '../infrastructure/saveSession'
import { execute, prepareReplacement, tools, type SandboxAction } from '../modules/sandbox/commands'
import { useSettingsStore } from '../store/settingsStore'

const messages = {
  denied: { pt: 'Acesso indisponível. Verifique a conexão e a permissão.', en: 'Check your connection and permissions.' },
  busy: { pt: 'Aguarde a sincronização do save.', en: 'Wait for save synchronization.' },
  occupied: { pt: 'Slot ocupado. Escolha outro para copiar.', en: 'Slot occupied. Choose another to copy.' },
  done: { pt: 'Recurso adicionado.', en: 'Resource added.' },
  empty: { pt: 'O sandbox está vazio. Escolha um slot ocupado.', en: 'This sandbox is empty. Choose an occupied slot.' },
  inUse: { pt: 'Slot em uso ou sincronização em andamento. Tente novamente.', en: 'Slot in use or sync in progress. Try again.' },
  changed: { pt: 'O sandbox mudou. Abra a ação novamente para confirmar.', en: 'The sandbox changed. Open the action again to confirm.' },
  discarded: { pt: 'Sandbox descartado.', en: 'Sandbox discarded.' },
  recreated: { pt: 'Sandbox recriado a partir do principal.', en: 'Sandbox recreated from your main save.' },
  failed: { pt: 'Não foi possível verificar o resultado. Confira o slot antes de tentar novamente.', en: 'Could not verify the result. Check the slot before trying again.' },
}

const actions = {
  discard: { pt: 'Descartar sandbox', en: 'Discard sandbox' },
  recreate: { pt: 'Recriar do principal', en: 'Recreate from main save' },
}

type Replacement = { kind: keyof typeof actions; slot: SandboxSlot } & (
  | { phase: 'checking' | 'sending' }
  | { phase: 'ready'; revision: string }
)
type Operation = Replacement | 'running' | null

function slotName(slot: SandboxSlot) {
  return `Sandbox ${SANDBOX_SLOTS.indexOf(slot) + 1}`
}

export default function SandboxControls() {
  const lang = useSettingsStore(s => s.lang)
  const [target, setTarget] = useState<SandboxSlot>('sandbox-1')
  const [operation, setOperation] = useState<Operation>(null)
  const active = useRef<Operation>(null)
  const [confirmation, setConfirmation] = useState('')
  const [message, setMessage] = useState<keyof typeof messages | null>(null)
  const input = useRef<HTMLInputElement>(null)
  const trigger = useRef<HTMLButtonElement | null>(null)
  const id = useId()
  const pending = operation === 'running' ? null : operation
  const open = !!pending
  const ready = pending?.phase === 'ready'
  const sending = pending?.phase === 'sending'

  useLayoutEffect(() => {
    if (!open) {
      trigger.current?.focus()
      trigger.current = null
    }
  }, [open])

  useLayoutEffect(() => {
    if (ready) input.current?.focus()
  }, [ready])

  const { role, slot } = saveContext
  if (role === 'player') return null
  const en = lang === 'en'
  const button = 'rounded border border-slate-400 p-2 text-xs font-semibold disabled:opacity-50'

  // Lock before React renders; a cancelled lookup must not unlock a newer request.
  function transition(next: Operation) {
    active.current = next
    setOperation(next)
  }

  function isActive(request: Replacement | null) {
    return active.current === request
  }

  function finish(result: keyof typeof messages | null) {
    transition(null)
    setConfirmation('')
    setMessage(result)
  }

  async function prepare(kind: keyof typeof actions, source: HTMLButtonElement) {
    if (!isActive(null) || slot !== 'default') return
    const request: Replacement = { kind, slot: target, phase: 'checking' }
    transition(request)
    trigger.current = source
    setMessage(null)
    try {
      const result = await prepareReplacement(request.slot)
      if (!isActive(request)) return
      if (typeof result === 'string') {
        finish(result === 'busy' ? 'inUse' : result)
        return
      }
      transition({ ...request, phase: 'ready', revision: result.revision })
    } catch {
      if (isActive(request)) finish('denied')
    }
  }

  function cancel() {
    if (pending && isActive(pending) && !sending) finish(null)
  }

  function confirm() {
    if (pending?.phase !== 'ready' || confirmation !== pending.slot) return
    const { kind, slot, revision } = pending
    void run({ kind, slot, revision, confirmation }, pending)
  }

  async function run(action: SandboxAction, request: Replacement | null = null) {
    if (!isActive(request)) return
    transition(request ? { kind: request.kind, slot: request.slot, phase: 'sending' } : 'running')
    setMessage(null)
    try {
      const outcome = await execute(action)
      if (request && outcome === 'busy') finish('inUse')
      else if (outcome) finish(outcome)
      else finish(request?.kind === 'recreate' ? 'recreated' : null)
    } catch {
      finish(request ? 'failed' : 'denied')
    }
  }

  return <>
    <fieldset disabled={!!operation} className="flex flex-col gap-2 text-slate-800 dark:text-slate-100">
      <legend className="text-sm font-bold mb-2">Sandbox · {role}</legend>
      {slot === 'default' ? <>
        <select className={button + ' dark:bg-slate-900'} aria-label="Sandbox"
          value={target} onChange={e => {
            if (!isActive(null)) return
            setTarget(e.target.value as SandboxSlot)
            setMessage(null)
          }}>
          {SANDBOX_SLOTS.map(id => <option key={id} value={id}>{slotName(id)}</option>)}
        </select>
        <button className={button} onClick={() => run({ kind: 'switch', slot: target })}>
          {en ? 'Open sandbox' : 'Abrir sandbox'}
        </button>
        <button className={button} onClick={() => run({ kind: 'clone', slot: target })}>
          {en ? 'Copy main save to empty sandbox' : 'Copiar save principal para sandbox vazio'}
        </button>
        {(['discard', 'recreate'] as const).map(kind =>
          <button key={kind} type="button" data-testid={`sandbox-${kind}`} aria-haspopup="dialog"
            className={button + ' min-h-11 text-red-700 dark:text-red-300'}
            onClick={event => prepare(kind, event.currentTarget)}>
            {actions[kind][lang]}
          </button>)}
      </> : <>
        <button className={button} onClick={() => run({ kind: 'switch', slot: 'default' })}>
          {en ? 'Return to main save' : 'Voltar ao save principal'}
        </button>
        {(Object.keys(tools) as (keyof typeof tools)[]).map(id =>
          <button className={button} key={id} onClick={() => run({ kind: 'tool', id })}>
            {tools[id][lang]}
          </button>)}
      </>}
      <span role="status" className="text-xs">{message && messages[message][lang]}</span>
    </fieldset>
    {pending && (
      <DecisionDialog titleId={id} descriptionId={id + '-warning'} onCancel={sending ? undefined : cancel}
        className="m-auto w-[calc(100%-2rem)] max-w-md max-h-[90dvh] overflow-y-auto overscroll-contain rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-4 text-left text-sm text-slate-800 dark:text-slate-100 shadow-2xl backdrop:bg-black/60">
        <h2 id={id} tabIndex={-1} className="text-lg font-bold">{actions[pending.kind][lang]}</h2>
        <div id={id + '-warning'} className="my-3 space-y-2">
          <p><strong>{slotName(pending.slot)}</strong> (<code>{pending.slot}</code>)</p>
          <p className="text-red-700 dark:text-red-300">
            {pending.kind === 'discard'
              ? en
                ? 'This deletes the slot and all its progress. This cannot be undone.'
                : 'O slot e todo o seu progresso serão apagados. Não é possível desfazer.'
              : en
                ? 'A copy of your main save will replace all progress in this slot. This cannot be undone.'
                : 'Uma cópia do seu save principal substituirá todo o progresso deste slot. Não é possível desfazer.'}
          </p>
        </div>
        <form onSubmit={event => { event.preventDefault(); confirm() }}>
          <label className="block">
            {en ? 'Type the exact ID to confirm: ' : 'Digite o ID exato para confirmar: '}<code>{pending.slot}</code>
            <input ref={input} data-testid="sandbox-confirmation" type="text" required disabled={!ready}
              autoComplete="off" autoCapitalize="none" autoCorrect="off" spellCheck={false}
              value={confirmation} onChange={event => setConfirmation(event.target.value)}
              className="mt-1 block w-full rounded border border-slate-400 bg-transparent p-2 font-mono text-base" />
          </label>
          <p role="status" className="mt-2 text-xs">
            {pending.phase === 'checking' && (en ? 'Checking slot…' : 'Verificando slot…')}
            {sending && (en ? 'Saving…' : 'Salvando…')}
          </p>
          <div className="mt-3 flex flex-col gap-2 sm:flex-row">
            <button type="button" data-testid="sandbox-cancel" className={button + ' min-h-11 w-full'}
              disabled={sending} onClick={cancel}>
              {en ? 'Cancel' : 'Cancelar'}
            </button>
            <button type="submit" data-testid="sandbox-confirm" disabled={!ready || confirmation !== pending.slot}
              className="min-h-11 w-full rounded bg-red-700 p-2 text-sm font-semibold text-white hover:bg-red-800 disabled:opacity-50">
              {actions[pending.kind][lang]}
            </button>
          </div>
        </form>
      </DecisionDialog>
    )}
  </>
}
