import { Component, Suspense, type ReactNode } from 'react'
import { NOVA } from '../lib/nova'

type Props = { children: ReactNode; isEn: boolean; errorMessage?: string }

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
        <p>{this.props.errorMessage ?? (isEn ? 'Could not open this tab.' : 'Não foi possível abrir esta aba.')}</p>
        {__UI_NOVA__ && NOVA && <p>{isEn ? 'The fight goes on. Reload to try again.' : 'A luta continua. Recarregue para tentar de novo.'}</p>}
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
