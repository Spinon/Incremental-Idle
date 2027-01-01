import { scaledLine } from '../modules/loot/consumableScale'
import { freeShortcut } from '../modules/loot/consumables'
import { useWeaponGuards } from './battle/heroSheets'
import { getTargetEquipKey } from '../modules/loot/equipment'
import { useHeroStats } from '../lib/heroDerived'
import { useState } from 'react'
import { useInventoryStore } from '../store/inventoryStore'
import { useHeroStore } from '../store/heroStore'
import { useSettingsStore } from '../store/settingsStore'
import { useSpellStore } from '../store/spellStore'
import { useUIStore } from '../store/uiStore'
import { ATTR_LABEL_PT, ATTR_LABEL_EN, getItemDisplayName } from '../formulas/items'
import { chestOpenSeconds } from '../formulas/chests'
import { treasureMaxWeaponTier } from '../formulas/weapons'
import { cn } from '../lib/utils'
import { consumableCooldownKey, useConsumableById, useFullResources } from '../lib/consumables'
import type { Item, ItemRarity, EquipmentKey, ItemStats, AutoConsumableConfig, Consumable, ConsumableEffect, TreasureChest } from '../types/item'
import WeaponsPanel from './WeaponsPanel'
import { Check, ChevronRight, Coins, Keyboard, LockKeyhole, Package, Settings2, Shirt, Swords, Timer, Trash2, UserRound } from 'lucide-react'
import { HeroSprite } from './icons/hero/HeroComposer'
import { useMapStore } from '../store/mapStore'
import type { WeaponType } from '../types/weapon'
import { GearIcon, Hands } from './InventoryGear'
import './InventoryPanel.css'

const ALL_RARITIES: ItemRarity[] = ['common', 'uncommon', 'rare', 'epic', 'set', 'unique']
const CONSUMABLE_EFFECTS: ConsumableEffect[] = [
  'stamina', 'mana', 'skip', 'xp',
  'shield', 'statBuff', 'physicalDamage', 'enemyDebuff',
  'normalizeTile', 'resetAttrs',
]

// Sell price comes from the store — single source of truth
import { MAX_CONSUMABLES, sellPrice as localSellPrice } from '../store/inventoryStore'

function consumableEffectLabel(effect: ConsumableEffect, isEn: boolean): string {
  const labels: Record<ConsumableEffect, [string, string]> = {
    stamina: ['Stamina', 'Stamina'],
    mana: ['Mana', 'Mana'],
    skip: ['Turbo', 'Skip'],
    xp: ['XP', 'XP'],
    resetAttrs: ['Reset atributos', 'Respec'],
    normalizeTile: ['Normalizar tile', 'Normalize tile'],
    shield: ['Escudo', 'Shield'],
    statBuff: ['Buff', 'Buff'],
    physicalDamage: ['Dano fisico', 'Physical damage'],
    enemyDebuff: ['Debuff', 'Debuff'],
  }
  return isEn ? labels[effect][1] : labels[effect][0]
}

// ─── Constants ────────────────────────────────────────────────────────────────

const RARITY_BORDER: Record<ItemRarity, string> = {
  common:   'border-slate-400  dark:border-slate-600',
  uncommon: 'border-green-500  dark:border-green-700',
  rare:     'border-blue-500   dark:border-blue-700',
  epic:     'border-purple-500 dark:border-purple-700',
  set:      'border-yellow-400 dark:border-yellow-500',
  unique:   'border-orange-500 dark:border-orange-400',
}
const RARITY_BG: Record<ItemRarity, string> = {
  common:   'bg-slate-100   dark:bg-slate-800',
  uncommon: 'bg-green-50    dark:bg-green-900/25',
  rare:     'bg-blue-50     dark:bg-blue-900/25',
  epic:     'bg-purple-50   dark:bg-purple-900/25',
  set:      'bg-yellow-50   dark:bg-yellow-900/20',
  unique:   'bg-orange-50   dark:bg-orange-900/20',
}
const RARITY_TEXT: Record<ItemRarity, string> = {
  common:   'text-slate-600  dark:text-slate-400',
  uncommon: 'text-green-700  dark:text-green-400',
  rare:     'text-blue-600   dark:text-blue-400',
  epic:     'text-purple-600 dark:text-purple-400',
  set:      'text-yellow-600 dark:text-yellow-400',
  unique:   'text-orange-600 dark:text-orange-400',
}
const RARITY_LABEL: Record<ItemRarity, [string, string]> = {
  common:   ['Comum',    'Common'],
  uncommon: ['Incomum',  'Uncommon'],
  rare:     ['Raro',     'Rare'],
  epic:     ['Épico',    'Epic'],
  set:      ['Conjunto', 'Set'],
  unique:   ['Único',    'Unique'],
}

const SLOT_FULL_PT: Record<EquipmentKey, string> = {
  head: 'Cabeça', shoulder: 'Ombro', chest: 'Peitoral',
  gloves: 'Luvas', legs: 'Pernas', feet: 'Pés',
  acc1: 'Acessório 1', acc2: 'Acessório 2', acc3: 'Acessório 3',
}
const SLOT_FULL_EN: Record<EquipmentKey, string> = {
  head: 'Head', shoulder: 'Shoulder', chest: 'Chest',
  gloves: 'Gloves', legs: 'Legs', feet: 'Feet',
  acc1: 'Accessory 1', acc2: 'Accessory 2', acc3: 'Accessory 3',
}

const STAT_LABEL_PT: Partial<Record<keyof ItemStats, string>> = {
  atk: 'ATK', def: 'DEF', hp: 'HP', atkSpeed: 'Vel. Atk',
  magicDamage: 'Dano Mágico', vision: 'Visão', moveSpeed: 'Vel. Mov.',
  dropChance: 'Chance Drop', goldMult: 'Bônus Ouro', xpBonus: 'Bônus XP',
  critChance: 'Crítico', accuracy: 'Precisão',
  resIgnea: 'Res. Ígnea', resGlacial: 'Res. Glacial',
  resSombria: 'Res. Sombria', resVital: 'Res. Vital',
}
const STAT_LABEL_EN: Partial<Record<keyof ItemStats, string>> = {
  atk: 'ATK', def: 'DEF', hp: 'HP', atkSpeed: 'Atk Speed',
  magicDamage: 'Magic Dmg', vision: 'Vision', moveSpeed: 'Move Spd',
  dropChance: 'Drop Rate', goldMult: 'Gold Bonus', xpBonus: 'XP Bonus',
  critChance: 'Crit', accuracy: 'Accuracy',
  resIgnea: 'Fire Res.', resGlacial: 'Frost Res.',
  resSombria: 'Shadow Res.', resVital: 'Vital Res.',
}
const PERCENT_STATS = new Set<keyof ItemStats>([
  'dropChance', 'goldMult', 'xpBonus', 'moveSpeed', 'atkSpeed',
  'critChance', 'accuracy', 'resIgnea', 'resGlacial', 'resSombria', 'resVital',
])

function formatPercent(value: number): string {
  return `${(value * 100).toFixed(1).replace(/\.0$/, '')}%`
}

function formatStat(key: keyof ItemStats, value: number): string {
  if (PERCENT_STATS.has(key)) return `+${formatPercent(value)}`
  return `+${Math.round(value)}`
}

function formatDelta(key: keyof ItemStats, delta: number): string {
  const sign = delta >= 0 ? '+' : ''
  if (PERCENT_STATS.has(key)) return `${sign}${formatPercent(delta).replace('%', ' p.p.')}`
  return `${sign}${Math.round(delta)}`
}

function formatConsumableBuff(c: Consumable, isEn: boolean): string {
  const stat = c.stat
  const statLabel = stat
    ? (isEn ? STAT_LABEL_EN[stat] : STAT_LABEL_PT[stat]) ?? stat
    : (isEn ? 'stat' : 'atributo')
  const value = stat && PERCENT_STATS.has(stat)
    ? `+${formatPercent(c.magnitude)}`
    : `+${Math.round(c.magnitude)}`
  const duration = c.durationTurns ?? 1
  const durationUnit = c.durationUnit ?? (c.stat === 'xpBonus' ? 'turn' : 'battle')
  const unit = durationUnit === 'turn'
    ? (isEn ? `turn${duration === 1 ? '' : 's'}` : `turno${duration === 1 ? '' : 's'}`)
    : (isEn ? `battle${duration === 1 ? '' : 's'}` : `combate${duration === 1 ? '' : 's'}`)
  return `${value} ${statLabel} (${duration} ${unit})`
}

function itemDisplayName(item: Item, isEn: boolean): string {
  return getItemDisplayName(item, isEn)
}

// ─── Comparison helpers ───────────────────────────────────────────────────────

type StatRow = {
  key: keyof ItemStats
  oldVal: number   // 0 if equipped doesn't have it
  newVal: number   // 0 if incoming doesn't have it
  delta: number
}

function computeStatRows(equipped: Item | null, incoming: Item): StatRow[] {
  const keys = new Set<keyof ItemStats>([
    ...Object.keys(equipped?.stats ?? {}) as (keyof ItemStats)[],
    ...Object.keys(incoming.stats) as (keyof ItemStats)[],
  ])
  return Array.from(keys).map(k => {
    const oldVal = ((equipped?.stats ?? {}) as Record<string, number>)[k as string] ?? 0
    const newVal = (incoming.stats as Record<string, number>)[k as string] ?? 0
    return { key: k, oldVal, newVal, delta: newVal - oldVal }
  })
}

// ─── Selection state ──────────────────────────────────────────────────────────

type Selection =
  | { src: 'inventory'; id: string }
  | { src: 'equipment'; key: EquipmentKey }
  | null

// ─── Sub-components ───────────────────────────────────────────────────────────

const RARITY_MARK: Record<ItemRarity, string> = {
  common: '●', uncommon: '▲', rare: '◆', epic: '✦', set: '⬢', unique: '★',
}
const BODY: EquipmentKey[] = ['head', 'shoulder', 'chest', 'legs', 'gloves', 'feet']
const ACCESSORIES: EquipmentKey[] = ['acc1', 'acc2', 'acc3']

function ItemCell({ item, slot, selected, isEn, onClick }: {
  item?: Item
  slot?: EquipmentKey
  selected: boolean
  isEn: boolean
  onClick: () => void
}) {
  const slotName = slot && (isEn ? SLOT_FULL_EN : SLOT_FULL_PT)[slot]
  const label = [slotName, item && itemDisplayName(item, isEn),
    item ? RARITY_LABEL[item.rarity][isEn ? 1 : 0] : isEn ? 'Empty' : 'Vazio',
    item && (isEn ? 'Lv. ' : 'Nv. ') + item.level].filter(Boolean).join(' · ')
  return <button className="gear-cell" data-rarity={item?.rarity} onClick={onClick}
    aria-label={label} title={label} aria-pressed={selected}>
    {item ? <>
      <GearIcon type={item.slot}/>
      <span>{RARITY_MARK[item.rarity]}</span>
      {!slot && <b>{item.level}</b>}
    </> : slot && <GearIcon type={slot === 'acc1' || slot === 'acc2' || slot === 'acc3' ? 'acc' : slot}/>}
    {selected && <Check size={15} strokeWidth={3}/>}
  </button>
}

function ItemSummary({ item, isEn, equipped }: { item: Item; isEn: boolean; equipped?: boolean }) {
  const labels = isEn ? STAT_LABEL_EN : STAT_LABEL_PT
  const attrs = isEn ? ATTR_LABEL_EN : ATTR_LABEL_PT
  const set = item.setBonus
  return <div className="gear-summary" data-rarity={item.rarity}>
    <GearIcon type={item.slot}/>
    <div>
      <small>{equipped ? (isEn ? 'Equipped' : 'Equipado') : (isEn ? 'In bag' : 'Na mochila')}</small>
      {itemDisplayName(item, isEn)}
      <small>{RARITY_MARK[item.rarity]} {RARITY_LABEL[item.rarity][isEn ? 1 : 0]} · {isEn ? 'Lv.' : 'Nv.'} {item.level}</small>
      {set && <small>{formatStat(set.stat, set.value)} {labels[set.stat]} {isEn ? 'per set piece' : 'por peça de conjunto'}</small>}
      {Object.entries(item.attrBonus ?? {}).map(([key, value]) =>
        <small key={key}>{attrs[key as keyof typeof attrs]} +{value}</small>)}
    </div>
  </div>
}

function ItemDetail({ item, compared, slot, equipped, isEn, full, expand, onAction, onDrop }: {
  item: Item
  compared: Item | null
  slot: EquipmentKey
  equipped: boolean
  isEn: boolean
  full: boolean
  expand: React.ReactNode
  onAction: () => void
  onDrop: () => void
}) {
  const [details, setDetails] = useState(false)
  const labels = isEn ? STAT_LABEL_EN : STAT_LABEL_PT
  const name = (isEn ? SLOT_FULL_EN : SLOT_FULL_PT)[slot]
  const value = (key: keyof ItemStats, n: number) => formatStat(key, n).replace(/^\+/, '')
  return <div className="gear-detail">
    <div className="gear-compare">
      {compared && <><ItemSummary item={compared} isEn={isEn} equipped/><ChevronRight size={16}/></>}
      <ItemSummary item={item} isEn={isEn} equipped={equipped}/>
      {full && equipped && <b className="gear-loss">{isEn ? 'Bag full' : 'Mochila cheia'}</b>}
    </div>
    <table>
      <thead><tr>
        <th>{isEn ? 'Attribute' : 'Atributo'}</th>
        {compared && <th>{isEn ? 'Current' : 'Atual'}</th>}
        <th>{equipped ? (isEn ? 'Current' : 'Atual') : isEn ? 'New' : 'Novo'}</th>
        {compared && <th>{isEn ? 'Diff.' : 'Dif.'}</th>}
      </tr></thead>
      <tbody>{computeStatRows(compared, item).map(({ key, oldVal, newVal, delta }) => (
        <tr key={key}>
          <th scope="row">{labels[key] ?? key}</th>
          {compared && <td>{value(key, oldVal)}</td>}
          <td>{value(key, newVal)}</td>
          {compared && <td className={delta > 0 ? 'gear-gain' : delta < 0 ? 'gear-loss' : ''}>
            {delta ? formatDelta(key, delta) : '='}
          </td>}
        </tr>
      ))}</tbody>
    </table>
    {equipped && full && <p className="gear-note">{isEn
      ? 'Free a slot to remove this item. You can still swap it with an item in your bag.'
      : 'Libere uma vaga para retirar a peça. Você ainda pode trocar por outra peça da mochila.'}</p>}
    {details && <div className="gear-row">
      {name} · {localSellPrice(item)} <Coins size={15}/>
      <button className="gear-loss" onClick={onDrop}><Trash2 size={15}/>{isEn ? 'Drop' : 'Descartar'}</button>
    </div>}
    <div className="gear-actions">
      {!equipped && <button aria-expanded={details} onClick={() => setDetails(!details)}>{isEn ? 'Details' : 'Detalhes'}</button>}
      <button className="gear-primary" disabled={equipped && full} onClick={onAction}>
        {equipped ? (isEn ? 'Remove' : 'Retirar') : (isEn ? 'Equip ' : 'Equipar ') + name.toLowerCase()}
      </button>
      {equipped && full && expand}
    </div>
  </div>
}

// ─── Auto-sell config panel ───────────────────────────────────────────────────

function AutoSellPanel({ isEn }: { isEn: boolean }) {
  const autoSell    = useInventoryStore(s => s.autoSell)
  const setAutoSell = useInventoryStore(s => s.setAutoSell)

  const RARITY_CHIP_LABEL: Record<ItemRarity, [string, string]> = {
    common:   ['Comum',    'Common'],
    uncommon: ['Incomum',  'Uncommon'],
    rare:     ['Raro',     'Rare'],
    epic:     ['Épico',    'Epic'],
    set:      ['Conjunto', 'Set'],
    unique:   ['Único',    'Unique'],
  }

  function toggleRarity(r: ItemRarity) {
    const next = autoSell.rarities.includes(r)
      ? autoSell.rarities.filter(x => x !== r)
      : [...autoSell.rarities, r]
    setAutoSell({ rarities: next })
  }

  return (
    <div className="gear-config flex flex-col gap-2">
      {/* Master toggle row */}
      <div className="flex items-center justify-between gap-3">
        <span className="text-[10px] font-semibold text-slate-600 dark:text-slate-400 uppercase tracking-widest">
          {isEn ? 'Auto-sell' : 'Auto-venda'}
        </span>
        <button
          onClick={() => setAutoSell({ enabled: !autoSell.enabled })}
          className={cn(
            'relative inline-flex h-4 w-7 shrink-0 rounded-full border-2 transition-colors',
            autoSell.enabled
              ? 'border-indigo-500 bg-indigo-500'
              : 'border-slate-300 dark:border-slate-600 bg-slate-200 dark:bg-slate-700',
          )}
          aria-label={isEn ? 'Toggle auto-sell' : 'Ativar/desativar auto-venda'}
          aria-pressed={autoSell.enabled}
        >
          <span className={cn(
            'block h-2.5 w-2.5 rounded-full bg-white shadow transition-transform mt-px',
            autoSell.enabled ? 'translate-x-2.5' : 'translate-x-px',
          )} />
        </button>
      </div>

      {/* Rarity chips */}
      <div className="flex items-center gap-1.5 flex-wrap">
        <span className="text-[9px] text-slate-400 dark:text-slate-600 shrink-0">
          {isEn ? 'Rarities:' : 'Raridades:'}
        </span>
        {ALL_RARITIES.map(r => {
          const active = autoSell.rarities.includes(r)
          return (
            <button
              key={r}
              aria-pressed={active}
              onClick={() => toggleRarity(r)}
              className={cn(
                'px-1.5 py-0.5 rounded text-[8px] font-semibold border transition-colors',
                active
                  ? cn(RARITY_BORDER[r], RARITY_BG[r], RARITY_TEXT[r])
                  : 'border-slate-200 dark:border-slate-700 bg-transparent text-slate-400 dark:text-slate-600',
              )}
            >
              {RARITY_CHIP_LABEL[r][isEn ? 1 : 0]}
            </button>
          )
        })}
      </div>

      {/* Max level filter */}
      <div className="flex items-center gap-2">
        <span className="text-[9px] text-slate-400 dark:text-slate-600 shrink-0">
          {isEn ? 'Max level:' : 'Nível máx.:'}
        </span>
        <input
          aria-label={isEn ? 'Max level' : 'Nível máximo'}
          type="number"
          min={0}
          step={1}
          value={autoSell.maxLevel}
          onChange={e => setAutoSell({ maxLevel: Math.max(0, parseInt(e.target.value, 10) || 0) })}
          className="w-14 px-1.5 py-0.5 rounded border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 text-[10px] text-slate-700 dark:text-slate-300 tabular-nums text-right"
        />
        <span className="text-[9px] text-slate-400 dark:text-slate-600">
          {autoSell.maxLevel === 0 ? (isEn ? '(any)' : '(qualquer)') : ''}
        </span>
      </div>

      <label className="flex items-start gap-2 text-[10px] text-slate-600 dark:text-slate-300">
        <input
          type="checkbox"
          className="mt-0.5 shrink-0 accent-indigo-500"
          checked={autoSell.overflow === true}
          disabled={!autoSell.enabled}
          onChange={e => setAutoSell({ overflow: e.target.checked })}
        />
        <span>
          <strong>{isEn ? 'Sell when the bag is full' : 'Vender com a mochila cheia'}</strong>
          <span className="block">
            {isEn
              ? 'Sell one stored item that matches the filters to make room for new equipment. Keep upgrades and items selected for manual sale.'
              : 'Vender uma peça guardada que passe pelos filtros para receber um novo equipamento. Preservar melhorias e itens selecionados para venda manual.'}
          </span>
        </span>
      </label>
    </div>
  )
}

// ─── Main InventoryPanel ──────────────────────────────────────────────────────

function ChestOpeningPanel({
  chests,
  openingChest,
  progressMs,
  openSeconds,
  autoOpenNextChest,
  isEn,
  onStart,
  onCancel,
  onAutoOpenChange,
}: {
  chests: TreasureChest[]
  openingChest: TreasureChest | null
  progressMs: number
  openSeconds: number
  autoOpenNextChest: boolean
  isEn: boolean
  onStart(id: string): void
  onCancel(): void
  onAutoOpenChange(enabled: boolean): void
}) {
  const pct = openingChest ? Math.min(100, (progressMs / (openSeconds * 1000)) * 100) : 0
  const remaining = openingChest ? Math.max(0, Math.ceil(openSeconds - progressMs / 1000)) : 0

  return (
    <div className="gear-chests">
      <div className="flex flex-wrap items-center gap-2 mb-2">
        <button
          type="button"
          aria-pressed={autoOpenNextChest}
          onClick={() => onAutoOpenChange(!autoOpenNextChest)}
          className={cn(
            'order-last ml-auto rounded-md border px-2 py-1 text-[9px] font-black transition-colors',
            autoOpenNextChest
              ? 'border-yellow-500 bg-yellow-100 text-yellow-800 dark:border-yellow-600 dark:bg-yellow-900/40 dark:text-yellow-200'
              : 'border-slate-300 bg-white text-slate-500 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-400 dark:hover:bg-slate-800',
          )}
          title={isEn ? 'Automatically starts the next chest when one finishes' : 'Inicia automaticamente o proximo bau quando um termina'}
        >
          {autoOpenNextChest ? (isEn ? 'Auto next ON' : 'Auto proximo ON') : (isEn ? 'Auto next OFF' : 'Auto proximo OFF')}
        </button>
        <p className="text-[9px] text-yellow-700 dark:text-yellow-300 uppercase tracking-widest font-black">
          {isEn ? 'Chest Opening' : 'Abertura de Baús'}
        </p>
        <span className="ml-auto text-[9px] text-slate-500 dark:text-slate-500">
          {isEn ? 'Drag or click a chest' : 'Arraste ou clique em um baú'}
        </span>
      </div>

      <div
        onDragOver={e => e.preventDefault()}
        onDrop={e => {
          e.preventDefault()
          const id = e.dataTransfer.getData('chestId')
          if (id) onStart(id)
        }}
        className={cn(
          'rounded-lg border-2 border-dashed p-2 min-h-[64px] transition-colors',
          openingChest
            ? RARITY_BORDER[openingChest.rarity] + ' bg-slate-50 dark:bg-slate-900/50'
            : 'border-yellow-300/60 dark:border-yellow-700/60 bg-white/60 dark:bg-slate-900/40',
        )}
      >
        {openingChest ? (
          <div className="flex items-center gap-3">
            <Package size={23}/>
            <div className="flex-1 min-w-0">
              <div className="flex items-center gap-2">
                <span className={cn('text-[11px] font-black', RARITY_TEXT[openingChest.rarity])}>
                  {isEn ? 'Chest' : 'Baú'} Lv.{openingChest.level}
                </span>
                <span className="text-[9px] text-slate-400">{remaining}s</span>
              </div>
              <div className="mt-1 h-2 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
                <div className="h-full rounded-full bg-yellow-400 transition-[width] duration-200" style={{ width: `${pct}%` }} />
              </div>
            </div>
            <button
              onClick={onCancel}
              className="px-2 py-1 rounded text-[9px] font-bold border border-slate-300 dark:border-slate-700 bg-slate-100 dark:bg-slate-800 text-slate-500"
            >
              {isEn ? 'Cancel' : 'Cancelar'}
            </button>
          </div>
        ) : (
          <div className="flex items-center justify-center h-12 text-[10px] text-yellow-700/70 dark:text-yellow-300/70 font-semibold">
            {isEn ? 'Empty opening slot' : 'Slot de abertura vazio'}
          </div>
        )}
      </div>

      {chests.length > 0 && (
        <div className="gear-chest-grid">
          {chests.map(chest => (
            <button
              key={chest.id}
              draggable
              onDragStart={e => e.dataTransfer.setData('chestId', chest.id)}
              onClick={() => onStart(chest.id)}
              disabled={!!openingChest}
              className={cn(
                'rounded-lg border p-2 text-left transition-colors disabled:opacity-50',
                RARITY_BORDER[chest.rarity],
                RARITY_BG[chest.rarity],
              )}
            >
              <div className="flex items-center gap-2">
                <Package size={23}/>
                <div className="min-w-0">
                  <p className={cn('text-[10px] font-black truncate', RARITY_TEXT[chest.rarity])}>
                    {isEn ? 'Chest' : 'Baú'} Lv.{chest.level}
                  </p>
                  <div className="flex items-center gap-1.5">
                    <p className="text-[8px] text-slate-400">x{chest.qty}</p>
                    <span
                      className="rounded bg-amber-200/80 px-1 text-[8px] font-black text-amber-900 dark:bg-amber-800/60 dark:text-amber-100"
                      title={isEn
                        ? `Can contain Forge Steel up to tier ${treasureMaxWeaponTier(chest.level)}`
                        : `Pode conter Aço de Forja até o tier ${treasureMaxWeaponTier(chest.level)}`}
                    >
                      ⚒ {treasureMaxWeaponTier(chest.level) > 1 ? `T1–T${treasureMaxWeaponTier(chest.level)}` : 'T1'}
                    </span>
                  </div>
                </div>
              </div>
            </button>
          ))}
        </div>
      )}
    </div>
  )
}

export default function InventoryPanel({ section }: { section: 'equips' | 'consumables' }) {
  useWeaponGuards()
  const inventory          = useInventoryStore(s => s.inventory)
  const equipment          = useInventoryStore(s => s.equipment)
  const maxSlots           = useInventoryStore(s => s.maxSlots)
  const equipItem          = useInventoryStore(s => s.equipItem)
  const unequipSlot        = useInventoryStore(s => s.unequipSlot)
  const dropItem           = useInventoryStore(s => s.dropItem)
  const expandSlots        = useInventoryStore(s => s.expandSlots)
  const getExpandCost      = useInventoryStore(s => s.getExpandCost)
  const optimizeEquipment  = useInventoryStore(s => s.optimizeEquipment)
  const autoSell           = useInventoryStore(s => s.autoSell)
  const consumables        = useInventoryStore(s => s.consumables)
  const cooldowns          = useSpellStore(s => section === 'consumables' ? s.cooldowns : undefined)
  const chests             = useInventoryStore(s => s.chests)
  const openingChest       = useInventoryStore(s => s.openingChest)
  const chestProgressMs    = useInventoryStore(s => s.chestProgressMs)
  const autoOpenNextChest  = useInventoryStore(s => s.autoOpenNextChest)
  const quickslots         = useInventoryStore(s => s.quickslots)
  const consumableAutoSlots = useInventoryStore(s => s.consumableAutoSlots)
  const weaponProgress     = useInventoryStore(s => s.weaponProgress)
  const equippedWeapons    = useInventoryStore(s => s.equippedWeapons)
  const weaponMaterials    = useInventoryStore(s => s.weaponMaterials)
  const equipWeapon        = useInventoryStore(s => s.equipWeapon)
  const forgeWeapon        = useInventoryStore(s => s.forgeWeapon)
  const assignQuickslot    = useInventoryStore(s => s.assignQuickslot)
  const setConsumableAutoSlot = useInventoryStore(s => s.setConsumableAutoSlot)
  const startOpeningChest  = useInventoryStore(s => s.startOpeningChest)
  const cancelOpeningChest = useInventoryStore(s => s.cancelOpeningChest)
  const setAutoOpenNextChest = useInventoryStore(s => s.setAutoOpenNextChest)
  const sellMode           = useInventoryStore(s => s.sellMode)
  const selectedForSale    = useInventoryStore(s => s.selectedForSale)
  const setSellMode        = useInventoryStore(s => s.setSellMode)
  const toggleSellSelection = useInventoryStore(s => s.toggleSellSelection)
  const confirmSale        = useInventoryStore(s => s.confirmSale)

  const heroName = useHeroStore(s => s.name)
  const level = useHeroStore(s => s.level)
  const inMarket = useMapStore(s => s.scene === 'market')
  const page = useUIStore(s => s.inventoryPage)
  const setPage = useUIStore(s => s.setInventoryPage)
  const [initialWeapon, setInitialWeapon] = useState<WeaponType>()
  const gold           = useHeroStore(s => s.gold)
  const spendGold      = useHeroStore(s => s.spendGold)
  const earnGold       = useHeroStore(s => s.earnGold)
  const setActiveTab   = useUIStore(s => s.setActiveTab)
  const lang           = useSettingsStore(s => s.lang)
  const isEn           = lang === 'en'

  const [selected, setSelected]           = useState<Selection>(null)
  const [autoSellOpen, setAutoSellOpen]   = useState(false)
  const [selectedCon, setSelectedCon]     = useState<string | null>(null)
  const [consumableQuery, setConsumableQuery] = useState('')
  const [consumableEffectFilter, setConsumableEffectFilter] = useState<'all' | ConsumableEffect>('all')
  const [consumableRarityFilter, setConsumableRarityFilter] = useState<'all' | ItemRarity>('all')
  const [consumableAutoOpen, setConsumableAutoOpen] = useState(false)

  // The mini player and auto-use can consume the item while the picker is open.
  if (selectedCon !== null && !consumables.some(c => c.id === selectedCon)) setSelectedCon(null)

  const expandCost = getExpandCost()

  // ── Sell mode derived ──
  const sellSelectedSet = new Set(selectedForSale)
  const sellTotal = inventory
    .filter(i => sellSelectedSet.has(i.id))
    .reduce((acc, i) => acc + localSellPrice(i), 0)

  // ── Derived selection info ──
  let selectedItem: Item | null = null
  let selectedEquipKey: EquipmentKey | undefined
  let comparedEquipped: Item | null = null   // the item currently in the target slot

  if (selected?.src === 'inventory') {
    selectedItem = inventory.find(i => i.id === selected.id) ?? null
    if (selectedItem) {
      const targetKey   = getTargetEquipKey(selectedItem, equipment)
      comparedEquipped  = equipment[targetKey] ?? null
    }
  } else if (selected?.src === 'equipment') {
    selectedEquipKey = selected.key
    selectedItem = equipment[selected.key] ?? null
  }

  // ── Equipment stat totals ──
  const xpToNext = useHeroStore(s => s.xpToNext)
  const { equipBonuses, derived: derivedForChest } = useHeroStats()
  const full = useFullResources(derivedForChest)
  const free = freeShortcut(quickslots, consumableAutoSlots)
  const hasEquipBonuses =
    Object.entries(equipBonuses).some(([k, v]) => k !== 'attrBonus' && (v as number) !== 0) ||
    Object.keys(equipBonuses.attrBonus).length > 0

  const filteredConsumables = consumables.filter(c => {
    const q = consumableQuery.trim().toLowerCase()
    const queryMatch = !q || [
      c.name,
      c.nameEn,
      c.effect,
      c.stat ?? '',
      consumableEffectLabel(c.effect, false),
      consumableEffectLabel(c.effect, true),
    ].join(' ').toLowerCase().includes(q)
    const effectMatch = consumableEffectFilter === 'all' || c.effect === consumableEffectFilter
    const rarityMatch = consumableRarityFilter === 'all' || c.rarity === consumableRarityFilter
    return queryMatch && effectMatch && rarityMatch
  })

  // ── Handlers ──
  const openSeconds = openingChest
    ? chestOpenSeconds(openingChest, derivedForChest.goldEfficiency, derivedForChest.dropChance)
    : 0

  // Chest opening ticks + loot resolution live in the game loop
  // (lib/chestOpening.ts) so chests keep opening on any tab.

  function handleInventoryClick(item: Item) {
    if (sellMode) {
      toggleSellSelection(item.id)
      return
    }
    if (selected?.src === 'inventory' && selected.id === item.id) {
      setSelected(null)
    } else {
      setSelected({ src: 'inventory', id: item.id })
    }
  }

  function returnToMarket() {
    setActiveTab('battle')
  }

  function handleConfirmSale() {
    const earned = confirmSale()
    if (earned <= 0) return
    earnGold(earned)
    returnToMarket()
  }

  function handleCancelSell() {
    setSellMode(false)
    returnToMarket()
  }

  function handleEquipSlotClick(key: EquipmentKey) {
    // If we have a selected inventory item, try to equip it into this slot
    if (selected?.src === 'inventory') {
      const invItem = inventory.find(i => i.id === selected.id)
      if (invItem) {
        // Check if the item's slot matches this key
        const keySlot = key.startsWith('acc') ? 'acc' : key
        if (invItem.slot === keySlot) {
          equipItem(invItem.id)
          setSelected(null)
          return
        }
      }
    }
    // Otherwise, select/deselect this equipment slot
    if (!equipment[key]) { setSelected(null); return }
    if (selected?.src === 'equipment' && selected.key === key) {
      setSelected(null)
    } else {
      setSelected({ src: 'equipment', key })
    }
  }

  function handleEquip() {
    if (selected?.src !== 'inventory') return
    equipItem(selected.id)
    setSelected(null)
  }

  function handleUnequip() {
    if (selected?.src !== 'equipment') return
    unequipSlot(selected.key)
    setSelected(null)
  }

  function handleDrop() {
    if (selected?.src !== 'inventory') return
    dropItem(selected.id)
    setSelected(null)
  }

  function handleExpand() {
    if (gold < expandCost) return
    spendGold(expandCost)
    expandSlots()
  }

  const canUnequip = inventory.length < maxSlots

  // ── Consumable helpers ──
  function handleUseConsumable(id: string) {
    const result = useConsumableById(id)
    if (result !== 'blocked') setSelectedCon(null)
  }

  function consumableEffectDesc(c: Consumable): string {
    const cdSuffix = (c.cooldownTurns ?? 0) > 0
      ? ` · CD ${c.cooldownTurns} ${isEn ? 'turns' : 'turnos'}`
      : ''
    return (scaledLine(c, isEn, derivedForChest, xpToNext) ?? consumableEffectBase(c)) + cdSuffix
  }

  function consumableEffectBase(c: Consumable): string {
    switch (c.effect) {
      case 'stamina': return `${isEn ? 'Restore' : 'Restaura'} ${Math.round(c.magnitude * 100)}% Stamina`
      case 'mana':    return `${isEn ? 'Restore' : 'Restaura'} ${Math.round(c.magnitude * 100)}% Mana`
      case 'skip':    return `+${c.magnitude} ${isEn ? 'Skip Charge' : 'Turbo Charge'}${c.magnitude > 1 ? 's' : ''}`
      case 'xp':      return `+${Math.round(c.magnitude)} XP`
      case 'resetAttrs': return isEn
        ? `+${Math.round(c.magnitude)} free attribute refund${Math.round(c.magnitude) !== 1 ? 's' : ''}`
        : `+${Math.round(c.magnitude)} refund${Math.round(c.magnitude) !== 1 ? 's' : ''} gratis`
      case 'normalizeTile': return isEn ? 'Sets a map or deck tile to hero level' : 'Iguala um tile do mapa ou deck ao nivel do heroi'
      case 'shield': return `${isEn ? 'Shield' : 'Escudo'} ${Math.round(c.magnitude)}`
      case 'statBuff': return formatConsumableBuff(c, isEn)
      case 'physicalDamage': return `${Math.round(c.magnitude)} ${isEn ? 'physical damage' : 'dano fisico'}`
      case 'enemyDebuff': return `${isEn ? 'Weakens enemy' : 'Enfraquece inimigo'} (${c.durationTurns ?? 2} ${isEn ? 'turns' : 'turnos'})`
    }
  }

  function canAutoUseConsumable(c: Consumable | null): boolean {
    if (!c) return false
    return !['skip', 'xp', 'resetAttrs', 'normalizeTile'].includes(c.effect)
  }

  function autoThresholdLabel(c: Consumable | null, cfg: AutoConsumableConfig): string {
    if (!c) return ''
    const pct = Math.round(cfg.threshold * 100)
    switch (c.effect) {
      case 'stamina': return `Stamina ≤ ${pct}%`
      case 'mana': return `Mana ≤ ${pct}%`
      case 'shield': return `HP ≤ ${Math.max(pct, 65)}%`
      case 'physicalDamage': return `${isEn ? 'Enemy HP' : 'HP inimigo'} ≤ ${pct}%`
      case 'statBuff': return isEn ? 'Start of fight' : 'Inicio da luta'
      case 'enemyDebuff': return isEn ? 'Start of fight' : 'Inicio da luta'
      case 'skip':
      case 'xp':
      case 'resetAttrs':
      case 'normalizeTile':
        return isEn ? 'Manual only' : 'Manual'
    }
  }

  const equipmentBonusesSummary = hasEquipBonuses && (
    <div className="gear-totals">
      <p className="text-[9px] text-slate-400 dark:text-slate-600 uppercase tracking-widest mb-1.5 font-semibold">
        {isEn ? 'Total Equipment Bonuses' : 'Bônus de Equipamento'}
      </p>
      <div className="flex flex-wrap gap-x-4 gap-y-0.5">
        {(Object.entries(equipBonuses) as [string, unknown][])
          .filter(([k, v]) => k !== 'attrBonus' && (v as number) !== 0)
          .map(([k, v]) => {
            const sk = k as keyof ItemStats
            const label = isEn ? STAT_LABEL_EN[sk] : STAT_LABEL_PT[sk]
            return (
              <span key={k} className="text-[10px] text-slate-500 dark:text-slate-500">
                <span className="text-slate-400">{label ?? k}</span>{' '}
                <span className="font-semibold text-indigo-500 dark:text-indigo-400">
                  {formatStat(sk, v as number)}
                </span>
              </span>
            )
          })}
        {Object.entries(equipBonuses.attrBonus).map(([k, v]) => {
          const label = isEn
            ? ATTR_LABEL_EN[k as keyof typeof ATTR_LABEL_EN]
            : ATTR_LABEL_PT[k as keyof typeof ATTR_LABEL_PT]
          return (
            <span key={k} className="text-[10px] text-orange-500 dark:text-orange-400 font-semibold">
              ★ {label} +{v}
            </span>
          )
        })}
      </div>
    </div>
  )

  function openWeapons(type: WeaponType) {
    setInitialWeapon(type)
    setPage('weapons')
  }

  const target = selectedItem && (selectedEquipKey ?? getTargetEquipKey(selectedItem, equipment))
  function bodyCell(slot: EquipmentKey) {
    return <ItemCell key={slot} slot={slot} item={equipment[slot]} selected={target === slot}
      isEn={isEn} onClick={() => {
        handleEquipSlotClick(slot)
        if (equipment[slot] && target !== slot) setPage('bag')
      }}/>
  }

  const buySlots = <button className="gear-primary" onClick={handleExpand} disabled={gold < expandCost}>
    {isEn ? 'Buy 6 slots' : 'Comprar 6 vagas'} · <Coins size={15}/>{expandCost}
  </button>
  const weaponsLabel = isEn ? 'Weapons & forge' : 'Armas e forja'
  const bagLabel = isEn ? 'Bag' : 'Mochila'
  const sellLabel = isEn ? 'Sell' : 'Vender'
  const autoLabel = isEn ? 'Auto-sell' : 'Auto-venda'
  const inBag = page === 'bag' || page === 'hero'
  return (
    <div id="inventory-panel" className="ii-gear">
      {section === 'equips' && <>
        <div className="gear-nav" role="group" aria-label={isEn ? 'Equipment' : 'Equipamentos'}>
          <button className="gear-mobile" aria-pressed={page === 'hero'} onClick={() => setPage('hero')}>
            <UserRound/>{isEn ? 'Hero' : 'Herói'}
          </button>
          <button aria-pressed={page === 'bag'} data-active={inBag} onClick={() => setPage('bag')}>
            <Shirt/><span className="gear-mobile">{bagLabel}</span>
            <span className="gear-wide">{isEn ? 'Inventory' : 'Inventário'}</span>
          </button>
          <button aria-pressed={page === 'weapons'} onClick={() => openWeapons(equippedWeapons.mainHand)}>
            <Swords/><span className="gear-mobile">{isEn ? 'Weapons' : 'Armas'}</span>
            <span className="gear-wide">{weaponsLabel}</span>
          </button>
          <button aria-pressed={page === 'chests'} onClick={() => setPage('chests')}>
            <Package/>{isEn ? 'Chests' : 'Baús'}
            {openingChest && <Timer size={14}/>}
          </button>
        </div>
        {page === 'weapons' && <WeaponsPanel
          initialWeapon={initialWeapon}
          progress={weaponProgress}
          equipped={equippedWeapons}
          materials={weaponMaterials}
          isEn={isEn}
          onEquip={equipWeapon}
          onForge={forgeWeapon}
        />}
        {inBag && <div className="gear-layout" data-page={page}>
          <div className="gear-side">
            <div className="gear-heading"><h3>{heroName}</h3>{isEn ? 'Lv.' : 'Nv.'} {level}</div>
            <div className="gear-scene">
              <div className="gear-hero" aria-hidden="true"><HeroSprite size={200}/></div>
              {BODY.map(bodyCell)}
            </div>
            <div className="gear-accessories">{ACCESSORIES.map(bodyCell)}</div>
            <Hands loadout={equippedWeapons} isEn={isEn} onSelect={openWeapons}/>
            <button className="gear-shortcut" onClick={() => openWeapons(equippedWeapons.mainHand)}>
              <Swords size={16}/>{weaponsLabel}
            </button>
          </div>
          <div className="gear-main">
            <div className="gear-pack">
              <div className="gear-heading">
                <h3>{bagLabel}</h3>
                <small className={!canUnequip ? 'gear-loss' : ''}>{inventory.length} / {maxSlots}</small>
                <button onClick={handleExpand} disabled={gold < expandCost}>
                  {isEn ? 'Expand' : 'Expandir'} +6 · <Coins size={14}/>{expandCost}
                </button>
              </div>
              <div className="gear-grid" data-sell={sellMode}>
                {inventory.map(item => <ItemCell key={item.id} item={item} isEn={isEn}
                  selected={sellMode ? sellSelectedSet.has(item.id) : selected?.src === 'inventory' && selected.id === item.id}
                  onClick={() => handleInventoryClick(item)}/>)}
                {Array.from({ length: Math.max(0, maxSlots - inventory.length) }, (_, i) =>
                  <div className="gear-cell" aria-hidden="true" key={i}/>)}
              </div>
              <div className="gear-tools">
                <button onClick={optimizeEquipment} title={isEn ? 'Auto-equip best items per slot' : 'Equipa automaticamente os melhores itens por slot'}>
                  {isEn ? 'Optimize' : 'Otimizar'}
                </button>
                <button onClick={() => setAutoSellOpen(o => !o)} aria-expanded={autoSellOpen}
                  data-active={autoSell.enabled}>{autoLabel}</button>
                {!sellMode && <button disabled={!inMarket} onClick={() => {
                  useUIStore.getState().pauseSceneAuto()
                  setSelected(null)
                  setSellMode(true)
                }}
                  title={!inMarket ? (isEn ? 'Only at the market' : 'Somente no mercado') : undefined}>
                  {!inMarket && <LockKeyhole size={13}/>} {sellLabel}
                </button>}
              </div>
              {autoSellOpen && <AutoSellPanel isEn={isEn}/>}
            </div>
            {sellMode ? <div className="gear-detail">
              <p role="status">{isEn ? 'Selected for sale' : 'Selecionados para venda'}: {selectedForSale.length}</p>
              <div className="gear-actions">
                <button onClick={handleCancelSell}>{isEn ? 'Cancel' : 'Cancelar'}</button>
                <button className="gear-primary" onClick={handleConfirmSale} disabled={sellTotal <= 0}>
                  {sellLabel} · <Coins size={15}/>{sellTotal}
                </button>
              </div>
            </div> : selectedItem && target ? <ItemDetail key={selectedItem.id}
              item={selectedItem} slot={target} compared={comparedEquipped}
              equipped={!!selectedEquipKey} isEn={isEn} full={!canUnequip} expand={buySlots}
              onAction={selectedEquipKey ? handleUnequip : handleEquip} onDrop={handleDrop}/>
              : hasEquipBonuses ? equipmentBonusesSummary
              : <p className="gear-empty">{inventory.length ? (isEn ? 'No item selected' : 'Nenhum item selecionado')
                : (isEn ? 'No items yet' : 'Nenhum item ainda')}</p>}
          </div>
        </div>}
        {page === 'chests' && <ChestOpeningPanel
          chests={chests}
          openingChest={openingChest}
          progressMs={chestProgressMs}
          openSeconds={openSeconds}
          autoOpenNextChest={autoOpenNextChest}
          isEn={isEn}
          onStart={startOpeningChest}
          onCancel={cancelOpeningChest}
          onAutoOpenChange={setAutoOpenNextChest}
        />}
      </>}

      {/* ─── Consumables section ─────────────────────────────────────────── */}
      {section === 'consumables' && <div className="gear-consumables">
        {/* Header: label + quickslots */}
        <div className="flex items-center gap-3 mb-3 flex-wrap">
          <p className="text-[9px] text-slate-400 dark:text-slate-600 uppercase tracking-widest font-semibold shrink-0">
            {isEn ? 'Consumables' : 'Consumíveis'} · {consumables.length}/{MAX_CONSUMABLES} {isEn ? 'stacks' : 'pilhas'}
          </p>
          {/* Quickslot strip */}
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-[8px] text-slate-400 dark:text-slate-600 uppercase tracking-widest shrink-0">
              {isEn ? 'Slots:' : 'Atalhos:'}
            </span>
            {quickslots.map((qid, slot) => {
              const qcon = qid ? consumables.find(c => c.id === qid) : null
              const isSelecting = selectedCon !== null
              const itemAuto = !!(qcon && consumableAutoSlots[slot]?.enabled)
              return (
                <button
                  key={slot}
                  onClick={() => {
                    if (isSelecting && selectedCon) {
                      assignQuickslot(slot, selectedCon)
                      setSelectedCon(null)
                    }
                  }}
                  title={qcon ? (isEn ? qcon.nameEn : qcon.name) : (isEn ? `Quickslot ${slot + 1}` : `Atalho ${slot + 1}`)}
                  aria-label={(isEn ? 'Quickslot ' : 'Atalho ') + (slot + 1) + (qcon ? ': ' + (isEn ? qcon.nameEn : qcon.name) + ' ×' + (qcon.qty ?? 1) : '')}
                  style={{ width: 40, height: 40, position: 'relative' }}
                  className={cn(
                    'rounded-lg border-2 flex flex-col items-center justify-center text-[8px] font-bold transition-all shrink-0',
                    qcon
                      ? RARITY_BORDER[qcon.rarity] + ' bg-slate-50 dark:bg-slate-800'
                      : isSelecting
                        ? 'border-indigo-400 dark:border-indigo-500 border-dashed bg-indigo-50/60 dark:bg-indigo-900/20'
                        : 'border-dashed border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/50',
                  )}
                >
                  {qcon
                    ? <><span className="text-base leading-none">{qcon.icon}</span><span className={cn('text-[7px]', RARITY_TEXT[qcon.rarity])}>×{qcon.qty ?? 1}</span>{itemAuto && <span className="absolute top-0.5 right-0.5 w-2 h-2 rounded-full bg-amber-500 border border-white dark:border-slate-800" />}</>
                    : <span className="text-slate-400 dark:text-slate-600">{slot + 1}</span>
                  }
                </button>
              )
            })}
            {selectedCon && (
              <span className="text-[9px] text-indigo-500 dark:text-indigo-400 italic">
                {isEn ? '← pick a slot' : '← escolha um slot'}
              </span>
            )}
          </div>
        </div>

        <div className="mb-3 flex items-center justify-between gap-2">
          <span className="text-[9px] text-slate-400 dark:text-slate-600">
            {isEn ? 'Filters and automation' : 'Filtros e automação'}
          </span>
          <button
            type="button"
            aria-expanded={consumableAutoOpen}
            onClick={() => setConsumableAutoOpen(v => !v)}
            title={isEn ? 'Configure consumable auto-use' : 'Configurar auto-uso de consumiveis'}
            className={cn(
              'h-7 rounded-full px-2 flex items-center gap-1 text-[10px] font-black transition-colors',
              consumableAutoOpen
                ? 'bg-amber-500 text-white'
                : 'bg-slate-200 dark:bg-slate-800 text-slate-500 dark:text-slate-400 hover:bg-slate-300 dark:hover:bg-slate-700',
            )}
          >
            <Settings2 size={15}/>
            <span>Auto</span>
          </button>
        </div>

        {consumableAutoOpen && (
          <div className="mb-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/50 p-3">
            <p className="text-[10px] font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wide mb-2">
              {isEn ? 'Consumable Auto-use' : 'Auto-uso de consumíveis'}
            </p>
            <p className="text-xs mb-2">
              {isEn ? 'Auto repeats until empty. Turn Auto off and on to repeat inherited single doses.'
                : 'O automático repete até acabar. Para repetir uma dose herdada, desligue e religue o automático.'}
            </p>
            <div className="gear-auto-grid">
              {quickslots.map((qid, slot) => {
                const c = qid ? consumables.find(x => x.id === qid) ?? null : null
                const cfg = consumableAutoSlots[slot] ?? { enabled: false, threshold: 0.35 }
                const canAuto = canAutoUseConsumable(c)
                return (
                  <div key={slot} className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900/60 p-2">
                    <div className="flex items-center gap-2">
                      <span className="text-[10px] font-black text-slate-400 w-4">{slot + 1}</span>
                      <span className="text-base leading-none">{c?.icon ?? '-'}</span>
                      <span className="min-w-0 flex-1 truncate text-[11px] font-bold text-slate-700 dark:text-slate-200">
                        {c ? (isEn ? c.nameEn : c.name) : (isEn ? 'Empty' : 'Vazio')}
                      </span>
                      <button
                        type="button"
                        disabled={!canAuto}
                        aria-pressed={cfg.enabled && canAuto}
                        aria-label={`Auto · ${slot + 1}`}
                        onClick={() => setConsumableAutoSlot(slot, { ...cfg, enabled: !cfg.enabled })}
                        className={cn(
                          'rounded-full px-2 py-0.5 text-[9px] font-black transition-colors',
                          cfg.enabled && canAuto
                            ? 'bg-amber-500 text-white'
                            : canAuto
                              ? 'bg-slate-200 dark:bg-slate-700 text-slate-500 dark:text-slate-400 hover:bg-slate-300 dark:hover:bg-slate-600'
                              : 'bg-slate-100 dark:bg-slate-800 text-slate-300 dark:text-slate-600 cursor-not-allowed',
                        )}
                      >
                        Auto
                      </button>
                    </div>
                    <div className="mt-2 flex items-center gap-2">
                      <span className="text-[9px] text-slate-400 dark:text-slate-500 flex-1">
                        {autoThresholdLabel(c, cfg)}{cfg.singleDose && ' · 1×'}
                      </span>
                      {(c?.effect === 'stamina' || c?.effect === 'mana' || c?.effect === 'physicalDamage') && (
                        <select
                          aria-label={(isEn ? 'Threshold ' : 'Limite ') + (slot + 1)}
                          value={cfg.threshold}
                          disabled={!canAuto || !cfg.enabled}
                          onChange={e => setConsumableAutoSlot(slot, { ...cfg, threshold: Number(e.target.value) })}
                          className="h-6 rounded border border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-800 px-1 text-[9px] text-slate-600 dark:text-slate-300 disabled:opacity-40"
                        >
                          <option value={0.25}>25%</option>
                          <option value={0.35}>35%</option>
                          <option value={0.5}>50%</option>
                          <option value={0.7}>70%</option>
                        </select>
                      )}
                    </div>
                  </div>
                )
              })}
            </div>
          </div>
        )}

        <div className="gear-filters">
          <input
            aria-label={isEn ? 'Search consumables' : 'Buscar consumíveis'}
            value={consumableQuery}
            onChange={e => setConsumableQuery(e.target.value)}
            placeholder={isEn ? 'Search consumables' : 'Buscar consumiveis'}
            className="h-8 flex-1 min-w-0 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 text-[11px] text-slate-600 dark:text-slate-300 outline-none focus:border-indigo-400 dark:focus:border-indigo-500"
          />
          <div className="flex gap-2">
            <select
              aria-label={isEn ? 'Effect' : 'Efeito'}
              value={consumableEffectFilter}
              onChange={e => setConsumableEffectFilter(e.target.value as 'all' | ConsumableEffect)}
              className="h-8 min-w-0 flex-1 sm:w-40 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 text-[10px] text-slate-600 dark:text-slate-300 outline-none"
            >
              <option value="all">{isEn ? 'Effect: All' : 'Efeito: Todos'}</option>
              {CONSUMABLE_EFFECTS.map(effect => (
                <option key={effect} value={effect}>{consumableEffectLabel(effect, isEn)}</option>
              ))}
            </select>
            <select
              aria-label={isEn ? 'Rarity' : 'Raridade'}
              value={consumableRarityFilter}
              onChange={e => setConsumableRarityFilter(e.target.value as 'all' | ItemRarity)}
              className="h-8 min-w-0 flex-1 sm:w-36 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 text-[10px] text-slate-600 dark:text-slate-300 outline-none"
            >
              <option value="all">{isEn ? 'Rarity: All' : 'Raridade: Todas'}</option>
              {ALL_RARITIES.map(rarity => (
                <option key={rarity} value={rarity}>{RARITY_LABEL[rarity][isEn ? 1 : 0]}</option>
              ))}
            </select>
          </div>
        </div>

        {/* Consumable cards */}
        {consumables.length === 0 ? (
          <p className="text-center text-[10px] text-slate-400 dark:text-slate-600 italic py-3">
            {isEn ? 'No consumables — buy some at the market!' : 'Sem consumíveis — compre no mercado!'}
          </p>
        ) : filteredConsumables.length === 0 ? (
          <p className="text-center text-[10px] text-slate-400 dark:text-slate-600 italic py-3">
            {isEn ? 'No consumables match the filters.' : 'Nenhum consumivel bate com os filtros.'}
          </p>
        ) : (
          <div className="gear-drinks">
            {filteredConsumables.map(c => {
              const isSel     = selectedCon === c.id
              const qslot     = quickslots.indexOf(c.id)
              const remaining = c.effect !== 'normalizeTile' && (c.cooldownTurns ?? 0) > 0
                ? cooldowns?.[consumableCooldownKey(c.effect)] ?? 0 : 0
              const cooldownId = `inventory-cooldown-${c.id}`
              return (
                <div
                  key={c.id}
                  className={cn(
                    'flex items-center gap-2.5 rounded-xl px-3 py-2 border-2 transition-all',
                    RARITY_BORDER[c.rarity],
                    isSel
                      ? 'bg-indigo-50 dark:bg-indigo-900/20 shadow ring-1 ring-indigo-300 dark:ring-indigo-700'
                      : 'bg-slate-50 dark:bg-slate-800/40',
                  )}
                >
                  {/* Icon */}
                  <span className="text-xl shrink-0">{c.icon}</span>

                  {/* Info */}
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <span className={cn('text-[11px] font-bold', RARITY_TEXT[c.rarity])}>
                        {isEn ? c.nameEn : c.name}
                      </span>
                      <span className="text-[10px]">{RARITY_LABEL[c.rarity][isEn ? 1 : 0]} <strong>×{c.qty ?? 1}</strong></span>
                      {qslot !== -1 && (
                        <span className="text-[8px] font-semibold text-indigo-500 dark:text-indigo-400 bg-indigo-100 dark:bg-indigo-900/30 px-1 rounded">
                          {isEn ? `Q${qslot + 1}` : `A${qslot + 1}`}
                        </span>
                      )}
                    </div>
                    <p className="text-[9px] text-slate-500 dark:text-slate-500 mt-0.5">
                      {c.reserve && (isEn ? 'Next dose · ' : 'Próxima dose · ')}{consumableEffectDesc(c)}
                      {full(c.effect) && (isEn ? ' · Already full' : ' · Recurso cheio')}
                    </p>
                    {remaining > 0 && <p id={cooldownId} className="gear-consumable-cooldown">
                      <Timer size={14} aria-hidden="true"/>
                      {isEn ? `Cooldown: ${remaining} ${remaining === 1 ? 'turn' : 'turns'} left`
                        : `Recarga: ${remaining} ${remaining === 1 ? 'turno restante' : 'turnos restantes'}`}
                    </p>}
                  </div>

                  {/* Actions */}
                  <div className="flex items-center gap-1.5 shrink-0">
                    {/* Assign quickslot */}
                    <button
                      aria-pressed={isSel}
                      aria-label={isEn ? 'Assign to quickslot' : 'Atribuir atalho'}
                      onClick={() => {
                        if (!isSel && qslot < 0 && free >= 0) {
                          assignQuickslot(free, c.id)
                          setSelectedCon(null)
                        } else setSelectedCon(isSel ? null : c.id)
                      }}
                      className={cn(
                        'px-1.5 py-1 rounded text-[9px] font-semibold border transition-colors',
                        isSel
                          ? 'border-indigo-400 bg-indigo-100 dark:bg-indigo-900/40 text-indigo-600 dark:text-indigo-400'
                          : 'border-slate-300 dark:border-slate-600 bg-slate-100 dark:bg-slate-700 text-slate-500 dark:text-slate-400 hover:border-indigo-300 dark:hover:border-indigo-700',
                      )}
                      title={isEn ? 'Assign to quickslot' : 'Atribuir atalho'}
                    >
                      <Keyboard size={17}/>
                    </button>
                    {/* Use */}
                    <button
                      onClick={() => handleUseConsumable(c.id)}
                      disabled={remaining > 0 || full(c.effect)}
                      aria-label={isEn ? `Use ${c.nameEn}` : `Usar ${c.name}`}
                      aria-describedby={remaining > 0 ? cooldownId : undefined}
                      className="px-2 py-1 rounded text-[9px] font-semibold bg-emerald-600 hover:bg-emerald-500 text-white border border-emerald-500 transition-colors"
                    >
                      {isEn ? 'Use' : 'Usar'}
                    </button>
                  </div>
                </div>
              )
            })}
          </div>
        )}
      </div>}
    </div>
  )
}
