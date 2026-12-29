import { useCloudSaveStore } from '../store/cloudSaveStore'
import { LOCAL_PLAY_KEY, resetLocalGameStorage } from '../store/save'

export function resetProgress() {
  const { user, signOut } = useCloudSaveStore.getState()
  const keepLocalPlay = localStorage.getItem(LOCAL_PLAY_KEY) === '1' || !!user

  // Fire the cloud sign-out WITHOUT awaiting. Awaiting it (network round-trips
  // for the lock release + auth sign-out) yields control back to the event
  // loop, letting the running game loop re-persist the OLD in-memory state
  // over the fresh save we write below — which is why reset only worked from
  // local-play mode. The session lock lease covers a missed release.
  if (user) void signOut()

  // Clear only this profile's local data, not other accounts or slots.
  resetLocalGameStorage({ keepLocalPlay })

  // Synchronous from here to reload: no await means the game loop cannot
  // fire a persist tick that would clobber the fresh save written above.
  window.location.reload()
}

export function returnToCloudLogin() {
  localStorage.removeItem(LOCAL_PLAY_KEY)
  window.location.reload()
}
