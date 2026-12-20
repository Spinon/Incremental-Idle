import { Component, Suspense, type ReactNode } from 'react'

type Props = { children: ReactNode; isEn: boolean }

// Keep navigation and the running session alive if an old deployment's chunk is gone.
export default class TabBoundary extends Component<Props> {
  state = { failed: false }

  static getDerivedStateFromError() {
    return { failed: true }
  }

  render() {
    const { isEn, children } = this.props
    if (this.state.failed) {
      return <div role="alert" className="py-8 text-center">
        <p>{isEn ? 'Could not open this tab.' : 'Não foi possível abrir esta aba.'}</p>
        <button type="button" className="mt-3 underline" onClick={() => window.location.reload()}>
          {isEn ? 'Reload' : 'Recarregar'}
        </button>
      </div>
    }
    return <Suspense fallback={<p role="status" className="py-8 text-center">
      {isEn ? 'Loading...' : 'Carregando...'}
    </p>}>{children}</Suspense>
  }
}
