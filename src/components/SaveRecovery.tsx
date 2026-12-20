import { useRef, useState } from 'react'

type SaveRecoveryProps = {
  reason: 'invalid' | 'future' | 'quota' | 'storage'
  canRestore: boolean
  onRestore: () => void
  onExport: () => void
  canLeaveSandbox: boolean
  onLeaveSandbox: () => void
}

const messages = {
  pt: {
    invalid: 'Não foi possível validar o progresso salvo. Os dados podem estar incompletos ou danificados.',
    future: 'Este save foi criado em uma versão mais recente do jogo. Atualize o jogo antes de tentar novamente.',
    quota: 'Não há espaço suficiente para salvar o progresso. Libere espaço sem apagar os dados deste site.',
    storage: 'Não foi possível acessar o armazenamento local. Verifique se o navegador permite que este site armazene dados.',
  },
  en: {
    invalid: 'Could not verify your saved progress. The data may be incomplete or damaged.',
    future: 'This save was created in a newer version of the game. Update the game before trying again.',
    quota: 'There is not enough space to save your progress. Free up space without clearing this site’s data.',
    storage: 'Could not access local storage. Check that your browser allows this site to store data.',
  },
}

const button = 'min-h-11 w-full cursor-pointer rounded-md px-4 py-2 font-medium focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white'
const secondary = `${button} bg-gray-800 hover:bg-gray-700`

function RestoreBackup({ pt, onRestore }: { pt: boolean; onRestore: () => void }) {
  const [confirming, setConfirming] = useState(false)
  const trigger = useRef<HTMLButtonElement>(null)

  function cancel() {
    setConfirming(false)
    trigger.current?.focus()
  }

  return (
    <div onKeyDown={event => {
      if (confirming && event.key === 'Escape') cancel()
    }}>
      <button
        ref={trigger}
        type="button"
        data-testid="restore-save-backup"
        className={secondary}
        aria-expanded={confirming}
        onClick={() => setConfirming(!confirming)}
      >
        {pt ? 'Voltar ao backup' : 'Restore backup'}
      </button>
      {confirming && (
        <div role="group" aria-labelledby="restore-warning" className="mt-3 flex flex-col gap-3">
          <p id="restore-warning" className="text-amber-200">
            {pt
              ? 'Restaurar o backup substituirá o save local atual. Você pode perder o progresso feito depois do backup. Baixe uma cópia local antes de continuar.'
              : 'Restoring the backup will replace your current local save. You may lose progress made since the backup. Download a local copy before continuing.'}
          </p>
          <button type="button" autoFocus className={secondary} onClick={cancel}>
            {pt ? 'Cancelar' : 'Cancel'}
          </button>
          <button
            type="button"
            data-testid="confirm-save-restore"
            className={`${button} bg-amber-300 text-gray-950 hover:bg-amber-200`}
            onClick={() => {
              cancel()
              onRestore()
            }}
          >
            {pt ? 'Confirmar restauração do backup' : 'Confirm backup restore'}
          </button>
        </div>
      )}
    </div>
  )
}

export default function SaveRecovery(props: SaveRecoveryProps) {
  const pt = navigator.language.startsWith('pt')
  const lang = pt ? 'pt' : 'en'

  return (
    <main
      lang={lang}
      data-testid="save-recovery"
      className="flex min-h-dvh flex-col items-center justify-center gap-4 bg-gray-950 p-6 text-center text-gray-100"
    >
      <h1 className="text-xl font-semibold">{pt ? 'Recuperar progresso' : 'Recover progress'}</h1>
      <p role="alert" className="max-w-sm">{messages[lang][props.reason]}</p>
      <p className="max-w-sm text-gray-300">
        {pt ? 'O jogo e o envio para a nuvem estão pausados.' : 'The game and cloud uploads are paused.'}
      </p>
      <div className="flex w-full max-w-sm flex-col gap-3">
        <button
          type="button"
          className={`${button} bg-indigo-600 hover:bg-indigo-500`}
          onClick={() => window.location.reload()}
        >
          {pt ? 'Tentar novamente' : 'Try again'}
        </button>
        <button type="button" className={secondary} onClick={props.onExport}>
          {pt ? 'Baixar cópia local para recuperação' : 'Download a local recovery copy'}
        </button>
        {props.canRestore && <RestoreBackup key={props.reason} pt={pt} onRestore={props.onRestore} />}
        {props.canLeaveSandbox && (
          <button type="button" className={secondary} onClick={props.onLeaveSandbox}>
            {pt ? 'Voltar ao save principal' : 'Return to main save'}
          </button>
        )}
      </div>
    </main>
  )
}
