import { BookOpenText, FlaskConical, Map, ScrollText, Shirt, Swords, Trophy, Users } from 'lucide-react'
import { useUIStore, type AppTab } from '../store/uiStore'
import { useQuestStore } from '../store/questStore'
import { useSettingsStore } from '../store/settingsStore'

const tabs = {
  battle:      { pt: 'Batalha', en: 'Battle', icon: Swords },
  map:         { pt: 'Mapa', en: 'Map', icon: Map },
  party:       { pt: 'Grupo', en: 'Party', icon: Users },
  equips:      { pt: 'Equipamentos', en: 'Equipment', icon: Shirt, compact: ['Equips', 'Gear'] },
  spells:      { pt: 'Magias', en: 'Spells', icon: BookOpenText },
  consumables: { pt: 'Consumíveis', en: 'Consumables', icon: FlaskConical, compact: ['Itens', 'Items'] },
  quests:      { pt: 'Missões', en: 'Quests', icon: ScrollText },
  achievements: { pt: 'Conquistas', en: 'Achievements', icon: Trophy },
} satisfies Record<AppTab, { pt: string; en: string; icon: typeof Swords; compact?: string[] }>

const keys = Object.keys(tabs) as AppTab[]

export default function GameNav({ mobile = false }: { mobile?: boolean }) {
  const active = useUIStore(s => s.activeTab)
  const select = useUIStore(s => s.setActiveTab)
  const en = useSettingsStore(s => s.lang === 'en')
  const quests = useQuestStore(s => s.quests.filter(q => q.status === 'active').length)
  return (
    <nav id={mobile ? 'bottom-nav' : undefined} className={mobile ? 'ii-nav ii-bottom' : 'ii-nav ii-top'}
      aria-label={en ? 'Game' : 'Jogo'}>
      {keys.map(id => {
        const tab = tabs[id]
        const Icon = tab.icon
        const label = en ? tab.en : tab.pt
        const compact = 'compact' in tab ? tab.compact[en ? 1 : 0] : label
        return <button key={id} type="button" data-tab={id}
          aria-current={id === active ? 'page' : undefined}
          aria-label={mobile && compact !== label ? compact + ': ' + label : label}
          title={label}
          onClick={() => {
            select(id)
            if (id === active) document.querySelector('.ii-tab-content')?.scrollTo({ top: 0, behavior: 'instant' })
            window.scrollTo({ top: 0, behavior: 'instant' })
          }}>
          <Icon size={19} strokeWidth={1.8} aria-hidden="true" />
          <span className={!mobile && label !== compact ? 'ii-wide-label' : undefined}>{mobile ? compact : label}</span>
          {!mobile && label !== compact && <span className="ii-short-label">{compact}</span>}
          {id === 'quests' && quests > 0 && <b>{quests}</b>}
        </button>
      })}
    </nav>
  )
}
