import { randomBytes, randomUUID } from 'node:crypto'
import { createClient } from '@supabase/supabase-js'
import { createTestMailbox } from './mailpit.mjs'

const api = 'http://127.0.0.1:55421'
const email = `adm04-${randomUUID()}@example.invalid`
const password = () => `Aa1!${randomBytes(24).toString('hex')}`

// auth-js can log raw fetch errors. This standalone test emits only fixed labels.
console.error = console.warn = console.log = () => {}
let step = 'configuracao local'
const failures = []

function check(ok) {
  if (!ok) throw new Error()
}

function client(key) {
  return createClient(api, key, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    global: {
      fetch(url, options) {
        check(new URL(url).origin === api)
        return fetch(url, { ...options, redirect: 'error', signal: AbortSignal.timeout(10000) })
      },
    },
  }).auth
}

let admin, userId, mailbox
try {
  const { II_LOCAL_ANON_KEY: anon, II_LOCAL_SERVICE_KEY: service } = process.env
  check(anon && service && anon !== service)
  const auth = client(anon)
  admin = client(service).admin

  step = 'criacao da conta'
  const created = await admin.createUser({ email, password: password(), email_confirm: true })
  check(!created.error && created.data.user?.email === email)
  userId = created.data.user.id
  check(userId)

  step = 'envio do OTP'
  mailbox = createTestMailbox(email)
  const sent = await auth.signInWithOtp({ email, options: { shouldCreateUser: false } })
  check(!sent.error && !sent.data.session)

  step = 'recebimento no Mailpit'
  const token = await mailbox.readCode()

  step = 'rejeicao do OTP invalido'
  const wrong = (token[0] === '0' ? '1' : '0') + token.slice(1)
  const rejected = await auth.verifyOtp({ email, token: wrong, type: 'email' })
  check(rejected.error?.code === 'otp_expired' && !rejected.data.session)

  step = 'validacao do OTP'
  const verified = await auth.verifyOtp({ email, token, type: 'email' })
  check(!verified.error && verified.data.session?.user.id === userId)

  step = 'troca de senha'
  const newPassword = password()
  const updated = await auth.updateUser({ password: newPassword })
  check(!updated.error && updated.data.user?.id === userId)

  step = 'logout'
  check(!(await auth.signOut({ scope: 'local' })).error)
  const signedOut = await auth.getSession()
  check(!signedOut.error && signedOut.data.session === null)

  step = 'login com a nova senha'
  const login = await auth.signInWithPassword({ email, password: newPassword })
  check(!login.error && login.data.session?.user.id === userId)
  step = 'logout final'
  check(!(await auth.signOut({ scope: 'local' })).error)
} catch {
  failures.push(step)
} finally {
  if (mailbox) {
    try {
      await mailbox.cleanup()
    } catch {
      failures.push('limpeza do Mailpit')
    }
  }
  if (userId) {
    try {
      check(!(await admin.deleteUser(userId)).error)
    } catch {
      failures.push('limpeza da conta')
    }
  }
}

if (failures.length) {
  process.stderr.write(`ADM-04 OTP: falha em ${failures.join(', ')}.\n`)
  process.exitCode = 1
} else {
  process.stdout.write('ADM-04 OTP: OK\n')
}
