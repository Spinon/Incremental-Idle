import { lazy, useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { PictureInPicture2 } from 'lucide-react'
import TabBoundary from '../components/TabBoundary'
import HeroPanel from '../components/HeroPanel'
import SettingsMenu from '../components/SettingsMenu'
import NotifToast from '../components/NotifToast'
import MiniBattlePlayer from '../components/MiniBattlePlayer'
import { saveContext } from '../infrastructure/saveSession'
import { useHeroStore } from '../store/heroStore'
import { useMapStore } from '../store/mapStore'
import { usePartyStore } from '../store/partyStore'
import { useQuestStore } from '../store/questStore'
import { useSettingsStore } from '../store/settingsStore'
import { useUIStore, type AppTab } from '../store/uiStore'
import NovaBelt from './NovaBelt'
import NovaRoom from './NovaRoom'
import NovaStage from './NovaStage'
import { usePressHint } from './usePressHint'
import './nova.css'

const MapSection = lazy(() => import('../components/map/MapSection'))
const InventoryPanel = lazy(() => import('../components/InventoryPanel'))
const SpellbookPanel = lazy(() => import('../components/SpellbookPanel'))
const QuestPanel = lazy(() => import('../components/QuestPanel'))
const AchievementPanel = lazy(() => import('../components/AchievementPanel'))
const PartyPanel = lazy(() => import('../components/PartyPanel'))
const SandboxControls = lazy(() => import('../components/SandboxControls'))

/** The objects on the post. Each one opens the tabs the game already has. */
const OBJECTS: { tabs: AppTab[]; pt: string; en: string; icon?: number }[] = [
  { tabs: ['battle'], pt: 'Herói', en: 'Hero' },
  { tabs: ['map'], pt: 'Mapa', en: 'Map', icon: 0 },
  { tabs: ['equips', 'consumables'], pt: 'Equipamento', en: 'Gear', icon: 1 },
  { tabs: ['spells'], pt: 'Grimório', en: 'Grimoire', icon: 2 },
  { tabs: ['party'], pt: 'Grupo', en: 'Party', icon: 3 },
  { tabs: ['quests', 'achievements'], pt: 'Diário', en: 'Journal', icon: 4 },
]
const TAB_NAMES: Partial<Record<AppTab, [string, string]>> = {
  equips: ['Equipamentos', 'Equipment'], consumables: ['Consumíveis', 'Consumables'],
  quests: ['Missões', 'Quests'], achievements: ['Conquistas', 'Achievements'],
}

interface Props {
  paused: boolean
  /** Remounts a room when the hero moves straight to another one. */
  interiorKey: string | null
  style: CSSProperties
  children: ReactNode
}

export default function NovaShell({ paused, interiorKey, style, children }: Props) {
  const en = useSettingsStore(s => s.lang === 'en')
  const tab = useUIStore(s => s.activeTab)
  const setTab = useUIStore(s => s.setActiveTab)
  const mini = useUIStore(s => s.showMiniPlayer)
  const toggleMini = useUIStore(s => s.toggleMiniPlayer)
  const skin = useMapStore(s => s.cycle.cosmetics.skin)
  const scene = useMapStore(s => s.scene)
  const free = useHeroStore(s => s.freePoints)
  const quests = useQuestStore(s => s.quests.filter(q => q.status === 'active').length)
  const rescued = usePartyStore(s => s.recruitOffers.length)
  const table = useRef<HTMLDivElement>(null)
  const hint = usePressHint()

  // The fight is on the stage, so the table opens on the map.
  useLayoutEffect(() => {
    document.documentElement.classList.add('nova')
    if (useUIStore.getState().activeTab === 'battle') setTab('map')
    return () => document.documentElement.classList.remove('nova')
  }, [setTab])

  // A room takes the table from the hero sheet, as it took the battle tab, and going home
  // from the map opens the house. Any other object stays open; the stage leads back.
  const inRoom = scene !== 'map'
  const [roomOpen, setRoomOpen] = useState(inRoom)
  useEffect(() => {
    const open = useUIStore.getState().activeTab
    setRoomOpen(inRoom && (open === 'battle' || (scene === 'home' && open === 'map')))
  }, [inRoom, scene, interiorKey])
  // Links from notices and from inside the panels change the tab directly.
  useEffect(() => useUIStore.subscribe((now, before) => {
    if (now.tabRequests === before.tabRequests) return
    setRoomOpen(now.activeTab === 'battle' && useMapStore.getState().scene !== 'map')
  }), [])
  const showRoom = inRoom && roomOpen

  const current = OBJECTS.find(o => o.tabs.includes(tab))!
  const lastTab = useRef(new Map<string, AppTab>())
  lastTab.current.set(current.pt, tab)

  function open(object: typeof OBJECTS[number]) {
    if (object === current && !showRoom) {
      table.current?.scrollTo({ top: 0, behavior: 'smooth' })
      return
    }
    setTab(lastTab.current.get(object.pt) ?? object.tabs[0])
    setRoomOpen(false)
  }

  const miniLabel = mini ? (en ? 'Close mini player' : 'Fechar mini player') : (en ? 'Open mini player' : 'Abrir mini player')

  return (
    <div className="ii-shell nv" data-tab-active={showRoom ? 'battle' : tab} data-mini={mini} data-skin={skin ?? 'default'} style={style} {...hint.events}>
      {children}
      <NovaStage paused={paused} roomOpen={showRoom} onRoom={() => { useUIStore.getState().pauseSceneAuto(); setRoomOpen(true) }} />
      <div className="nv-corner">
        {saveContext.slot !== 'default' && <b>{saveContext.slot.toUpperCase()}</b>}
        <button type="button" id="mini-toggle" onClick={toggleMini} aria-pressed={mini} title={miniLabel} aria-label={miniLabel}>
          <PictureInPicture2 size={19} />
        </button>
        <SettingsMenu><TabBoundary isEn={en}><SandboxControls /></TabBoundary></SettingsMenu>
      </div>

      <nav className="nv-post" aria-label={en ? 'Game' : 'Jogo'}>
        {OBJECTS.map(object => {
          const on = object === current && !showRoom
          const [key] = object.tabs
          return (
            <button key={key} type="button" data-tab={key} aria-current={on ? 'page' : undefined} onClick={() => open(object)}>
              {object.icon === undefined
                ? <i className="nv-face" aria-hidden="true" />
                : <i className="nv-icon" style={{ '--i': object.icon } as CSSProperties} aria-hidden="true" />}
              <span>{en ? object.en : object.pt}</span>
              {key === 'battle' && free > 0 && <b>+{free}</b>}
              {key === 'quests' && quests > 0 && <b data-count>{quests}</b>}
              {key === 'party' && rescued > 0 && <b>{rescued}</b>}
            </button>
          )
        })}
      </nav>

      <main className="nv-table">
        {inRoom && <div className="nv-sheet" hidden={!showRoom}><NovaRoom interiorKey={interiorKey} /></div>}
        {!showRoom && current.tabs.length > 1 && (
          <div className="nv-tabs" role="group" aria-label={en ? current.en : current.pt}>
            {current.tabs.map(id => (
              <button key={id} type="button" aria-pressed={id === tab} onClick={() => setTab(id)}>{TAB_NAMES[id]![en ? 1 : 0]}</button>
            ))}
          </div>
        )}
        {!showRoom && <div key={tab} ref={table} className="nv-sheet" data-sheet={tab}>
          <TabBoundary isEn={en}>
            {tab === 'battle' && <HeroPanel sheet />}
            {tab === 'map' && <MapSection />}
            {tab === 'party' && <PartyPanel />}
            {tab === 'equips' && <InventoryPanel section="equips" />}
            {tab === 'consumables' && <InventoryPanel section="consumables" />}
            {tab === 'spells' && <SpellbookPanel />}
            {tab === 'quests' && <QuestPanel />}
            {tab === 'achievements' && <AchievementPanel />}
          </TabBoundary>
        </div>}
      </main>

      <NovaBelt onPortrait={() => { setTab('battle'); setRoomOpen(false) }} />
      {!showRoom && <NotifToast />}
      <div id="ii-mini-dock" className="ii-mini-dock"><MiniBattlePlayer /></div>
      {hint.text && <div role="status" className="nv-hint">{hint.text}</div>}
    </div>
  )
}
