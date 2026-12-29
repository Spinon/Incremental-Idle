export function formatPercent(value: number): string {
  return `${(value * 100).toFixed(1).replace(/\.0$/, '')}%`
}

export function formatDebuffMultiplier(mult: number): string {
  const diff = mult - 1
  const sign = diff >= 0 ? '+' : ''
  return `${sign}${formatPercent(diff)}`
}
