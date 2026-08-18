import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createCloudSaveScheduler } from './cloudSaveScheduler'

interface TestCloudTarget {
  user: object | null
  pendingRemote: object | null
  remoteChecked: boolean
  status: string
  pushLocalSave: ReturnType<typeof vi.fn<(force?: boolean) => Promise<void>>>
}

const TEST_TIMING = {
  regularDelayMs: 20_000,
  regularMaxWaitMs: 30_000,
  criticalDelayMs: 2_500,
  retryMs: 1_500,
}

function setup(targetOverrides: Partial<TestCloudTarget> = {}) {
  const target: TestCloudTarget = {
    user: {},
    pendingRemote: null,
    remoteChecked: true,
    status: 'signed-in',
    pushLocalSave: vi.fn(async () => {}),
    ...targetOverrides,
  }
  const markLocalChanged = vi.fn()
  const scheduler = createCloudSaveScheduler({
    now: () => Date.now(),
    setTimer: (callback, delayMs) => window.setTimeout(callback, delayMs),
    clearTimer: (timer) => window.clearTimeout(timer),
    markLocalChanged,
    cloudDisabled: () => false,
    getTarget: () => target,
  }, TEST_TIMING)

  return { scheduler, target, markLocalChanged }
}

describe('cloud save scheduler', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-08-17T12:00:00.000Z'))
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it('flushes by maxWait while mutations continue every 200 ms', async () => {
    const { scheduler, target, markLocalChanged } = setup()

    for (let elapsed = 0; elapsed < 30_000; elapsed += 200) {
      scheduler.request('regular')
      await vi.advanceTimersByTimeAsync(200)
    }

    expect(target.pushLocalSave).toHaveBeenCalledTimes(1)
    expect(target.pushLocalSave).toHaveBeenCalledWith(false)
    expect(markLocalChanged).toHaveBeenCalledTimes(1)
  })

  it('does not let repeated critical events postpone the first deadline', async () => {
    const { scheduler, target } = setup()

    scheduler.request('critical')
    await vi.advanceTimersByTimeAsync(1_000)
    scheduler.request('critical')
    await vi.advanceTimersByTimeAsync(1_000)
    scheduler.request('critical')
    await vi.advanceTimersByTimeAsync(499)

    expect(target.pushLocalSave).not.toHaveBeenCalled()

    await vi.advanceTimersByTimeAsync(1)
    expect(target.pushLocalSave).toHaveBeenCalledTimes(1)
    expect(target.pushLocalSave).toHaveBeenCalledWith(true)
  })

  it('coalesces changes during a push into a later non-overlapping push', async () => {
    let finishFirstPush: (() => void) | undefined
    let activePushes = 0
    let maximumConcurrentPushes = 0
    const firstPush = new Promise<void>((resolve) => {
      finishFirstPush = resolve
    })
    const pushLocalSave = vi.fn(async () => {
      activePushes += 1
      maximumConcurrentPushes = Math.max(maximumConcurrentPushes, activePushes)
      if (pushLocalSave.mock.calls.length === 1) await firstPush
      activePushes -= 1
    })
    const { scheduler, target } = setup({ pushLocalSave })

    scheduler.request('critical')
    await vi.advanceTimersByTimeAsync(2_500)
    scheduler.request('critical')
    await vi.advanceTimersByTimeAsync(10_000)

    expect(target.pushLocalSave).toHaveBeenCalledTimes(1)

    finishFirstPush?.()
    await Promise.resolve()
    await vi.runOnlyPendingTimersAsync()

    expect(target.pushLocalSave).toHaveBeenCalledTimes(2)
    expect(maximumConcurrentPushes).toBe(1)
  })

  it('keeps a pending batch while cloud sync is temporarily busy', async () => {
    const { scheduler, target, markLocalChanged } = setup({ status: 'syncing' })

    scheduler.request('critical')
    await vi.advanceTimersByTimeAsync(1_500)
    expect(target.pushLocalSave).not.toHaveBeenCalled()

    target.status = 'signed-in'
    await vi.advanceTimersByTimeAsync(1_500)

    expect(target.pushLocalSave).toHaveBeenCalledTimes(1)
    expect(markLocalChanged).toHaveBeenCalledTimes(1)
  })

  it('preserves pending changes while gameplay sync is paused', async () => {
    const { scheduler, target } = setup()

    scheduler.request('regular')
    scheduler.setPaused(true)
    await vi.advanceTimersByTimeAsync(60_000)
    expect(target.pushLocalSave).not.toHaveBeenCalled()

    scheduler.setPaused(false)
    await vi.runOnlyPendingTimersAsync()

    expect(target.pushLocalSave).toHaveBeenCalledTimes(1)
  })
})
