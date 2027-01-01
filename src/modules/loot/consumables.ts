import type { AutoConsumableConfig, Consumable, ConsumableUnit } from '../../types/item.ts'

// Never silently activate an automatic rule left on an empty shortcut.
export function freeShortcut(slots: (string | null)[], rules: { enabled: boolean }[]) {
  return slots.findIndex((id, i) => !id && !rules[i]?.enabled)
}

export function sameSupply(a: ConsumableUnit, b: ConsumableUnit) {
  return a.effect === b.effect && a.rarity === b.rarity && (a.effect !== 'statBuff' || a.stat === b.stat)
}

export function canStoreSupply(bag: Consumable[], item: Consumable, capacity: number) {
  const stack = bag.find(c => sameSupply(c, item))
  return stack ? (stack.qty ?? 1) < Number.MAX_SAFE_INTEGER : bag.length < capacity
}

function unit(c: Consumable): ConsumableUnit {
  const { level, qty, reserve, ...dose } = c as Consumable & { level?: number }
  return dose
}

function held(c: Consumable) {
  return c.reserve?.reduce((sum, batch) => sum + batch.qty, 0) ?? 0
}

// Add a homogeneous batch. Drops, quest rewards and shop purchases always
// deliver one dose. Only save hydration can supply larger quantities.
export function addSupply(bag: Consumable[], c: Consumable, count = 1) {
  const stack = bag.find(s => sameSupply(s, c))
  if (!stack) {
    bag.push({ ...unit(c), qty: count })
    return bag[bag.length - 1]
  }
  const last = stack.reserve?.[stack.reserve.length - 1]
  const prev = last ?? stack
  if (prev.basis === c.basis && prev.magnitude === c.magnitude && prev.durationTurns === c.durationTurns &&
      prev.durationUnit === c.durationUnit && prev.cooldownTurns === c.cooldownTurns && prev.price === c.price) {
    if (last) last.qty += count
  } else {
    stack.reserve ??= []
    stack.reserve.push({ ...unit(c), qty: count })
  }
  stack.qty = (stack.qty ?? 1) + count
  return stack
}

export function restackSupplies(items: Consumable[]) {
  const stacks: Consumable[] = []
  const aliases = new Map<string, string>()
  for (const c of items) {
    const head = addSupply(stacks, c, (c.qty ?? 1) - held(c))
    aliases.set(c.id, head.id)
    for (const batch of c.reserve ?? []) addSupply(stacks, batch, batch.qty)
  }
  return { stacks, aliases }
}

export const QUICKSLOT_COUNT = 4

export function normalizeSupplies(items: Consumable[], slots: (string | null)[]) {
  const { stacks, aliases } = restackSupplies(items)
  const available = new Set(stacks.map(c => c.id))
  const quickslots = Array.from({ length: QUICKSLOT_COUNT }, (_, slot) => {
    const id = aliases.get(slots[slot] ?? '')
    return id && available.delete(id) ? id : null
  })
  return { consumables: stacks, quickslots }
}

// A pre-stack shortcut authorized just its own dose. Never expand it to
// the entire merged stack (including while the player is still offline).
export function upgradeSupplySlots(state: {
  consumables?: Consumable[]
  quickslots?: (string | null)[]
  consumableAutoSlots?: AutoConsumableConfig[]
}) {
  const saved = state.quickslots ?? []
  const items = state.consumables ?? []
  const normalized = normalizeSupplies(items, saved)
  if (!state.consumableAutoSlots) return normalized
  const consumableAutoSlots = state.consumableAutoSlots.map((rule, i) => {
    if (!rule.enabled) return rule
    const id = normalized.quickslots[i]
    // A different legacy ID may alias a more valuable first dose.
    if (!id || id !== saved[i]) return { ...rule, enabled: false }
    if (items.find(c => c.id === id)?.qty !== undefined) return rule
    return { ...rule, singleDose: true }
  })
  return { ...normalized, consumableAutoSlots }
}

// Include the ordered doses, not just their total. Normalize v2 first so
// migrating a save alone never creates a divergent branch of progress.
export function supplyRevision(state: { consumables?: Consumable[]; quickslots?: (string | null)[] }) {
  if (!state.consumables?.length) return ''
  const { consumables, quickslots } = normalizeSupplies(state.consumables, state.quickslots ?? [])
  const terms = (c: Consumable) => [c.qty, c.basis, c.magnitude, c.price, c.durationTurns, c.durationUnit, c.cooldownTurns]
  return JSON.stringify([quickslots, consumables.map(c => [
    c.id, c.effect, c.rarity, c.stat, terms(c), c.reserve?.map(terms),
  ])])
}

// The head is always the exact dose shown in the UI. Keep the stack ID
// across legacy batch changes so the belt never points to a spent dose.
export function takeSupply(c: Consumable) {
  const dose = unit(c)
  const qty = (c.qty ?? 1) - 1
  if (!qty) return { dose, next: null }
  if (c.reserve?.length && qty === held(c)) {
    const [head, ...reserve] = c.reserve
    return { dose, next: { ...head, id: c.id, qty, ...(reserve.length && { reserve }) } }
  }
  return { dose, next: { ...c, qty } }
}
