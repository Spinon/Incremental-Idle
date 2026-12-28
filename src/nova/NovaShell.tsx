import { lazy, useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type KeyboardEvent, type ReactNode } from 'react'
import { PictureInPicture2, Settings } from 'lucide-react'
import TabBoundary from '../components/TabBoundary'
import { useMediaQuery } from '../hooks/useMediaQuery'
import MiniBattlePlayer from '../components/MiniBattlePlayer'
import { useBattleStore } from '../store/battleStore'
import { useCloudSaveStore } from '../store/cloudSaveStore'
import { useHeroStore } from '../store/heroStore'
import { useMapStore } from '../store/mapStore'
import { usePartyStore } from '../store/partyStore'
import { useQuestStore } from '../store/questStore'
import { useSettingsStore } from '../store/settingsStore'
import { useUIStore, type AppTab } from '../store/uiStore'
import { useBiomeLight } from './light'
import { mapLink } from './mapLink'
import NovaBelt from './NovaBelt'
import NovaNotices from './NovaNotices'
import NovaRoom from './NovaRoom'
import NovaStage from './NovaStage'
import { usePressHint } from './usePressHint'
import './nova.css'

const MapSection = lazy(() => import('../components/map/MapSection'))
const NovaGear = lazy(() => import('./NovaGear'))
const NovaGrimoire = lazy(() => import('./NovaGrimoire'))
const NovaHero = lazy(() => import('./NovaHero'))
const NovaJournal = lazy(() => import('./NovaJournal'))
const NovaParty = lazy(() => import('./NovaParty'))
const NovaSettings = lazy(() => import('./NovaSettings'))

/** The objects on the post. Each one opens the tabs the game already has. */
const OBJECTS: { tabs: AppTab[]; pt: string; en: string; icon?: number }[] = [
  { tabs: ['battle'], pt: 'Herói', en: 'Hero' },
  { tabs: ['map'], pt: 'Mapa', en: 'Map', icon: 0 },
  { tabs: ['equips', 'consumables'], pt: 'Equipamento', en: 'Gear', icon: 1 },
  { tabs: ['spells'], pt: 'Grimório', en: 'Grimoire', icon: 2 },
  { tabs: ['party'], pt: 'Grupo', en: 'Party', icon: 3 },
  { tabs: ['quests', 'achievements'], pt: 'Diário', en: 'Journal', icon: 4 },
]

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
  // The fight never leaves the stage, so a computer has no mini player. Touch devices keep it for now.
  const touch = !useMediaQuery('(hover: hover) and (pointer: fine)')
  const mini = useUIStore(s => s.showMiniPlayer) && touch
  const toggleMini = useUIStore(s => s.toggleMiniPlayer)
  const skin = useMapStore(s => s.cycle.cosmetics.skin)
  const scene = useMapStore(s => s.scene)
  const free = useHeroStore(s => s.freePoints)
  const quests = useQuestStore(s => s.quests.filter(q => q.status === 'active').length)
  const rescued = usePartyStore(s => s.recruitOffers.length)
  const trial = useBattleStore(s => !!s.trial)
  const alarm = useCloudSaveStore(s => !!s.user && !!(s.error || s.pendingRemote))
  const table = useRef<HTMLDivElement>(null)
  const hint = usePressHint()
  useBiomeLight(paused)

  // The fight is on the stage, so the table opens on the map.
  useLayoutEffect(() => {
    if (useUIStore.getState().activeTab === 'battle') setTab('map')
  }, [setTab])

  // A room takes the table from the map, unless a tile is in hand, and from the room before it.
  // Any other object stays open; the stage leads into the room.
  const inRoom = scene !== 'map'
  // The settings lie over whatever is on the table, and closing them uncovers it.
  const [settings, setSettings] = useState(false)
  const cog = useRef<HTMLButtonElement>(null)
  const [roomOpen, setRoomOpen] = useState(inRoom)
  const wasOpen = useRef(roomOpen)
  wasOpen.current = roomOpen
  useLayoutEffect(() => {
    const open = useUIStore.getState().activeTab
    setRoomOpen(was => inRoom && (was || (open === 'map' && !mapLink.holding)))
    // The room was opened through the battle tab, so the way out is the map.
    if (!inRoom && wasOpen.current && open === 'battle') setTab('map')
  }, [inRoom, scene, interiorKey, setTab])
  // Links from notices and from inside the panels change the tab directly.
  useEffect(() => useUIStore.subscribe((now, before) => {
    if (now.tabRequests === before.tabRequests) return
    setSettings(false)
    setRoomOpen(now.activeTab === 'battle' && useMapStore.getState().scene !== 'map')
  }), [])
  const showRoom = inRoom && roomOpen && !settings
  // Gear and the journal are one sheet each, with their own tabs.
  const sheet = tab === 'consumables' ? 'equips' : tab === 'achievements' ? 'quests' : tab

  const current = OBJECTS.find(o => o.tabs.includes(tab))!
  const lastTab = useRef(new Map<string, AppTab>())
  lastTab.current.set(current.pt, tab)

  function open(object: typeof OBJECTS[number]) {
    if (object === current && !showRoom && !settings) {
      table.current?.scrollTo({ top: 0, behavior: 'smooth' })
      return
    }
    setTab(lastTab.current.get(object.pt) ?? object.tabs[0])
    setRoomOpen(false)
  }

  const openHero = () => { setTab('battle'); setRoomOpen(false) }
  function leaveSettings(event: KeyboardEvent) {
    if (!settings || event.key !== 'Escape' || (event.target as Element).closest('dialog')) return
    setSettings(false)
    cog.current?.focus()
  }
  const cogLabel = en ? 'Settings' : 'Configurações'
  const miniLabel = mini ? (en ? 'Close mini player' : 'Fechar mini player') : (en ? 'Open mini player' : 'Abrir mini player')

  return (
    <div className="ii-shell nv" data-tab-active={settings ? 'settings' : showRoom ? 'battle' : tab} data-mini={mini} data-skin={skin ?? 'default'} style={style} {...hint.events}>
      {children}
      <NovaStage paused={paused} roomOpen={showRoom} onRoom={() => { useUIStore.getState().pauseSceneAuto(); setSettings(false); setRoomOpen(true) }} />
      <div className="nv-corner">
        {touch && <button type="button" id="mini-toggle" onClick={toggleMini} aria-pressed={mini} title={miniLabel} aria-label={miniLabel}>
          <PictureInPicture2 size={19} />
        </button>}
        <button ref={cog} type="button" id="nv-cog" aria-expanded={settings} title={cogLabel} aria-label={cogLabel} onClick={() => setSettings(!settings)} onKeyDown={leaveSettings}>
          <Settings size={22} />{alarm && <b title={en ? 'The account needs you' : 'A conta precisa de você'} />}
        </button>
      </div>

      <nav className="nv-post" aria-label={en ? 'Game' : 'Jogo'}>
        {OBJECTS.map(object => {
          const on = object === current && !showRoom && !settings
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
        {settings && <div className="nv-sheet" data-sheet="settings" onKeyDown={leaveSettings}>
          <TabBoundary isEn={en}><NovaSettings en={en} /></TabBoundary>
        </div>}
        {!showRoom && !settings && <div key={sheet} ref={table} className="nv-sheet" data-sheet={sheet}>
          <TabBoundary isEn={en}>
            {tab === 'battle' && <NovaHero en={en} />}
            {tab === 'map' && <MapSection />}
            {tab === 'party' && <NovaParty />}
            {sheet === 'equips' && <NovaGear />}
            {tab === 'spells' && <NovaGrimoire />}
            {sheet === 'quests' && <NovaJournal />}
          </TabBoundary>
        </div>}
      </main>

      <NovaBelt open={showRoom || settings ? null : tab} onPortrait={openHero} />
      {!showRoom && !trial && <NovaNotices en={en} onHero={openHero} />}
      {touch && <div id="ii-mini-dock" className="ii-mini-dock"><MiniBattlePlayer /></div>}
      {hint.text && <div role="status" className="nv-hint">{hint.text}</div>}
    </div>
  )
}
