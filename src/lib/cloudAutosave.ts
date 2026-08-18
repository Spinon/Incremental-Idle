import { requestCloudSave } from './cloudSaveScheduler'

export function requestCriticalCloudSave() {
  requestCloudSave('critical')
}
