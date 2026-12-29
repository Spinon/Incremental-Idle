import { useInventoryStore } from '../store/inventoryStore'
import type { GameNotif } from '../store/notifStore'
import { useUIStore } from '../store/uiStore'
import { navigateToShortcut } from '../lib/shortcuts'
import { WEAPON_MATERIAL_LABELS } from '../formulas/weapons'
import type { ItemRarity } from '../types/item'
import { level, rarityName } from './gearText'

type Kind = 'level' | 'item' | 'chest' | 'opened' | 'steel' | 'boss' | 'sand' | 'credits' | 'quest' | 'achievement' | 'other'

// The notices carry no type, so the English title tells which one it is.
const KINDS: [RegExp, Kind][] = [[/^Level \d/, 'level'], [/^Item found/, 'item'], [/^Chest found/, 'chest'], [/^Chest opened/, 'opened'],
  [/^Forge material/, 'steel'], [/^Boss defeated/, 'boss'], [/^Word Sand/, 'sand'], [/^Word Bit credits/, 'credits'], [/^Quest Complete/, 'quest'],
  [/chievements? unlocked/, 'achievement']]

const LABELS: Partial<Record<Kind, [pt: string, en: string]>> = {
  level: ['Distribuir', 'Spend points'], chest: ['Ver baús', 'View chests'], steel: ['Ver armas', 'View weapons'],
  item: ['Ver mochila', 'View backpack'], opened: ['Ver mochila', 'View backpack'], boss: ['Ver mochila', 'View backpack'],
}
const TITLES: Partial<Record<Kind, [pt: string, en: string]>> = {
  boss: ['Chefe derrotado!', 'Boss defeated!'], credits: ['Créditos de fragmento', 'Word Bit credits'], quest: ['Missão concluída!', 'Quest complete!'],
}

const page = (id: 'weapons' | 'chests') => () => {
  useUIStore.getState().setActiveTab('equips')
  useInventoryStore.getState().setSellMode(false)
  useUIStore.getState().setInventoryPage(id)
}
const OPEN: Partial<Record<Kind, () => void>> = {
  chest: page('chests'), steel: page('weapons'), item: () => navigateToShortcut('inventory'), opened: () => navigateToShortcut('inventory'),
  boss: () => navigateToShortcut('inventory'), quest: () => navigateToShortcut('inventory'),
}

/** The game writes notices with its own symbols; here they become words. */
function words(text: string, en: boolean) {
  return text
    .replace(/⬡ ([\d.,]+)|([\d.,]+) ⬡/g, (_, a, b) => `${a ?? b} ${en ? 'gold' : 'de ouro'}`)
    .replace(/(\d) ouro\b/g, '$1 de ouro')
    .replace(/(\d) AP\b/g, '$1 de Areia de Palavra').replace(/(\d) WS\b/g, '$1 Word Sand')
    .replace(/(\d) (?:PB|WB)\b/g, `$1 ${en ? 'credits' : 'créditos'}`)
    .replace(/⚒ /g, '').replace(/(T\d) x(\d)/g, '$1 ×$2').replace(/ — /g, ': ').replace(/ {2,}/g, ' ')
    .replace('inventário cheio', 'mochila cheia').replace('inventory full', 'backpack full')
}

export function readNotice(notice: GameNotif, en: boolean) {
  const plain = (title: string) => title.replace(/^[^\p{L}\d]+/u, '')
  const kind = KINDS.find(([test]) => test.test(plain(notice.titleEn)))?.[1] ?? 'other'
  const text = en ? notice.bodyEn : notice.body
  const chest = kind === 'chest' && text.match(/Lv\.(\d+) \((\w+)\)/), steel = kind === 'steel' && text.match(/T\d.*/)
  const better = kind === 'item' && text.includes('* Upgrade!')
  const [rarity, ...name] = text.replace(' * Upgrade!', '').split(' - ')
  return {
    kind,
    title: TITLES[kind]?.[en ? 1 : 0] ?? plain(en ? notice.titleEn : notice.title),
    body: chest ? (en ? `${rarityName(chest[2] as ItemRarity, en)} chest, ${level(+chest[1], en)}` : `Baú ${rarityName(chest[2] as ItemRarity, en).toLowerCase()}, ${level(+chest[1], en)}`)
      : steel ? `${WEAPON_MATERIAL_LABELS[en ? 'en' : 'pt']} ${steel[0].replace(' x', ' ×')}`
      : kind === 'item' && name.length ? `${name.join(' - ')}, ${rarity.toLowerCase()}`
      : words(text, en),
    better,
    label: (action: GameNotif['actions'][number]) => action.kind === 'scroll' && LABELS[kind]?.[en ? 1 : 0] || (en ? action.labelEn : action.label),
    open: OPEN[kind] ?? (() => navigateToShortcut(notice.scrollTo)),
  }
}
