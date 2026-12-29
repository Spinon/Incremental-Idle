import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { setAutoFreeze } from 'immer'
import './index.css'
import SaveRecovery from './components/SaveRecovery'
import type { RecoveryReason } from './store/save'
import { NOVA } from './lib/nova'
import { SaveTabBusyError, tabLifetime } from './infrastructure/saveTabLock'

// Immer deep-freezes every new state by default; on the map store (thousands
// of grid/fog entries) that freeze walk dominates each set() and made the
// offline simulation crawl on large saves.
setAutoFreeze(false)

const root = createRoot(document.getElementById('root')!)

// Run effect cleanup while this document still holds its lock.
window.addEventListener('pagehide', event => {
  if (event.persisted) root.unmount()
}, { capture: true })
window.addEventListener('pageshow', event => {
  if (event.persisted) window.location.reload()
})

function BootstrapNotice({ busy }: { busy: boolean }) {
  // The language setting belongs to the save, which is still off limits.
  const pt = navigator.language.startsWith('pt')
  const message = busy
    ? (pt ? 'Este save está aberto em outra aba. Feche a outra aba e tente novamente.'
          : 'This save is open in another tab. Close the other tab and try again.')
    : (pt ? 'Não foi possível iniciar a sessão. Tente novamente.'
          : 'Could not start your session. Please try again.')
  return (
    <main lang={pt ? 'pt' : 'en'} className="flex min-h-dvh flex-col items-center justify-center gap-4 bg-gray-950 p-6 text-center text-gray-100">
      <p role="alert" className="max-w-sm">{message}</p>
      <button
        type="button"
        data-testid={busy ? 'save-tab-retry' : 'save-bootstrap-retry'}
        className="cursor-pointer rounded-md bg-indigo-600 px-4 py-2 font-medium hover:bg-indigo-500"
        onClick={() => window.location.reload()}
      >
        {pt ? 'Tentar novamente' : 'Try again'}
      </button>
    </main>
  )
}

async function start() {
  // The login, recovery and offline screens come up without the game; they need its look too.
  if (__UI_NOVA__ && NOVA) {
    document.documentElement.classList.add('nova', 'dark')
    await import('./nova/screens.css')
  }
  let session
  try {
    session = await import('./infrastructure/saveSession')
  } catch (error) {
    if (!tabLifetime.aborted) root.render(<BootstrapNotice busy={error instanceof SaveTabBusyError} />)
    return
  }
  if (tabLifetime.aborted) return
  const save = await import('./store/save')
  const { saveContext, selectSlot } = session
  const report = (reason: RecoveryReason) => {
    if (tabLifetime.aborted) return
    const perform = (action: () => void) => {
      try { action() } catch (error) {
        report(error instanceof DOMException && error.name === 'QuotaExceededError' ? 'quota' : 'storage')
      }
    }
    root.render(<SaveRecovery
      reason={reason}
      canRestore={reason === 'invalid' && save.canRestoreBackup()}
      onRestore={() => perform(save.restoreBackup)}
      onExport={() => perform(save.exportRecoveryCopy)}
      canLeaveSandbox={saveContext.slot !== 'default'}
      onLeaveSandbox={() => perform(() => selectSlot('default'))}
    />)
  }
  save.prepareLocalSave(report)
  if (tabLifetime.aborted || save.isSaveBlocked()) return
  // Login and guest selection reload into their own locked document. Do not
  // evaluate the simulation stores or their migrations on the login screen.
  if (!saveContext.userId && localStorage.getItem(session.LOCAL_PLAY_KEY) !== '1') {
    const { default: AuthGate } = await import('./components/AuthGate')
    if (tabLifetime.aborted) return
    save.finishHydration()
    if (!save.isSaveBlocked()) root.render(<StrictMode><AuthGate>{null}</AuthGate></StrictMode>)
    return
  }
  const { default: App, allStoresHydrated } = await import('./App')
  if (tabLifetime.aborted) return
  if (!allStoresHydrated()) return save.blockSave(new SyntaxError('Incomplete hydration'))
  save.finishHydration()
  if (!save.isSaveBlocked()) root.render(<StrictMode><App /></StrictMode>)
}

void start().catch(() => {
  if (!tabLifetime.aborted) root.render(<BootstrapNotice busy={false} />)
})
