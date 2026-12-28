import type { ReactNode } from 'react'

export function RoomHeader({ title, badge, danger }: { title: string; badge?: ReactNode; danger?: boolean }) {
  return <header><h2>{title}</h2>{badge && <strong className="nr-badge" data-danger={danger}>{badge}</strong>}</header>
}

export function Action({ children, strong, disabled, onClick }: { children: ReactNode; strong?: boolean; disabled?: boolean; onClick(): void }) {
  return <button type="button" className="ng-button" data-strong={strong} disabled={disabled} onClick={onClick}>{children}</button>
}

/** What can be done here, always at the foot of the sheet. */
export const Actions = ({ children }: { children: ReactNode }) => <div className="nr-actions">{children}</div>
