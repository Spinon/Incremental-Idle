/** One row of filters. Each option shows how many entries it leaves. */
export default function Chips<T extends string, E>({ label, all, value, onChange, options, entries, read, rarity }: {
  label: string; all: string; value: T | 'all'; onChange(value: T | 'all'): void
  options: [T, string][]; entries: E[]; read(entry: E): string; rarity?: boolean
}) {
  return (
    <div className="ng-chips" role="group" aria-label={label}>
      <span>{label}</span>
      {([['all', all], ...options] as [T | 'all', string][]).map(([id, name]) => {
        const count = id === 'all' ? entries.length : entries.filter(entry => read(entry) === id).length
        return (
          <button key={id} type="button" aria-pressed={value === id} data-none={count === 0}
            data-rarity={rarity && id !== 'all' ? id : undefined} onClick={() => onChange(id)}>
            {name} <small>{count}</small>
          </button>
        )
      })}
    </div>
  )
}
