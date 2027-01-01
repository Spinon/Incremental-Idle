export const isSupabaseConfigured = true
export const supabaseRestConfig = null
const user = { id: localStorage.actor, user_metadata: { role: 'admin' } }
const accountEmail = 'test@example.invalid'
let session = user.id ? { user } : null
let authChanged
let sessionReads = 0

function signIn() {
  user.id = localStorage.actor = 'alice'
  session = { user }
  authChanged('SIGNED_IN', session)
  return { data: { session, user }, error: null }
}

export const supabase = {
  async rpc(name, params) {
    if (localStorage.networkDown) {
      localStorage.failedRequests = String(Number(localStorage.failedRequests ?? 0) + 1)
      return { data: null, error: new Error('Network unavailable') }
    }
    if (name === 'cloud_session_clock') return { data: Date.now(), error: null }
    const { p_slot: slot, p_action: action, p_revision, p_generation } = params
    const key = `mock:${user.id}:${slot}`
    const row = JSON.parse(localStorage.getItem(key))
    const allowed = ['tester', 'admin'].includes(localStorage.role) && /^sandbox-[123]$/.test(slot)
    if (name === 'authorize_sandbox_tool') {
      return { data: allowed && !!row && (row.sandbox_generation ?? null) === p_generation && !window.denyAudit }
    }
    if (name !== 'manage_sandbox') throw new Error('Unknown RPC')
    if (!allowed) return { data: 'denied' }
    if (['recreate', 'discard'].includes(action)) {
      if (!row) return { data: 'empty' }
      if (row.updated_at !== p_revision) return { data: 'changed' }
      if (row.metadata.activeClientSessionId &&
          Date.parse(row.metadata.activeClientHeartbeatAt) > Date.now() - 120000) return { data: 'busy' }
      if (action === 'discard') {
        localStorage.removeItem(key)
        return { data: 'ok' }
      }
    } else if (row) return { data: 'occupied' }
    const main = JSON.parse(localStorage.getItem(`mock:${user.id}:default`))
    const body = action === 'create' ? { schemaVersion: 2, entries: {} } : main.save_data
    const stamp = new Date().toISOString()
    const id = crypto.randomUUID()
    localStorage[key] = JSON.stringify({
      user_id: user.id, slot_key: slot, sandbox_generation: crypto.randomUUID(),
      save_data: { ...body, localSaveId: id, capturedAt: stamp, lastActiveAt: Date.now() },
      local_save_id: id, local_updated_at: stamp, updated_at: stamp, save_schema_version: body.schemaVersion,
      metadata: { source: action },
    })
    return { data: 'ok' }
  },
  auth: {
    async getSession() {
      sessionReads++
      return (await window.beforeGetSession?.(sessionReads)) || { data: { session } }
    },
    onAuthStateChange(fn) {
      window.authListeners = (window.authListeners ?? 0) + 1
      authChanged = fn
    },
    async signInWithPassword({ email, password }) {
      if (email !== accountEmail || password !== (localStorage.mockPassword ?? 'synthetic')) {
        return { error: new Error('Invalid login credentials') }
      }
      return signIn()
    },
    async updateUser({ password }) {
      if (!session || !password) return { error: new Error('Missing session or password') }
      if (window.failNextPasswordUpdate) {
        delete window.failNextPasswordUpdate
        return { error: new Error('Temporary password update failure') }
      }
      localStorage.mockPassword = password
      authChanged('USER_UPDATED', session)
      return { data: { user }, error: null }
    },
    async signOut({ scope }) {
      if (scope === 'local') {
        if (window.beforeLocalSignOut) await window.beforeLocalSignOut()
        localStorage.signedOut = '1'
        localStorage.removeItem('actor')
        session = null
        authChanged('SIGNED_OUT', null)
      }
      return {}
    },
  },
  channel: () => ({ on() { return this }, subscribe() { return this } }),
  removeChannel() {},
  from(table) {
    localStorage.cloudRequests = String(Number(localStorage.cloudRequests ?? 0) + 1)
    const filters = {}
    let insert, patch, leaseFilter
    return {
      eq(key, value) { filters[key] = value; return this },
      is(key, value) { filters[key] = value; return this },
      or(value) { leaseFilter = value; return this },
      select() { return this },
      update(value) { patch = value; return this },
      insert(value) { insert = value; return this },
      single() { return this.then(result => ({ ...result, data: result.data?.[0] })) },
      maybeSingle() { return this.single() },
      then(resolve) {
        if (table === 'game_roles') return resolve({ data: [{ role: localStorage.role }] })
        if (localStorage.networkDown) {
          localStorage.failedRequests = String(Number(localStorage.failedRequests ?? 0) + 1)
          return resolve({ error: new Error('Network unavailable') })
        }
        const slot = insert?.slot_key ?? filters.slot_key
        if ((insert?.user_id ?? filters.user_id) !== user.id || !slot) throw Error('Unscoped cloud request')
        const key = `mock:${user.id}:${slot}`
        if (insert) window.beforeCloudInsert?.(key, insert)
        const row = JSON.parse(localStorage.getItem(key))
        if (row && patch) {
          for (const field of ['local_save_id', 'local_updated_at', 'updated_at']) {
            if (field in filters && row[field] !== filters[field]) return resolve({ data: [] })
          }
          const owner = row.metadata?.activeClientSessionId
          const heartbeat = row.metadata?.activeClientHeartbeatAt
          const release = filters['metadata->>activeClientSessionId']
          if (release && release !== owner) return resolve({ data: [] })
          if (leaseFilter && owner && heartbeat) {
            const expired = leaseFilter.match(/activeClientHeartbeatAt\.(lt|lte)\."([^"]+)"/)
            if (!expired) throw Error('Unexpected lease filter')
            const fresh = expired[1] === 'lte' ? heartbeat > expired[2] : heartbeat >= expired[2]
            if (fresh && !leaseFilter.includes('activeClientSessionId.eq.' + JSON.stringify(owner))) {
              return resolve({ data: [] })
            }
          }
        }
        if (patch?.save_data || insert) {
          localStorage.uploads = String(Number(localStorage.uploads ?? 0) + 1)
        }
        if (insert && row) return resolve({ error: { code: '23505' } })
        if (!insert && !row) return resolve({ data: [] })
        if (!insert && !patch) return resolve({ data: [row] })
        const next = { ...(insert ?? row), ...patch, updated_at: new Date().toISOString() }
        if (patch || insert) localStorage.setItem(key, JSON.stringify(next))
        if (patch?.save_data && window.loseSaveResponse) {
          window.loseSaveResponse = false
          return resolve({ error: new Error('Lost response') })
        }
        return resolve({ data: [next] })
      },
    }
  },
}

export function createRecoveryAuth() {
  let pendingEmail
  let verified = false
  return {
    async signInWithOtp({ email, options }) {
      if (email !== accountEmail || options?.shouldCreateUser !== false) {
        return { error: new Error('Unexpected recovery request') }
      }
      pendingEmail = email
      return { data: { session: null, user: null }, error: null }
    },
    async verifyOtp({ email, token, type }) {
      if (!pendingEmail || email !== pendingEmail || type !== 'email' || token !== '123456') {
        return { error: new Error('Invalid recovery code') }
      }
      verified = true
      pendingEmail = undefined
      return { data: { session: { user: { id: 'alice' } } }, error: null }
    },
    async updateUser({ password }) {
      if (!verified) return { error: new Error('Missing recovery session') }
      if (window.failNextPasswordUpdate) {
        delete window.failNextPasswordUpdate
        return { error: new Error('Temporary password update failure') }
      }
      localStorage.mockPassword = password
      return {}
    },
    async signOut({ scope }) {
      if (!verified || scope !== 'local') throw new Error('Wrong recovery session')
      if (window.beforeLocalSignOut) await window.beforeLocalSignOut()
      localStorage.signedOut = '1'
      verified = false
      return {}
    },
  }
}
