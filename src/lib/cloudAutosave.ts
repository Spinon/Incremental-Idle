// Only the browser registers an uploader. Worker rewards have no cloud side effects.
let onCriticalSave: (() => void) | undefined

export function bindCriticalSave(handler: () => void) {
  onCriticalSave = handler
}

export function requestCriticalCloudSave() {
  onCriticalSave?.()
}
