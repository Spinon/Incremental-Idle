import { beforeEach, describe, expect, it, vi } from 'vitest'

const { supabaseMock } = vi.hoisted(() => ({
  supabaseMock: {
    auth: {
      getSession: vi.fn(),
      onAuthStateChange: vi.fn(),
      signInWithPassword: vi.fn(),
      signOut: vi.fn(),
    },
    channel: vi.fn(),
    from: vi.fn(),
    removeChannel: vi.fn(),
  },
}))

vi.mock('../lib/supabase', () => ({
  getSupabaseEmailRedirectTo: () => 'http://localhost/',
  isSupabaseConfigured: true,
  supabase: supabaseMock,
  supabaseRestConfig: null,
}))

function queryResultBuilder(result: unknown) {
  const builder = {
    eq: vi.fn(),
    maybeSingle: vi.fn(),
    or: vi.fn(),
    select: vi.fn(),
    then: (resolve: (value: unknown) => unknown) => Promise.resolve(result).then(resolve),
    update: vi.fn(),
    insert: vi.fn(),
    single: vi.fn(),
  }
  builder.eq.mockReturnValue(builder)
  builder.select.mockReturnValue(builder)
  builder.update.mockReturnValue(builder)
  builder.insert.mockReturnValue(builder)
  builder.or.mockReturnValue(builder)
  builder.maybeSingle.mockResolvedValue(result)
  builder.single.mockResolvedValue(result)
  return builder
}

describe('cloud save session safety', () => {
  beforeEach(() => {
    vi.resetModules()
    vi.clearAllMocks()
    localStorage.clear()
    sessionStorage.clear()
    supabaseMock.auth.onAuthStateChange.mockReturnValue({ data: { subscription: { unsubscribe: vi.fn() } } })
    supabaseMock.auth.signOut.mockResolvedValue({ error: null })
  })

  it('retries initialization after a transient getSession failure', async () => {
    supabaseMock.auth.getSession
      .mockResolvedValueOnce({ data: { session: null }, error: { message: 'temporarily offline' } })
      .mockResolvedValueOnce({ data: { session: null }, error: null })

    const { useCloudSaveStore } = await import('./cloudSaveStore')

    await useCloudSaveStore.getState().init()
    expect(useCloudSaveStore.getState().status).toBe('error')

    await useCloudSaveStore.getState().init()
    expect(supabaseMock.auth.getSession).toHaveBeenCalledTimes(2)
    expect(useCloudSaveStore.getState().status).toBe('signed-out')
  })

  it('releases a session lock only while the row is still owned by this client', async () => {
    const clientSessionId = 'client-session-under-test'
    sessionStorage.setItem('incremental-idle-cloud-client-session-id', clientSessionId)

    const existingRow = {
      user_id: 'user-1',
      slot_key: 'main',
      metadata: {
        activeClientSessionId: clientSessionId,
        activeClientHeartbeatAt: new Date().toISOString(),
      },
    }
    const fetchBuilder = queryResultBuilder({ data: existingRow, error: null })
    const updateBuilder = queryResultBuilder({ data: null, error: null })
    supabaseMock.from
      .mockReturnValueOnce(fetchBuilder)
      .mockReturnValueOnce(updateBuilder)

    const { useCloudSaveStore } = await import('./cloudSaveStore')
    useCloudSaveStore.setState({ user: { id: 'user-1' } as never })

    await useCloudSaveStore.getState().signOut()

    expect(updateBuilder.eq).toHaveBeenCalledWith(
      'metadata->>activeClientSessionId',
      clientSessionId,
    )
  })

  it('does not overwrite a row created concurrently by another active client', async () => {
    supabaseMock.auth.signInWithPassword.mockResolvedValue({
      data: { session: { user: { id: 'user-1' } } },
      error: null,
    })

    const missingRowBuilder = queryResultBuilder({ data: null, error: null })
    const duplicateInsertBuilder = queryResultBuilder({ data: null, error: { code: '23505' } })
    const racedRowBuilder = queryResultBuilder({
      data: {
        user_id: 'user-1',
        slot_key: 'main',
        metadata: {
          activeClientSessionId: 'other-client',
          activeClientHeartbeatAt: new Date().toISOString(),
        },
      },
      error: null,
    })
    const rejectedLockBuilder = queryResultBuilder({ data: [], error: null })
    rejectedLockBuilder.select.mockResolvedValue({ data: [], error: null })

    supabaseMock.from
      .mockReturnValueOnce(missingRowBuilder)
      .mockReturnValueOnce(duplicateInsertBuilder)
      .mockReturnValueOnce(racedRowBuilder)
      .mockReturnValueOnce(rejectedLockBuilder)

    const { useCloudSaveStore } = await import('./cloudSaveStore')
    await useCloudSaveStore.getState().signInWithPassword('player@example.com', 'password')

    expect(duplicateInsertBuilder.insert).toHaveBeenCalledOnce()
    expect(useCloudSaveStore.getState().status).toBe('error')
    expect(useCloudSaveStore.getState().error).toBe('This account is active in another browser or device.')
  })

  it('switches local account slots before any cloud row can be created', async () => {
    vi.useFakeTimers()
    try {
      localStorage.setItem('incremental-idle-cloud-local-owner-id', 'user-a')
      localStorage.setItem('incremental-idle-hero', 'hero-a')
      supabaseMock.auth.signInWithPassword.mockResolvedValue({
        data: { session: { user: { id: 'user-b' } } },
        error: null,
      })

      const { useCloudSaveStore } = await import('./cloudSaveStore')
      await useCloudSaveStore.getState().signInWithPassword('player-b@example.com', 'password')

      expect(supabaseMock.from).not.toHaveBeenCalled()
      expect(localStorage.getItem('incremental-idle-cloud-local-owner-id')).toBe('user-b')
      expect(localStorage.getItem('incremental-idle-hero')).toBeNull()
      expect(useCloudSaveStore.getState().user).toBeNull()
      expect(useCloudSaveStore.getState().status).toBe('loading')
    } finally {
      vi.clearAllTimers()
      vi.useRealTimers()
    }
  })
})
