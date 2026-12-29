import { create } from 'zustand'

const key = 'incremental-idle-interface'

function initialLayout() {
  const query = new URLSearchParams(location.search).get('ui')
  if (query === 'classic' || query === 'nova') return query === 'nova'
  try {
    const saved = localStorage.getItem(key)
    if (saved === 'classic' || saved === 'nova') return saved === 'nova'
  } catch { /* Storage is optional for the layout. */ }
  return import.meta.env.VITE_UI === 'nova'
}

// The shell subscribes, while non-React consumers read the live module binding.
export let NOVA = __UI_NOVA__ && initialLayout()
export const useNova = create(() => NOVA)

export function selectLayout(next: boolean) {
  if (!__UI_NOVA__ || next === NOVA) return
  const layout = next ? 'nova' : 'classic'
  try { localStorage.setItem(key, layout) } catch { /* The URL still records the choice. */ }
  const url = new URL(location.href)
  url.searchParams.set('ui', layout)
  history.replaceState(history.state, '', url)
  NOVA = next
  useNova.setState(next, true)
}
