import { lazy, Suspense, useEffect, useId, useLayoutEffect, useRef, useState, type FormEvent, type ReactNode } from 'react'
import { X } from 'lucide-react'
import DecisionDialog from '../components/DecisionDialog'
import TabBoundary from '../components/TabBoundary'
import { saveContext } from '../infrastructure/saveSession'
import { resetProgress, returnToCloudLogin } from '../lib/account'
import { selectLayout } from '../lib/nova'
import { availableSources } from '../modules/legacyImport/source'
import { cancelImport, confirmImport, previewImport, useCloudSaveStore } from '../store/cloudSaveStore'
import { useNotifStore } from '../store/notifStore'
import { LOCAL_PLAY_KEY } from '../store/save'
import { useSettingsStore } from '../store/settingsStore'
import { cloudText } from './cloudText'
import { useLight } from './light'
import './grimoire.css'
import './settings.css'

const LegacyImport = lazy(() => import('../components/LegacyImport'))
const SandboxControls = lazy(() => import('../components/SandboxControls'))
const DevBiomes = import.meta.env.DEV || import.meta.env.VITE_DEV_BIOMES ? lazy(() => import('../components/DevBiomes')) : null

function Choice<T>({ name, value, options, onChange }: { name: string; value: T; options: [T, string][]; onChange(value: T): void }) {
  return <>
    <span>{name}</span>
    <div className="ns-choice" role="group" aria-label={name}>
      {options.map(([id, label]) => <button key={label} type="button" aria-pressed={value === id} onClick={() => onChange(id)}>{label}</button>)}
    </div>
  </>
}

/** Settings and account, on the table while the fight goes on. */
export default function NovaSettings({ en }: { en: boolean }) {
  const { lang, setLang } = useSettingsStore()
  const [light, setLight] = useLight()
  const notices = useNotifStore(s => s.enabled)
  const setNotices = useNotifStore(s => s.setEnabled)
  const configured = useCloudSaveStore(s => s.configured)
  const user = useCloudSaveStore(s => s.user)
  const localPlay = localStorage.getItem(LOCAL_PLAY_KEY) === '1' && !user
  const [resetting, setResetting] = useState(false)
  const reset = useRef<HTMLButtonElement>(null)
  useEffect(() => cancelImport, [])

  return (
    <section className="ng ns">
      <header><h2>{en ? 'Settings' : 'Configurações'}</h2><small>v{__APP_VERSION__}</small></header>
      <div className="ns-options">
        <Choice name="Interface" value={true} onChange={selectLayout} options={[[false, en ? 'Classic' : 'Clássica'], [true, en ? 'New' : 'Nova']]} />
        <Choice name={en ? 'Theme' : 'Tema'} value={light} onChange={setLight} options={[['biome', en ? 'By biome' : 'Do bioma'], ['light', en ? 'Light' : 'Claro'], ['dark', en ? 'Dark' : 'Escuro']]} />
        <Choice name={en ? 'Language' : 'Idioma'} value={lang} onChange={setLang} options={[['pt', 'Português'], ['en', 'English']]} />
        <Choice name={en ? 'Notices' : 'Avisos'} value={notices} onChange={setNotices} options={[[true, en ? 'On' : 'Ativados'], [false, en ? 'Off' : 'Desativados']]} />
      </div>

      <h3>{en ? 'Account' : 'Conta'}</h3>
      {localPlay ? <>
        <Status light="off" title={en ? 'Playing locally' : 'Jogando localmente'}>
          {en ? 'Cloud save is paused until you sign in.' : 'O save na nuvem fica pausado até você entrar.'}</Status>
        <button type="button" className="ng-button" data-strong onClick={returnToCloudLogin}>{en ? 'Go to login' : 'Ir para o login'}</button>
      </> : !configured ? (
        <Status light="bad" title={en ? 'Cloud access unavailable' : 'Acesso à nuvem indisponível'}>
          {en ? 'Cloud save is not set up in this version of the game.' : 'O save na nuvem não está configurado nesta versão do jogo.'}</Status>
      ) : <Account en={en} />}

      {user && <TabBoundary isEn={en}><SandboxControls /></TabBoundary>}
      {DevBiomes && localPlay && <Suspense><DevBiomes /></Suspense>}

      {/* A sandbox never falls back to guest mode via reset. */}
      {saveContext.slot === 'default' && <>
        <h3>{en ? 'Danger zone' : 'Zona de risco'}</h3>
        <button ref={reset} type="button" className="ng-button" data-danger aria-haspopup="dialog" onClick={() => setResetting(true)}>
          {en ? 'Reset progress' : 'Resetar progresso'}</button>
      </>}
      {resetting && <Reset en={en} onCancel={() => {
        setResetting(false)
        requestAnimationFrame(() => reset.current?.focus())
      }} />}
    </section>
  )
}

function Status({ light, title, children }: { light: 'off' | 'good' | 'busy' | 'bad'; title: string; children: ReactNode }) {
  return <div className="ns-status"><i data-light={light} aria-hidden="true" /><div><b>{title}</b><p>{children}</p></div></div>
}

function Account({ en }: { en: boolean }) {
  const { user, status, remoteChecked, pendingRemote, message, error, clearMessage, chooseLocal, chooseRemote, pullRemoteSave, pushLocalSave, signOut } = useCloudSaveStore()
  const [changing, setChanging] = useState(false)
  const change = useRef<HTMLButtonElement>(null)
  const syncing = status === 'syncing', text = error ?? cloudText(message, en)
  const say = (pt: string, english: string) => en ? english : pt
  const wasChanging = useRef(false)
  useLayoutEffect(() => {
    if (wasChanging.current && !changing) change.current?.focus()
    wasChanging.current = changing
  }, [changing])

  return <>
    <Status light={error || pendingRemote ? 'bad' : syncing ? 'busy' : 'good'} title={user?.email ?? ''}>
      {syncing ? say('Sincronizando…', 'Syncing…') : say('Conectado', 'Connected')}</Status>
    {text && (
      <div role={error ? 'alert' : 'status'}>
        <button type="button" className="ns-message" data-bad={!!error} onClick={clearMessage}>
          <span>{text}</span><X size={20} aria-label={say('Fechar', 'Close')} /></button>
      </div>
    )}
    {pendingRemote && (
      <div className="ns-pending">
        <p>{say('Existe um save na nuvem. Manter local vai substituir esse save.', 'A cloud save is available. Keeping local will replace it.')}</p>
        <div className="ns-actions">
          <button type="button" className="ng-button" onClick={() => chooseLocal()}>{say('Manter local', 'Keep local')}</button>
          <button type="button" className="ng-button" data-strong onClick={() => chooseRemote()}>{say('Restaurar nuvem', 'Restore cloud')}</button>
        </div>
      </div>
    )}
    <div className="ns-actions">
      <button type="button" className="ng-button" data-strong disabled={syncing} onClick={() => pushLocalSave()}>{say('Salvar agora', 'Save now')}</button>
      <button type="button" className="ng-button" disabled={syncing} title={say('Atualizar status da nuvem', 'Refresh cloud status')}
        onClick={() => pullRemoteSave()}>{say('Atualizar', 'Refresh')}</button>
    </div>
    {changing && <Password en={en} onClose={() => setChanging(false)} />}
    <div className="ns-list">
      {user && user.id === saveContext.userId && saveContext.slot === 'default' && (
        <TabBoundary isEn={en}><LegacyImport lang={en ? 'en' : 'pt'} account={user.email || user.id} {...availableSources()}
          disabled={!remoteChecked || status !== 'signed-in' || !!pendingRemote}
          onPreview={previewImport} onCancel={cancelImport} onConfirm={confirmImport} /></TabBoundary>
      )}
      {!changing && <button ref={change} type="button" onClick={() => setChanging(true)}>{say('Alterar senha', 'Change password')}</button>}
      <button type="button" onClick={() => signOut()}>{say('Sair', 'Sign out')}
        <small>{say('O progresso local continua neste aparelho', 'Local progress stays on this device')}</small></button>
    </div>
  </>
}

function Password({ en, onClose }: { en: boolean; onClose(): void }) {
  const [next, setNext] = useState('')
  const [again, setAgain] = useState('')
  const [error, setError] = useState('')
  const say = (pt: string, english: string) => en ? english : pt

  async function save(event: FormEvent) {
    event.preventDefault()
    if (next.length < 6) return setError(say('A senha precisa ter pelo menos 6 caracteres.', 'Password must have at least 6 characters.'))
    if (next !== again) return setError(say('As senhas não conferem.', 'Passwords do not match.'))
    setError('')
    await useCloudSaveStore.getState().updatePassword(next)
    onClose()
  }

  return (
    <form className="ns-password" noValidate onSubmit={save}>
      <Secret en={en} label={say('Nova senha', 'New password')} value={next} onChange={setNext} focus />
      <Secret en={en} label={say('Confirmar senha', 'Confirm password')} value={again} onChange={setAgain} />
      {error && <p role="alert">{error}</p>}
      <div className="ns-actions">
        <button type="button" className="ng-button" onClick={onClose}>{say('Cancelar', 'Cancel')}</button>
        <button type="submit" className="ng-button" data-strong>{say('Alterar', 'Update')}</button>
      </div>
    </form>
  )
}

function Secret({ en, label, value, onChange, focus }: { en: boolean; label: string; value: string; onChange(value: string): void; focus?: boolean }) {
  const id = useId()
  const [seen, setSeen] = useState(false)
  return (
    <div className="ns-field">
      <label htmlFor={id}>{label}</label>
      <div>
        <input id={id} type={seen ? 'text' : 'password'} value={value} autoFocus={focus} autoComplete="new-password" onChange={event => onChange(event.target.value)} />
        <button type="button" aria-controls={id} aria-pressed={seen} onClick={() => setSeen(!seen)}>{seen ? (en ? 'Hide' : 'Ocultar') : en ? 'Show' : 'Mostrar'}</button>
      </div>
    </div>
  )
}

function Reset({ en, onCancel }: { en: boolean; onCancel(): void }) {
  const [typed, setTyped] = useState('')
  const sure = typed === 'RESTART'
  return (
    <DecisionDialog titleId="reset-title" descriptionId="reset-warning" onCancel={onCancel} className="nd-plaque">
      <h2 id="reset-title" tabIndex={-1}>{en ? 'Reset all progress' : 'Resetar todo o progresso'}</h2>
      <p id="reset-warning">{en ? 'This will permanently erase your hero, inventory, and map. It cannot be undone.'
        : 'Isso irá apagar permanentemente seu herói, inventário e mapa. Não pode ser desfeito.'}</p>
      <form onSubmit={event => { event.preventDefault(); if (sure) resetProgress() }}>
        <label>{en ? 'To confirm, type' : 'Para confirmar, digite'} <code>RESTART</code>
          <input id="reset-confirmation" type="text" placeholder="RESTART" autoComplete="off" autoCapitalize="none" spellCheck={false}
            value={typed} onChange={event => setTyped(event.target.value)} /></label>
        <div>
          <button type="button" onClick={onCancel}>{en ? 'Cancel' : 'Cancelar'}</button>
          <button type="submit" data-danger disabled={!sure}>{en ? 'Reset everything' : 'Resetar tudo'}</button>
        </div>
      </form>
    </DecisionDialog>
  )
}
