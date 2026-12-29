import { type FormEvent, type ReactNode, useEffect, useId, useState } from 'react'
import SettingsMenu from './SettingsMenu'
import { useCloudSaveStore } from '../store/cloudSaveStore'
import { useSettingsStore } from '../store/settingsStore'
import { LOCAL_PLAY_KEY } from '../store/save'
import { CloudOff, Eye, EyeOff, Gamepad2, KeyRound, LockKeyhole, LogIn, Mail, RotateCcw, X } from 'lucide-react'
import { NOVA } from '../lib/nova'
import { cloudText } from '../nova/cloudText'
import gateCrest from '../assets/gate-crest.svg'
import '../game-shell.css'
import './AuthGate.css'

const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

function validateEmail(email: string, isEn: boolean): string | null {
  if (!emailPattern.test(email)) return isEn ? 'Enter a valid email.' : 'Informe um e-mail válido.'
  return null
}

function validatePassword(password: string, isEn: boolean): string | null {
  if (password.length < 6) {
    return isEn ? 'Password must have at least 6 characters.' : 'A senha precisa ter pelo menos 6 caracteres.'
  }
  return null
}

function EntryScene({ children }: { children: ReactNode }) {
  return (
    <div className="ii-auth">
      <div className="ii-auth-art">
        <div className="ii-auth-sparks" aria-hidden="true">
          {Array.from({ length: 12 }, (_, i) => <i key={i} />)}
        </div>
        <div className="ii-auth-title" aria-label="Incremental Idle" role="img">
          <span>Incremental</span>{' '}
          <span><i />Idle<i /></span>
        </div>
      </div>
      <header className="ii-auth-tools"><SettingsMenu authOnly /></header>
      <main>
        <section className="ii-auth-panel">
          <div className="ii-auth-emblem" aria-hidden="true">
            <img src={gateCrest} width="152" height="68" alt="" />
          </div>
          {children}
        </section>
      </main>
      <small className="ii-auth-version">v{__APP_VERSION__}</small>
    </div>
  )
}

function PasswordField({ label, value, onChange, busy, current, isEn }: {
  label: string; value: string; onChange: (next: string) => void
  busy: boolean; current?: boolean; isEn: boolean
}) {
  const id = useId()
  const [visible, setVisible] = useState(false)
  const toggle = visible ? (isEn ? 'Hide password' : 'Ocultar senha') : (isEn ? 'Show password' : 'Mostrar senha')
  return (
    <div>
      <label htmlFor={id}>{label}</label>
      <div className="ii-auth-input">
        <LockKeyhole size={17} aria-hidden="true" />
        <input id={id} type={visible ? 'text' : 'password'} value={value}
          onChange={event => onChange(event.target.value)}
          autoComplete={current ? 'current-password' : 'new-password'} disabled={busy} />
        <button type="button" title={toggle} aria-label={toggle} aria-controls={id}
          disabled={busy} onClick={() => setVisible(!visible)}>
          {visible ? <EyeOff size={18} /> : <Eye size={18} />}
        </button>
      </div>
    </div>
  )
}

export default function AuthGate({ children }: { children: ReactNode }) {
  const cloudConfigured = useCloudSaveStore(s => s.configured)
  const cloudStatus = useCloudSaveStore(s => s.status)
  const authMode = useCloudSaveStore(s => s.authMode)
  const cloudUser = useCloudSaveStore(s => s.user)
  const recoveryEmailValue = useCloudSaveStore(s => s.recoveryEmail)
  const cloudMessage = useCloudSaveStore(s => s.message)
  const cloudError = useCloudSaveStore(s => s.error)
  const clearCloudMessage = useCloudSaveStore(s => s.clearMessage)
  const initCloudSave = useCloudSaveStore(s => s.init)
  const authRetry = useCloudSaveStore(s => s.authRetry)
  const retryAuth = useCloudSaveStore(s => s.retryAuth)
  const setAuthMode = useCloudSaveStore(s => s.setAuthMode)
  const requestPasswordRecovery = useCloudSaveStore(s => s.requestPasswordRecovery)
  const signInWithPassword = useCloudSaveStore(s => s.signInWithPassword)
  const signUpWithPassword = useCloudSaveStore(s => s.signUpWithPassword)
  const updatePassword = useCloudSaveStore(s => s.updatePassword)
  const verifyRecoveryOtp = useCloudSaveStore(s => s.verifyRecoveryOtp)
  const theme = useSettingsStore(s => s.theme)
  const lang = useSettingsStore(s => s.lang)
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [recoveryCode, setRecoveryCode] = useState('')
  const [localError, setLocalError] = useState<string | null>(null)
  const [localPlay] = useState(() => localStorage.getItem(LOCAL_PLAY_KEY) === '1')

  useEffect(() => {
    if (localPlay) return
    initCloudSave()
  }, [initCloudSave, localPlay])

  useEffect(() => {
    document.documentElement.classList.toggle('dark', theme === 'dark')
    document.documentElement.lang = lang === 'en' ? 'en' : 'pt-BR'
  }, [theme, lang])

  const busy = cloudStatus === 'loading' || cloudStatus === 'syncing'
  const mode = authMode
  const isEn = lang === 'en'
  const isSignUp = mode === 'sign-up'
  const isRecoveryRequest = mode === 'password-recovery-request'
  const isRecoveryVerify = mode === 'password-recovery-verify'
  const isPasswordReset = mode === 'password-reset'

  if ((cloudUser && !isPasswordReset) || localPlay) return <>{children}</>

  if (authRetry) {
    return (
      <EntryScene>
        <h1 role="alert">
          {authRetry === 'init'
            ? (isEn ? 'Could not verify your session.' : 'Não foi possível verificar sua sessão.')
            : (isEn ? 'Could not finish signing in.' : 'Não foi possível concluir o login.')}
        </h1>
        <button type="button" disabled={busy} onClick={() => void retryAuth()}
          className="ii-auth-primary">
          <RotateCcw size={18} />
          {isEn ? 'Try again' : 'Tentar novamente'}
        </button>
      </EntryScene>
    )
  }

  function clearSecrets() {
    setPassword('')
    setConfirmPassword('')
    setRecoveryCode('')
  }

  function switchMode(nextMode: typeof mode) {
    setLocalError(null)
    clearSecrets()
    setAuthMode(nextMode)
  }

  async function handleSubmit(event: FormEvent) {
    event.preventDefault()
    setLocalError(null)

    const cleanEmail = email.trim().toLowerCase()
    const recoveryEmail = (recoveryEmailValue || cleanEmail).trim().toLowerCase()
    const emailError = !isPasswordReset ? validateEmail(cleanEmail, isEn) : null
    if (emailError && mode !== 'password-recovery-verify') return setLocalError(emailError)

    if (mode === 'sign-in') {
      const passwordError = validatePassword(password, isEn)
      if (passwordError) return setLocalError(passwordError)
      await signInWithPassword(cleanEmail, password)
      setPassword('')
      return
    }

    if (mode === 'sign-up') {
      const passwordError = validatePassword(password, isEn)
      if (passwordError) return setLocalError(passwordError)
      if (password !== confirmPassword) {
        return setLocalError(isEn ? 'Passwords do not match.' : 'As senhas não conferem.')
      }
      await signUpWithPassword(cleanEmail, password)
      clearSecrets()
      return
    }

    if (mode === 'password-recovery-request') {
      await requestPasswordRecovery(cleanEmail)
      return
    }

    if (mode === 'password-recovery-verify') {
      const code = recoveryCode.replace(/\D/g, '')
      const recoveryEmailError = validateEmail(recoveryEmail, isEn)
      if (recoveryEmailError) return setLocalError(recoveryEmailError)
      if (!/^\d{6,8}$/.test(code)) {
        return setLocalError(isEn ? 'Enter the code received by email.' : 'Informe o código recebido por e-mail.')
      }
      await verifyRecoveryOtp(recoveryEmail, code)
      setRecoveryCode('')
      return
    }

    if (mode === 'password-reset') {
      const passwordError = validatePassword(password, isEn)
      if (passwordError) return setLocalError(passwordError)
      if (password !== confirmPassword) {
        return setLocalError(isEn ? 'Passwords do not match.' : 'As senhas não conferem.')
      }
      await updatePassword(password)
      clearSecrets()
    }
  }

  function handleLocalPlay() {
    localStorage.setItem(LOCAL_PLAY_KEY, '1')
    // Validate and hydrate the guest save in its own session.
    window.location.reload()
  }

  const heading = isSignUp ? (isEn ? 'Create account' : 'Criar conta')
    : isRecoveryRequest || isRecoveryVerify ? (isEn ? 'Recover password' : 'Recuperar senha')
    : isPasswordReset ? (isEn ? 'Change password' : 'Alterar senha')
    : (isEn ? 'Welcome back' : 'Boas-vindas')
  const hint = isSignUp ? (isEn ? 'Save your progress in the cloud.' : 'Salve seu progresso na nuvem.')
    : isRecoveryRequest ? (isEn ? 'Enter your account email to receive a code.' : 'Informe o e-mail da sua conta para receber um código.')
    : isRecoveryVerify ? (isEn ? 'Enter the code sent to your email.' : 'Digite o código enviado para o seu e-mail.')
    : isPasswordReset ? (isEn ? 'Choose a new password to continue.' : 'Escolha uma nova senha para continuar.')
    : (isEn ? 'Sign in to sync your progress.' : 'Entre para sincronizar seu progresso.')
  const submit = mode === 'sign-in' ? (isEn ? 'Sign in' : 'Entrar')
    : isRecoveryRequest ? (isEn ? 'Send code' : 'Enviar código')
    : isRecoveryVerify ? (isEn ? 'Confirm code' : 'Confirmar código')
    : isPasswordReset ? (isEn ? 'Update password' : 'Atualizar senha')
    : heading
  const message = localError ?? cloudError ?? (cloudConfigured ? __UI_NOVA__ && NOVA ? cloudText(cloudMessage, isEn) : cloudMessage : null)

  return (
    <EntryScene>
      <h1>{heading}</h1>
      <p className="ii-auth-hint">{hint}</p>
      <form onSubmit={handleSubmit} aria-busy={busy} key={mode}>
        {!cloudConfigured && (
          <p className="ii-auth-warning" role="status">
            <CloudOff size={18} />
            {isEn ? 'Cloud sign-in unavailable.' : 'Acesso à nuvem indisponível.'}
          </p>
        )}

        {!isPasswordReset && (
          <div>
            <label htmlFor="ii-email">E-mail</label>
            <div className="ii-auth-input">
              <Mail size={17} aria-hidden="true" />
              <input id="ii-email" type="email" value={email} autoComplete="email"
                onChange={event => setEmail(event.target.value)} disabled={busy || isRecoveryVerify} />
            </div>
          </div>
        )}

        {(mode === 'sign-in' || isSignUp || isPasswordReset) && (
          <PasswordField isEn={isEn} busy={busy} current={mode === 'sign-in'}
            label={isPasswordReset ? (isEn ? 'New password' : 'Nova senha') : (isEn ? 'Password' : 'Senha')}
            value={password} onChange={setPassword} />
        )}
        {(isSignUp || isPasswordReset) && (
          <PasswordField isEn={isEn} busy={busy} label={isEn ? 'Confirm password' : 'Confirmar senha'}
            value={confirmPassword} onChange={setConfirmPassword} />
        )}

        {isRecoveryVerify && (
          <div>
            <label htmlFor="ii-code">{isEn ? 'Code' : 'Código'}</label>
            <div className="ii-auth-input">
              <KeyRound size={17} aria-hidden="true" />
              <input id="ii-code" type="text" inputMode="numeric" autoComplete="one-time-code"
                value={recoveryCode} onChange={event => setRecoveryCode(event.target.value)} disabled={busy} />
            </div>
          </div>
        )}

        {mode === 'sign-in' && (
          <button type="button" className="ii-auth-forgot" onClick={() => switchMode('password-recovery-request')}>
            {isEn ? 'Forgot password?' : 'Esqueci a senha'}
          </button>
        )}

        {message && (
          <div role={localError || cloudError ? 'alert' : 'status'}>
            <button className="ii-auth-message" type="button"
              onClick={() => { setLocalError(null); clearCloudMessage() }}>
              {message}<X size={16} aria-hidden="true" />
            </button>
          </div>
        )}

        <button type="submit" className="ii-auth-primary" disabled={busy || !cloudConfigured}>
          <LogIn size={18} aria-hidden="true" />
          {busy ? (isEn ? 'Please wait...' : 'Aguarde...') : submit}
        </button>

        {!isPasswordReset && (
          <div className="ii-auth-links">
            {mode === 'sign-in' && (isEn ? 'New here? ' : 'Ainda não tem conta? ')}
            {isSignUp && (isEn ? 'Already have an account? ' : 'Já tem conta? ')}
            <button type="button" onClick={() => switchMode(mode === 'sign-in' ? 'sign-up' : 'sign-in')}>
              {isRecoveryRequest || isRecoveryVerify ? (isEn ? 'Back to sign in' : 'Voltar para o login')
                : isSignUp ? (isEn ? 'Sign in' : 'Entrar') : (isEn ? 'Create account' : 'Criar conta')}
            </button>
          </div>
        )}
      </form>
      <div className="ii-auth-divider">{isEn ? 'or' : 'ou'}</div>
      <button type="button" className="ii-auth-local" onClick={handleLocalPlay}>
        <Gamepad2 size={23} aria-hidden="true" />{isEn ? 'Play local' : 'Jogar local'}
      </button>
    </EntryScene>
  )
}
