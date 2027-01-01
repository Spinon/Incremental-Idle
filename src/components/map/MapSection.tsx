import { ChevronDown, ChevronUp, Footprints, Hand, Heart, House, LocateFixed, Map as MapIcon, Minus, Plus, Scan, Shield, Sword, Waypoints, X } from 'lucide-react'
import './map-controls.css'
import { previewEnragedLevel, stableMonsterForTile } from '../../modules/world/encounters'
import { useHeroStats } from '../../lib/heroDerived'
import { useState, useEffect, useLayoutEffect, useMemo, useRef } from 'react'
import { liveFight } from '../../modules/fight/combat'
import { MAX_AUTO_GAP, autoTileLimit } from '../../modules/world/exploration'
import { useMapStore, gridKey, getVisionRadius } from '../../store/mapStore'
import { useBattleStore } from '../../store/battleStore'
import { useHeroStore } from '../../store/heroStore'
import { useInventoryStore } from '../../store/inventoryStore'
import { useQuestStore } from '../../store/questStore'
import { useUIStore } from '../../store/uiStore'
import { usePartyStore } from '../../store/partyStore'
import { getMaxDeck } from '../../formulas/derived'
import { estimateMonster, MONSTER_RARITY_LABEL, MONSTER_RARITY_LABEL_EN, MONSTER_RARITY_COLOR } from '../../formulas/monsters'
import { MONSTER_MAP, MONSTERS, monsterName } from '../../data/monsters'
import { TRAIT_INFO } from '../../data/traits'
import { useT } from '../../i18n/useT'
import { useSettingsStore } from '../../store/settingsStore'
import { mapCellAt } from './mapInput'
import DragGhost from './DragGhost'
import { useActiveInterruption } from '../../hooks/activeInterruption'
import { NOVA } from '../../lib/nova'
import FarPlace from '../../nova/FarPlace'
import { mapLink } from '../../nova/mapLink'
import { tileScaling } from '../../modules/world/tileScaling'
import TileCounter from './TileCounter'
import MapViewport, { baseTileSize } from './MapViewport'
import TileDeck from './TileDeck'
import { cn } from '../../lib/utils'
import { partySlotColor } from '../../lib/partySlots'
import type { PlacedTile, TileContent } from '../../types/map'
import type { MonsterRarity } from '../../types/monster'
import type { QuestMapMarker, QuestObjectiveExtermination } from '../../types/quest'

const ZOOM_MIN = 0.30
const ZOOM_MAX = 2.50
const ZOOM_STEP = 0.05
const MAP_VIEWPORT_HEIGHT = 468
const FOLLOW_RESUME_DELAY_MS = 5000

function clampZoom(z: number) {
  return Math.round(Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, z)) * 100) / 100
}

function adaptiveFollowZoom(tilesPlaced: number) {
  const zoomOutSteps = Math.floor(Math.max(0, tilesPlaced) / 25)
  return clampZoom(Math.max(0.5, 1 - zoomOutSteps * 0.05))
}

function levelColor(tileLv: number, heroLv: number): string {
  const diff = tileLv - heroLv
  if (diff <= -3) return 'text-green-400'
  if (diff <= 2)  return 'text-yellow-300'
  if (diff <= 5)  return 'text-orange-400'
  return 'text-red-400'
}

export default function MapSection() {
  const mapRef = useRef<HTMLDivElement>(null)
  const [drag, setDrag] = useState<{ id: string; pointer: number } | null>(null)
  const draggingId = drag?.id ?? null
  const [selectedDeckId, setSelectedDeckId] = useState<string | null>(null)
  const [zoom,        setZoom]        = useState(1.0)
  // The journal opens the map on the place of a quest.
  const asked = __UI_NOVA__ && NOVA ? mapLink.at : null
  const [cameraPos,   setCameraPos]   = useState(asked ?? { x: 0, y: 0 })
  const [selectedPos, setSelectedPos] = useState<{ x: number; y: number } | null>(asked)
  const [cameraMode,  setCameraMode]  = useState<'follow' | 'free'>(asked ? 'free' : 'follow')
  useEffect(() => { if (__UI_NOVA__) mapLink.at = null }, [])
  const [followInterrupted, setFollowInterrupted] = useState(false)
  const [followResumeStartedAt, setFollowResumeStartedAt] = useState<number | null>(null)
  const [followResumeProgress, setFollowResumeProgress] = useState(0)

  const grid           = useMapStore(s => s.grid)
  const followResumeTimer = useRef<number | null>(null)
  const followResumeFrame = useRef<number | null>(null)

  // Reset camera state when a new journey resets the grid to the origin
  const gridSize = Object.keys(grid).length
  useEffect(() => {
    if (gridSize === 1) {
      if (followResumeTimer.current != null) {
        window.clearTimeout(followResumeTimer.current)
        followResumeTimer.current = null
      }
      setCameraPos({ x: 0, y: 0 })
      setZoom(1.0)
      setCameraMode('follow')
      setFollowInterrupted(false)
      setFollowResumeStartedAt(null)
      setFollowResumeProgress(0)
    }
  }, [gridSize])

  const deck           = useMapStore(s => s.deck)
  const playerPos      = useMapStore(s => s.playerPos)
  const destination    = useMapStore(s => s.destination)
  const deckAccum      = useMapStore(s => s.deckAccum)
  const sightedCells   = useMapStore(s => s.sightedCells)
  const autoExplore    = useMapStore(s => s.autoExplore)
  const autoGap        = useMapStore(s => s.autoLevelGap)
  const tilesPlaced    = useMapStore(s => s.tilesPlaced)
  const placeTile      = useMapStore(s => s.placeTile)
  const normalizePlacedTileLevel = useMapStore(s => s.normalizePlacedTileLevel)
  const normalizeDeckTileLevel = useMapStore(s => s.normalizeDeckTileLevel)
  const setDestination = useMapStore(s => s.setDestination)
  const teleportToBlueTower = useMapStore(s => s.teleportToBlueTower)
  const inBlueTower = useMapStore(s => s.scene === 'tower')
  const inLiveFight = useBattleStore(liveFight)
  const setAutoExplore = useMapStore(s => s.setAutoExplore)
  const setAutoGap     = useMapStore(s => s.setAutoLevelGap)
  const goHome         = useMapStore(s => s.goHome)
  const teleportSelecting = useUIStore(s => s.blueTowerTeleportSelecting)
  const teleportOrigin = useUIStore(s => s.blueTowerTeleportOrigin)
  const setTeleportSelecting = useUIStore(s => s.setBlueTowerTeleportSelecting)
  const setTeleportOrigin = useUIStore(s => s.setBlueTowerTeleportOrigin)
  const pauseSceneAuto = useUIStore(s => s.pauseSceneAuto)
  const pendingNormalizeId = useUIStore(s => s.pendingTileNormalizeConsumableId)
  const setPendingNormalizeId = useUIStore(s => s.setPendingTileNormalizeConsumableId)
  const removeConsumable = useInventoryStore(s => s.removeConsumable)

  const followZoom = useMemo(() => adaptiveFollowZoom(tilesPlaced), [tilesPlaced])
  const eventFocus = useActiveInterruption()?.focus
  const isFollowActive = !eventFocus && cameraMode === 'follow' && !followInterrupted

  useEffect(() => {
    return () => {
      if (followResumeTimer.current != null) window.clearTimeout(followResumeTimer.current)
      if (followResumeFrame.current != null) window.cancelAnimationFrame(followResumeFrame.current)
    }
  }, [])

  useEffect(() => {
    if (!followInterrupted || followResumeStartedAt == null) {
      setFollowResumeProgress(0)
      return
    }

    const tick = () => {
      const elapsed = Date.now() - followResumeStartedAt
      setFollowResumeProgress(Math.min(1, elapsed / FOLLOW_RESUME_DELAY_MS))
      followResumeFrame.current = window.requestAnimationFrame(tick)
    }

    tick()
    return () => {
      if (followResumeFrame.current != null) {
        window.cancelAnimationFrame(followResumeFrame.current)
        followResumeFrame.current = null
      }
    }
  }, [followInterrupted, followResumeStartedAt])

  useEffect(() => {
    if (!isFollowActive) return
    setCameraPos({ x: playerPos.x, y: playerPos.y })
    setZoom(followZoom)
  }, [followZoom, isFollowActive, playerPos.x, playerPos.y])

  function resumeFollowNow() {
    if (followResumeTimer.current != null) {
      window.clearTimeout(followResumeTimer.current)
      followResumeTimer.current = null
    }
    setCameraMode('follow')
    setFollowInterrupted(false)
    setFollowResumeStartedAt(null)
    setFollowResumeProgress(0)
    setCameraPos({ x: playerPos.x, y: playerPos.y })
    setZoom(followZoom)
  }

  function switchToFreeCamera() {
    if (followResumeTimer.current != null) {
      window.clearTimeout(followResumeTimer.current)
      followResumeTimer.current = null
    }
    setCameraMode('free')
    setFollowInterrupted(false)
    setFollowResumeStartedAt(null)
    setFollowResumeProgress(0)
  }

  useEffect(() => {
    if (!__UI_NOVA__) return
    mapLink.holding = !!(draggingId || selectedDeckId || pendingNormalizeId)
    return () => { mapLink.holding = false }
  }, [draggingId, selectedDeckId, pendingNormalizeId])

  useLayoutEffect(() => {
    if (!eventFocus) return
    switchToFreeCamera()
    setCameraPos(eventFocus)
    setSelectedPos(eventFocus)
    setDrag(null)
    setSelectedDeckId(null)
    const viewport = mapRef.current?.querySelector('.ii-map-viewport')
    if (!viewport) return
    // Keep the landmark centred while showing where the player can extend the trail.
    const { clientWidth: width, clientHeight: height } = viewport
    let size = 0
    for (const tile of Object.values(useMapStore.getState().grid)) {
      const cols = 2 * Math.abs(tile.x - eventFocus.x) + 3
      const rows = 2 * Math.abs(tile.y - eventFocus.y) + 3
      size = Math.max(size, Math.min(width / cols, height / rows))
    }
    setZoom(clampZoom(Math.min(1, size / baseTileSize(width))))
    viewport.scrollIntoView({ block: 'center', behavior: 'instant' })
  }, [eventFocus])

  function handleCameraModeToggle() {
    if (isFollowActive) switchToFreeCamera()
    else resumeFollowNow()
  }

  function handleManualMapInput() {
    if (cameraMode !== 'follow') return
    setFollowResumeStartedAt(Date.now())
    setFollowResumeProgress(0)
    setFollowInterrupted(true)
    if (followResumeTimer.current != null) window.clearTimeout(followResumeTimer.current)
    followResumeTimer.current = window.setTimeout(() => {
      followResumeTimer.current = null
      setFollowInterrupted(false)
      setFollowResumeStartedAt(null)
    }, FOLLOW_RESUME_DELAY_MS)
  }

  // Automatic placement or a new journey can remove a held piece.
  useEffect(() => {
    if (draggingId && !deck.some(tile => tile.id === draggingId)) setDrag(null)
    if (selectedDeckId && !deck.some(tile => tile.id === selectedDeckId)) setSelectedDeckId(null)
  }, [deck, draggingId, selectedDeckId])

  function place(id: string, x: number, y: number) {
    handleManualMapInput()
    if (placeTile(id, x, y)) setSelectedDeckId(null)
  }

  useEffect(() => {
    const cancel = () => setDrag(null)
    const escape = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return
      setDrag(null)
      setSelectedDeckId(null)
    }
    window.addEventListener('blur', cancel)
    window.addEventListener('keydown', escape)
    return () => {
      window.removeEventListener('blur', cancel)
      window.removeEventListener('keydown', escape)
    }
  }, [])

  const heroLevel = useHeroStore(s => s.level)
  const lang = useSettingsStore(s => s.lang)
  const tileLimit = autoTileLimit(heroLevel, autoGap)
  const limitText = tileLimit === undefined
    ? (lang === 'en' ? 'No limit' : 'Sem limite')
    : `+${autoGap} · ${lang === 'en' ? 'Lv.' : 'Nv.'} ${tileLimit}`
  const partySlots = usePartyStore(s => s.slots)
  const knownPartyNpcs = usePartyStore(s => s.knownNpcs)
  const partyMarkers = partySlots
    .filter(slot => slot.mode === 'explore' && slot.memberId)
    .flatMap(slot => {
      const npc = knownPartyNpcs.find(n => n.id === slot.memberId)
      if (!npc?.explorerPos) return []
      return [{
        id: npc.id,
        name: npc.name,
        nameEn: npc.nameEn,
        class: npc.class,
        color: partySlotColor(slot.id),
        slotId: slot.id,
        x: npc.explorerPos.x,
        y: npc.explorerPos.y,
      }]
    })
  const { derived } = useHeroStats()
  const t       = useT()

  const maxDeck = getMaxDeck(derived.vision)

  const inDungeon = useMapStore(s => !!s.dungeonRun)
  const biome = useMapStore(s => s.biome)
  const guardianDefeated = useMapStore(s => s.guardianDefeated)
  const scaling = tileScaling({ biome, guardianDefeated, tilesPlaced })
  const allQuests    = useQuestStore(s => s.quests)
  const questMarkers = useMemo<QuestMapMarker[]>(() => {
    const markers: QuestMapMarker[] = []
    if (inDungeon) return markers
    for (const q of allQuests) {
      if (q.status !== 'active' || (q.biome ?? 'forest') !== biome) continue
      const obj = q.objective
      if (obj.type === 'escort') {
        if (!obj.reached)
          markers.push({ x: obj.targetX, y: obj.targetY, kind: 'escort', difficulty: q.difficulty, label: q.title })
      } else if (obj.type === 'delivery') {
        if (!obj.reached)
          markers.push({ x: obj.targetX, y: obj.targetY, kind: 'delivery', difficulty: q.difficulty, label: q.title })
      } else if (obj.type === 'bounty') {
        if (!obj.defeated)
          markers.push({ x: obj.targetX, y: obj.targetY, kind: 'bounty', difficulty: q.difficulty, label: obj.targetName })
      } else if (obj.type === 'extermination') {
        const o = obj as QuestObjectiveExtermination
        if (o.killed < o.required) {
          markers.push({ x: o.centerX, y: o.centerY, kind: 'extermination_center', difficulty: q.difficulty, label: q.title })
          for (let dy = -o.radius; dy <= o.radius; dy++) {
            for (let dx = -o.radius; dx <= o.radius; dx++) {
              if ((dx !== 0 || dy !== 0) && Math.max(Math.abs(dx), Math.abs(dy)) <= o.radius)
                markers.push({ x: o.centerX + dx, y: o.centerY + dy, kind: 'extermination_area', difficulty: q.difficulty, label: '' })
            }
          }
        }
      }
    }
    return markers
  }, [allQuests, biome, inDungeon])

  const selectedTile = selectedPos ? (grid[gridKey(selectedPos.x, selectedPos.y)] ?? null) : null
  const selectedSight = selectedPos && !selectedTile
    ? (sightedCells[gridKey(selectedPos.x, selectedPos.y)] ?? null)
    : null
  const playerKey = gridKey(playerPos.x, playerPos.y)
  const playerTile = grid[playerKey]
  const playerIsOnBlueTower = playerTile?.content.type === 'blueTower' && playerTile.explored
  const teleportOriginKey = teleportSelecting && teleportOrigin ? gridKey(teleportOrigin.x, teleportOrigin.y) : null
  const teleportDestinationKeys = useMemo(() => {
    if (!inBlueTower || inLiveFight) return
    const keys = new Set<string>()
    for (const [key, tile] of Object.entries(grid)) {
      if (tile.content.type === 'blueTower' && tile.explored && key !== teleportOriginKey && key !== playerKey) {
        keys.add(key)
      }
    }
    return keys
  }, [grid, playerKey, teleportOriginKey, inBlueTower, inLiveFight])
  const teleportDestinationCount = teleportDestinationKeys?.size ?? 0

  useEffect(() => {
    if (!teleportSelecting || !teleportOrigin) return
    setSelectedPos(teleportOrigin)
    setCameraPos(teleportOrigin)
  }, [teleportOrigin, teleportSelecting])

  // Vision radius (same formula as MapViewport)
  const visRadius = getVisionRadius(derived.vision)

  function handleTileClick(x: number, y: number) {
    if (pendingNormalizeId) {
      if (normalizePlacedTileLevel(x, y, heroLevel)) {
        removeConsumable(pendingNormalizeId)
        setPendingNormalizeId(null)
        setSelectedPos({ x, y })
      }
      return
    }

    if (teleportSelecting) {
      if (teleportDestinationKeys?.has(gridKey(x, y)) && teleportToBlueTower(x, y)) {
        setSelectedPos({ x, y })
        setCameraPos({ x, y })
        setTeleportSelecting(false)
        setTeleportOrigin(null)
      }
      return
    }

    if (selectedPos?.x === x && selectedPos?.y === y) {
      if (grid[gridKey(x, y)]) setDestination(x, y)
    } else {
      setSelectedPos({ x, y })
    }
  }

  function handleGoToSelected() {
    if (!selectedPos) return
    if (!grid[gridKey(selectedPos.x, selectedPos.y)]) return
    setDestination(selectedPos.x, selectedPos.y)
  }

  function startBlueTowerTeleportSelection() {
    if (!playerIsOnBlueTower) return
    pauseSceneAuto()
    useMapStore.getState().holdBlueTower()
    const origin = { x: playerPos.x, y: playerPos.y }
    setTeleportOrigin(origin)
    setTeleportSelecting(true)
    setSelectedPos(origin)
    setCameraPos(origin)
  }

  function cancelBlueTowerTeleportSelection() {
    pauseSceneAuto()
    useMapStore.getState().holdBlueTower()
    setTeleportSelecting(false)
    setTeleportOrigin(null)
    // The choice started in the tower, so giving up leads back there.
    if (__UI_NOVA__ && NOVA) useUIStore.getState().setActiveTab('battle')
    const origin = teleportOrigin ?? { x: playerPos.x, y: playerPos.y }
    setSelectedPos(origin)
    setCameraPos(origin)
  }

  function handleEnemySelect(x: number, y: number) {
    if (!grid[gridKey(x, y)]) return
    handleManualMapInput()
    setDestination(x, y)
    setSelectedPos({ x, y })
    setCameraPos({ x, y })
  }

  const en = lang === 'en'
  const teleportCountLabel = en
    ? `${teleportDestinationCount} ${teleportDestinationCount === 1 ? 'tower available' : 'towers available'}`
    : `${teleportDestinationCount} ${teleportDestinationCount === 1 ? 'torre disponível' : 'torres disponíveis'}`
  const modes = {
    manual: { next: 'move', label: 'Manual', icon: Hand },
    move: { next: 'full', label: en ? 'Auto move' : 'Mover', icon: Footprints },
    full: { next: 'manual', label: en ? 'Full auto' : 'Automático', icon: Waypoints },
  } as const
  const mode = modes[autoExplore]
  const cameraLabel = isFollowActive
    ? (en ? 'Following the player' : 'Seguindo o jogador')
    : (en ? 'Free camera' : 'Câmera livre')

  const markPrompt = pendingNormalizeId && (
    <>
      <p role="status" className="flex-1">
        {en ? 'Choose a map or deck tile' : 'Escolha uma peça do mapa ou do deck'}
      </p>
      <button type="button" onClick={() => setPendingNormalizeId(null)} className="px-2">
        {en ? 'Cancel' : 'Cancelar'}
      </button>
    </>
  )

  function adjustZoom(direction: number) {
    handleManualMapInput()
    setZoom(z => clampZoom(z + direction * ZOOM_STEP))
  }

  return (
    <div ref={mapRef} className="ii-map" data-selecting={teleportSelecting}>
      <div className="ii-map-tools ii-map-heading">
        <h2><MapIcon size={19} />{t.map}</h2>
        <TileCounter count={tilesPlaced} scaling={scaling} en={en} />
        <button onClick={goHome} aria-label={t.goHome} title={t.goHome}><House size={17} /></button>
        <button onClick={handleCameraModeToggle} title={cameraLabel} aria-label={cameraLabel} aria-pressed={isFollowActive}>
          {isFollowActive ? <LocateFixed size={18} /> : <Scan size={18} />}
          {cameraMode === 'follow' && followInterrupted && (
            <span className="absolute left-0 bottom-0 h-0.5 bg-sky-400" style={{ width: `${Math.round(followResumeProgress * 100)}%` }} />
          )}
        </button>
        <div className="ii-map-zoom">
          <button onClick={() => adjustZoom(-1)} disabled={zoom <= ZOOM_MIN} title={en ? 'Zoom out' : 'Afastar'}><Minus size={16} /></button>
          <span>{Math.round(zoom * 100)}%</span>
          <button onClick={() => adjustZoom(1)} disabled={zoom >= ZOOM_MAX} title={en ? 'Zoom in' : 'Aproximar'}><Plus size={16} /></button>
        </div>
      </div>
      <div className="ii-map-tools ii-map-explore">
        {/* Keep the target prompt out of the map and enemy overlays. */}
        {NOVA && markPrompt ? markPrompt : NOVA ? <div className="ii-map-modes" role="group" aria-label={en ? 'Exploration' : 'Exploração'}>
          {(['manual', 'move', 'full'] as const).map(id => {
            const { icon: Icon, label } = modes[id]
            return <button key={id} type="button" title={label} aria-label={label} aria-pressed={autoExplore === id} onClick={() => setAutoExplore(id)}><Icon size={16} />{label}</button>
          })}
        </div> : <button onClick={() => setAutoExplore(mode.next)} data-mode={autoExplore}
          title={`${en ? 'Switch to' : 'Mudar para'} ${modes[mode.next].label}`}>
          <mode.icon size={16} />{mode.label}
        </button>}
        {!(NOVA && markPrompt) && autoExplore !== 'manual' && (
          <label className="ii-map-risk" data-risk={autoGap !== 0}>
            {en ? 'Tile limit' : 'Limite da peça'}
            <input
              type="range" min={0} max={MAX_AUTO_GAP + 1} step={1}
              value={autoGap ?? MAX_AUTO_GAP + 1}
              aria-label={en ? 'Auto-explore level difference' : 'Diferença de nível na exploração automática'}
              aria-valuetext={limitText}
              onChange={e => {
                const value = e.currentTarget.valueAsNumber
                setAutoGap(value > MAX_AUTO_GAP ? null : value)
              }}
            />
            <span>{limitText}</span>
          </label>
        )}
      </div>

      {/* ── Main: viewport + sidebar ── */}
      <div className="ii-map-layout">
        {/* Left: map viewport + tile info + deck */}
        <div className="flex-1 min-w-0 flex flex-col gap-2">
          <MapViewport
            encounterTiles={scaling.effective}
            grid={grid}
            sightedCells={sightedCells}
            playerPos={playerPos}
            destination={destination}
            selectedPos={teleportSelecting ? null : selectedPos}
            teleportOriginKey={teleportOriginKey}
            teleportDestinationKeys={teleportSelecting ? teleportDestinationKeys : undefined}
            vision={derived.vision}
            zoom={zoom}
            cameraPos={cameraPos}
            draggingId={draggingId}
            draggedTile={deck.find(tile => tile.id === (draggingId ?? selectedDeckId)) ?? null}
            selectedDeckId={selectedDeckId}
            questMarkers={questMarkers}
            partyMarkers={partyMarkers}
            onDrop={place}
            onPlaceSelected={(x, y) => { if (selectedDeckId) place(selectedDeckId, x, y) }}
            onTileClick={handleTileClick}
            onCameraChange={(x, y) => setCameraPos({ x, y })}
            onZoom={dir => setZoom(z => clampZoom(z + dir * ZOOM_STEP))}
            onZoomChange={nextZoom => {
              const appliedZoom = clampZoom(nextZoom)
              setZoom(appliedZoom)
              return appliedZoom
            }}
            onUserInteraction={handleManualMapInput}
          />

          {/* Tile info panel — shows below viewport when a tile is selected */}
          {teleportSelecting ? (
            <div className="flex flex-wrap items-center gap-2 rounded-lg border border-sky-400/30 bg-sky-50 p-2 dark:bg-sky-950/25">
              <div role="status" className="min-w-0 flex-1">
                <p className="text-sm font-semibold text-sky-800 dark:text-sky-300">
                  {en ? 'Choose another Blue Tower' : 'Escolha outra Torre Azul'}
                </p>
                <p className="text-xs text-slate-700 dark:text-slate-300 tabular-nums">
                  {teleportOrigin && `${en ? 'Origin' : 'Origem'} (${teleportOrigin.x}, ${teleportOrigin.y}) · `}
                  {teleportCountLabel}
                </p>
              </div>
              <button
                type="button"
                onClick={cancelBlueTowerTeleportSelection}
                className="shrink-0 rounded-md border border-amber-600/60 px-2 py-1.5 text-xs font-semibold text-amber-800 hover:bg-amber-500/10 dark:text-amber-200"
              >
                {en ? 'Cancel' : 'Cancelar'}
              </button>
            </div>
          ) : selectedPos && !eventFocus && (
            <div className="ii-map-place rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/50 p-3">
              {NOVA && <button type="button" className="ii-map-place-close" aria-label={en ? 'Close' : 'Fechar'} onClick={() => setSelectedPos(null)}><X size={18} /></button>}
              <ActiveTileInfoPanel
                pos={selectedPos}
                tile={selectedTile}
                sight={selectedSight}
                heroLevel={heroLevel}
                tilesPlaced={scaling.effective}
                isDestination={!!(destination?.x === selectedPos.x && destination?.y === selectedPos.y)}
                canUseBlueTowerTeleport={teleportDestinationCount > 0 && playerIsOnBlueTower && selectedPos.x === playerPos.x && selectedPos.y === playerPos.y}
                onGo={handleGoToSelected}
                onTeleport={() => {
                  if (!playerIsOnBlueTower || selectedPos.x !== playerPos.x || selectedPos.y !== playerPos.y) return
                  startBlueTowerTeleportSelection()
                }}
              />
            </div>
          )}

          {!NOVA && markPrompt && <div className="ii-map-tools">{markPrompt}</div>}

          {drag && <DragGhost pointerId={drag.pointer} tile={deck.find(tile => tile.id === draggingId)} dungeon={inDungeon} map={mapRef.current}
            onEdge={(dx, dy, width) => {
              const size = Math.round(baseTileSize(width) * zoom)
              setCameraPos(at => ({ x: at.x + dx / size, y: at.y + dy / size }))
            }} />}
          <TileDeck
            dungeon={inDungeon}
            deck={deck}
            deckAccum={deckAccum}
            moveSpeed={derived.moveSpeed}
            maxDeck={maxDeck}
            tilesPlaced={tilesPlaced}
            selectedId={selectedDeckId}
            activePointer={drag?.pointer}
            onDragStart={(id, pointer) => setDrag({ id, pointer })}
            onRelease={(id, x, y) => {
              const cell = mapCellAt(mapRef.current, x, y)
              if (cell && !pendingNormalizeId && !teleportSelecting) place(id, cell.x, cell.y)
            }}
            onDragEnd={() => setDrag(null)}
            onSelect={(id) => {
              if (pendingNormalizeId) {
                if (normalizeDeckTileLevel(id, heroLevel)) {
                  removeConsumable(pendingNormalizeId)
                  setPendingNormalizeId(null)
                  setSelectedDeckId(null)
                }
                return
              }
              setSelectedDeckId(prev => (prev === id ? null : id))
            }}
          />
        </div>

        {/* Right: enemy list sidebar */}
        <div className="min-w-0">
          <NearbyPanel
            grid={grid}
            playerPos={playerPos}
            visRadius={visRadius}
            heroLevel={heroLevel}
            tilesPlaced={scaling.effective}
            selectedPos={selectedPos}
            onSelect={handleEnemySelect}
          />
        </div>
      </div>
    </div>
  )
}

// ─── Nearby panel (right sidebar) ────────────────────────────────────────────

interface NearbyEntry {
  x: number; y: number
  baseLevel: number
  level: number
  monsterType: string
  monsterRarity: MonsterRarity
  enraged: boolean
  bounty: boolean
  bountyName?: string
  bountyNameEn?: string
  explored: boolean
  dist: number
  /** Pre-computed display stats (stable, no Math.random jitter per-render). */
  stats: { hp: number; atk: number; def: number }
}

interface NearbyPanelProps {
  grid: Record<string, PlacedTile>
  playerPos: { x: number; y: number }
  visRadius: number
  heroLevel: number
  tilesPlaced: number
  selectedPos: { x: number; y: number } | null
  onSelect(x: number, y: number): void
}

function NearbyPanel({ grid, playerPos, visRadius, heroLevel, tilesPlaced, selectedPos, onSelect }: NearbyPanelProps) {
  const lang = useSettingsStore(s => s.lang)
  const isEn = lang === 'en'
  // Beside the new stage the list opens over the map.
  const [collapsed, setCollapsed] = useState(NOVA)

  const entries = useMemo<NearbyEntry[]>(() => {
    const result: NearbyEntry[] = []
    const revealRange = visRadius + 2   // same as MapViewport penumbra edge

    // Collect from placed grid tiles. Every non-service tile can lead to a
    // battle; monster lairs that are still unexplored are the enraged variant.
    for (const [, tile] of Object.entries(grid)) {
      if (tile.content.type === 'market' || tile.content.type === 'tileMarket' || tile.content.type === 'quest' || tile.content.type === 'blueTower' || tile.content.type === 'redTower' || tile.content.type === 'whiteTower' || tile.content.type === 'dungeonObstacle') continue
      const dist = Math.max(Math.abs(tile.x - playerPos.x), Math.abs(tile.y - playerPos.y))
      if (dist > revealRange) continue
      const isBounty = tile.content.type === 'monster' && !!tile.content.bountyQuestId
      const isEnraged = tile.content.type === 'monster' && !tile.explored && !isBounty
      const baseLevel = tile.content.monsterLevel ?? tile.level
      const lvl       = isEnraged ? previewEnragedLevel(baseLevel, tilesPlaced) : baseLevel
      const fallback  = stableMonsterForTile(tile)
      const mType     = tile.content.monsterType ?? fallback.id
      const mRarity  = (tile.content.monsterRarity ?? 'normal') as MonsterRarity
      const template = MONSTER_MAP.get(mType) ?? MONSTERS[0]
      // estimateMonster: jitter-free preview — buildMonster rolls random
      // attribute jitter, making displayed stats shift on every recompute
      const monster  = estimateMonster(template, lvl, mRarity, tilesPlaced)
      result.push({
        x: tile.x, y: tile.y, baseLevel, level: lvl,
        monsterType: mType, monsterRarity: mRarity,
        enraged: isEnraged,
        bounty: isBounty,
        bountyName: tile.content.bountyTargetName,
        bountyNameEn: tile.content.bountyTargetNameEn,
        explored: tile.explored,
        dist,
        stats: { hp: monster.maxHp, atk: monster.atk, def: monster.def },
      })
    }

    // Sort: undefeated first, then by distance, then by level
    result.sort((a, b) => {
      if (a.explored !== b.explored) return a.explored ? 1 : -1
      if (a.dist !== b.dist) return a.dist - b.dist
      return a.level - b.level
    })

    return result
  }, [grid, playerPos, visRadius, tilesPlaced])

  const unexploredCount = entries.filter(e => !e.explored).length

  return (
    <div
      className={cn('ii-nearby flex flex-col min-w-0 overflow-hidden', NOVA && 'dark nv-night')}
      style={{ maxHeight: MAP_VIEWPORT_HEIGHT }}
    >
      <button
        aria-expanded={!collapsed}
        onClick={() => setCollapsed(v => !v)}
        className="h-9 px-3 flex items-center gap-2 border-b border-slate-200 dark:border-slate-700/70 text-left hover:bg-slate-100 dark:hover:bg-slate-800/40 transition-colors"
        title={collapsed ? (isEn ? 'Show nearby enemies' : 'Mostrar inimigos próximos') : (isEn ? 'Hide nearby enemies' : 'Ocultar inimigos próximos')}
      >
        <span className="text-xs font-bold">
          {isEn ? 'Nearby enemies' : 'Inimigos próximos'}
        </span>
        <span className="ml-auto text-xs tabular-nums">
          {unexploredCount}/{entries.length}
        </span>
        <span className="w-4 text-center text-xs text-slate-500 dark:text-slate-400">
          {collapsed ? <ChevronDown size={16} /> : <ChevronUp size={16} />}
        </span>
      </button>
      {!collapsed && entries.length === 0 && (
        <div className="p-3 flex items-center justify-center min-h-[120px]">
          <p className="text-xs italic text-center">
            {isEn ? 'No enemies in sight' : 'Nenhum inimigo à vista'}
          </p>
        </div>
      )}

      {!collapsed && entries.length > 0 && (
        <div className="p-2 flex flex-col gap-1 overflow-y-auto min-h-0">
          {entries.map(e => {
        const template    = MONSTER_MAP.get(e.monsterType) ?? MONSTERS[0]
        const rarityLabel = isEn ? MONSTER_RARITY_LABEL_EN[e.monsterRarity] : MONSTER_RARITY_LABEL[e.monsterRarity]
        const rarityColor = MONSTER_RARITY_COLOR[e.monsterRarity]
        const isSelected  = selectedPos?.x === e.x && selectedPos?.y === e.y
        const isPlayer    = playerPos.x === e.x && playerPos.y === e.y
        const statusLabel = e.explored
          ? (isEn ? 'Explored' : 'Explorado')
            : (isEn ? 'Unexplored' : 'Não explorado')

        return (
          <button
            key={`${e.x},${e.y}`}
            onClick={() => onSelect(e.x, e.y)}
            title={isEn ? 'Set as movement target' : 'Definir como alvo de movimento'}
            className={cn(
              'w-full text-left rounded-lg px-2 py-1.5 border transition-colors',
              isSelected
                ? 'border-sky-400/60 bg-sky-50 dark:bg-sky-950/30'
                : isPlayer
                  ? 'border-indigo-400/50 bg-indigo-50 dark:bg-indigo-950/20'
                  : 'border-transparent hover:border-slate-300 dark:hover:border-slate-600/40 hover:bg-slate-100 dark:hover:bg-slate-800/40',
            )}
          >
            <div className="flex items-center gap-1.5 min-w-0">
              <span className="text-sm leading-none shrink-0">{template.emoji}</span>
              <span className="text-[11px] font-semibold text-slate-800 dark:text-slate-200 truncate">
                {rarityLabel && <span className={cn('mr-1 text-[10px]', rarityColor)}>[{rarityLabel}]</span>}
                {e.bounty ? (isEn ? e.bountyNameEn : e.bountyName) ?? monsterName(template, isEn) : monsterName(template, isEn)}
              </span>
              {e.bounty && (
                <span className="ml-auto text-[9px] font-black uppercase text-emerald-400 shrink-0">
                  {isEn ? 'Bounty' : 'Caçada'}
                </span>
              )}
              {e.enraged && (
                <span className="ml-auto text-[9px] font-black uppercase text-red-400 shrink-0">
                  {isEn ? 'Enraged' : 'Furioso'}
                </span>
              )}
              <span className={cn(e.enraged || e.bounty ? 'ml-1' : 'ml-auto', 'text-[10px] font-black tabular-nums shrink-0', levelColor(e.level, heroLevel))}>
                {isEn ? 'Lv.' : 'Nv.'}{e.enraged ? `${e.baseLevel}+` : e.level}
              </span>
            </div>
            <div className="ii-nearby-stats">
              <span title={isEn ? 'Health' : 'Vida'}><Heart size={12} /> {e.stats.hp}</span>
              <span title={isEn ? 'Attack' : 'Ataque'}><Sword size={12} /> {e.stats.atk}</span>
              <span title={isEn ? 'Defense' : 'Defesa'}><Shield size={12} /> {e.stats.def}</span>
              <span>({e.x},{e.y})</span>
              <span className={cn('font-semibold', e.explored ? 'text-emerald-700 dark:text-emerald-300' : 'text-sky-700 dark:text-sky-300')}>
                {statusLabel}
              </span>
            </div>
          </button>
        )
          })}
        </div>
      )}
    </div>
  )
}

// ─── Tile info sub-component ─────────────────────────────────────────────────

function ActiveTileInfoPanel({
  pos,
  tile,
  sight,
  heroLevel,
  tilesPlaced = 0,
  isDestination,
  canUseBlueTowerTeleport,
  onGo,
  onTeleport,
}: {
  pos: { x: number; y: number }
  tile: PlacedTile | null
  sight: TileContent | null
  heroLevel: number
  tilesPlaced?: number
  isDestination: boolean
  canUseBlueTowerTeleport: boolean
  onGo(): void
  onTeleport(): void
}) {
  const lang = useSettingsStore(s => s.lang)
  const isEn = lang === 'en'

  const content = tile?.content ?? sight
  const level = tile?.level ?? content?.monsterLevel ?? null
  const explored = tile?.explored ?? false
  const isBlocked = !tile
  const isUnexplored = !!tile && !explored
  const isBlueTower = content?.type === 'blueTower'

  const stateLabel = isBlocked
    ? (isEn ? 'Obstructed' : 'Obstruido')
    : isUnexplored
      ? (isEn ? 'Unexplored' : 'Inexplorado')
      : (isEn ? 'Explored' : 'Explorado')

  const contentLabel =
    !content                   ? (isEn ? 'Unknown' : 'Desconhecido') :
    content.type === 'market'  ? (isEn ? 'Market' : 'Mercado') :
    content.type === 'tileMarket' ? (isEn ? 'Tile Market' : 'Mercado de Tiles') :
    content.type === 'redTower' ? (isEn ? 'Red Tower' : 'Torre Vermelha') :
    content.type === 'dungeonEvent' ? (isEn ? 'Dungeon Event' : 'Evento de Dungeon') :
    content.type === 'npcRescue' ? (isEn ? 'Predator Rescue' : 'Resgate Predator') :
    content.type === 'monster' && content.bountyQuestId ? (isEn ? 'Bounty Target' : 'Alvo de missão') :
    content.type === 'monster' ? (isEn ? 'Monster Lair' : 'Covil') :
    content.type === 'treasure'? (isEn ? 'Treasure' : 'Tesouro') :
    content.type === 'blueTower'? (isEn ? 'Blue Tower' : 'Torre Azul') :
    content.type === 'whiteTower' ? (isEn ? 'White Tower' : 'Torre Branca') :
    content.type === 'quest'   ? 'Quest' :
                                  (isEn ? 'Wild Path' : 'Caminho selvagem')

  const headerColor =
    isBlocked                  ? 'text-slate-400' :
    content?.type === 'market' ? 'text-indigo-400' :
    content?.type === 'tileMarket' ? 'text-sky-400' :
    content?.type === 'redTower' || content?.type === 'dungeonEvent' ? 'text-red-400' :
    content?.type === 'npcRescue' ? 'text-purple-400' :
    content?.type === 'monster'? 'text-red-400' :
    content?.type === 'treasure'? 'text-yellow-400' :
    content?.type === 'blueTower'? 'text-sky-400' :
    content?.type === 'whiteTower' ? 'text-slate-200' :
    content?.type === 'quest'  ? 'text-emerald-400' : 'text-slate-400'

  const enemyInfo = tile && content && content.type !== 'market' && content.type !== 'tileMarket' && content.type !== 'quest' && content.type !== 'blueTower' && content.type !== 'redTower' && content.type !== 'whiteTower' && content.type !== 'dungeonObstacle'
    ? (() => {
        const baseLevel = content.monsterLevel ?? tile.level
        const bounty = content.type === 'monster' && !!content.bountyQuestId
        const predator = content.type === 'npcRescue'
        const enraged = !tile.explored && content.type === 'monster' && !bounty
        const lvl = enraged ? previewEnragedLevel(baseLevel, tilesPlaced) : baseLevel
        const rarity = (content.monsterRarity ?? 'normal') as MonsterRarity
        const template = content.monsterType
          ? (MONSTER_MAP.get(content.monsterType) ?? stableMonsterForTile(tile))
          : stableMonsterForTile(tile)
        return {
          template,
          stats: estimateMonster(template, lvl, rarity, tilesPlaced),
          level: lvl,
          baseLevel,
          enraged,
          predator,
          bounty,
          bountyName: content.bountyTargetName,
          bountyNameEn: content.bountyTargetNameEn,
          rarity,
        }
      })()
    : null

  const levelDelta = level == null ? null : level - heroLevel
  const canGo = !!tile && !isDestination
  const canTeleport = !!tile && isBlueTower && explored && canUseBlueTowerTeleport
  const blueTowerDescription = isBlocked
    ? (isEn ? 'This tower connects to the other blue towers.' : 'Esta torre se conecta com as outras torres azuis.')
    : isUnexplored
      ? (isEn ? 'This tower connects to the others, but this one is still dormant.' : 'Esta torre se conecta com as outras, esta ainda está adormecida.')
      : (isEn ? 'This tower connects to the others. Its windows glow.' : 'Esta torre se conecta com as outras, Suas janelas brilham.')

  if (__UI_NOVA__ && NOVA && isBlocked) {
    const note = isBlueTower ? blueTowerDescription
      : content?.type === 'redTower' ? (isEn ? 'A red tower in the distance.' : 'Uma torre vermelha à distância.')
      : content?.type === 'whiteTower' ? (isEn ? 'A white tower. It leads to another land.' : 'Uma torre branca. Ela leva a outra terra.') : ''
    return <FarPlace pos={pos} name={content ? contentLabel : null} note={note} en={isEn} />
  }

  return (
    <div>
      <div className="flex items-center gap-2 mb-2">
        <span className={cn('text-[10px] font-bold uppercase tracking-widest', headerColor)}>
          {stateLabel}
        </span>
        <span className="text-[10px] font-semibold text-slate-600 dark:text-slate-300">
          {contentLabel}
        </span>
        <span className="text-[10px] text-slate-500 dark:text-slate-600 tabular-nums">
          ({pos.x}, {pos.y}){level == null ? '' : ` - L${level}`}
        </span>
        <button
          onClick={onGo}
          disabled={!canGo}
          className={cn(
            'ml-auto rounded-md px-2 py-1 text-[10px] font-black uppercase tracking-wider border transition-colors',
            canGo
              ? 'border-sky-400/50 text-sky-500 hover:bg-sky-500/10'
              : 'border-slate-300/50 dark:border-slate-700 text-slate-400 cursor-default',
          )}
        >
          {isDestination ? (isEn ? 'Target' : 'Alvo') : (isEn ? 'Go' : 'Ir')}
        </button>
        {canTeleport && (
          <button
            onClick={onTeleport}
            className="rounded-md px-2 py-1 text-[10px] font-black uppercase tracking-wider border border-sky-400/50 text-sky-500 hover:bg-sky-500/10 transition-colors"
          >
            {isEn ? 'Teleport' : 'Teleportar'}
          </button>
        )}
      </div>

      <div className="flex flex-wrap gap-2 mb-2 text-[10px] text-slate-500 dark:text-slate-500">
        {levelDelta != null && (
          <span className={cn('rounded border px-1.5 py-0.5 font-semibold border-current/20', levelColor(level ?? heroLevel, heroLevel))}>
            {isEn ? 'Level delta' : 'Dif. nivel'} {levelDelta > 0 ? '+' : ''}{levelDelta}
          </span>
        )}
        {enemyInfo?.enraged && (
          <span className="rounded border border-red-400/20 px-1.5 py-0.5 font-semibold text-red-400">
            {isEn ? 'Enraged' : 'Furioso'} +{enemyInfo.level - enemyInfo.baseLevel}
          </span>
        )}
        {enemyInfo?.bounty && (
          <span className="rounded border border-emerald-400/20 px-1.5 py-0.5 font-semibold text-emerald-400">
            {isEn ? 'Bounty target' : 'Alvo de missão'}
          </span>
        )}
        {enemyInfo?.predator && (
          <span className="rounded border border-purple-400/20 px-1.5 py-0.5 font-semibold text-purple-400">
            {isEn ? 'Predator' : 'Predador'} +{Math.max(0, enemyInfo.level - enemyInfo.baseLevel)}
          </span>
        )}
        {enemyInfo && enemyInfo.rarity !== 'normal' && (
          <span className={cn('rounded border px-1.5 py-0.5 font-semibold border-current/20', MONSTER_RARITY_COLOR[enemyInfo.rarity])}>
            {isEn ? MONSTER_RARITY_LABEL_EN[enemyInfo.rarity] : MONSTER_RARITY_LABEL[enemyInfo.rarity]}
          </span>
        )}
      </div>

      {isBlocked && (
        <div className="text-[11px] text-slate-500">
          {isBlueTower
            ? blueTowerDescription
            : (isEn ? 'No valid tile has been placed here yet.' : 'Ainda nao existe tile valido nesta celula.')}
        </div>
      )}

      {isBlueTower && !isBlocked && (
        <div className="text-[11px] text-sky-400/80">
          {canTeleport
            ? (isEn ? 'Choosing a tower clears your route.' : 'Abrir a seleção cancela a rota atual.')
            : blueTowerDescription}
        </div>
      )}

      {content?.type === 'whiteTower' && (
        <div className="text-[11px] text-slate-300">
          {isEn ? 'A white tower. It leads to another land.' : 'Uma torre branca. Ela leva a outra terra.'}
        </div>
      )}

      {content?.type === 'redTower' && (
        <div className="text-[11px] text-red-400/80">
          {!tile
            ? (isEn ? 'A red tower in the distance.' : 'Uma torre vermelha à distância.')
            : explored
              ? (isEn ? 'A red tower, its aura has faded.' : 'Uma torre vermelha, ela perdeu sua aura.')
              : (isEn ? 'A red tower with a sinister aura.' : 'Uma torre vermelha, tem uma aura sinistra.')}
        </div>
      )}

      {enemyInfo && (
        <div className="flex flex-wrap gap-3 text-[11px] text-slate-400">
          <span>{enemyInfo.template.emoji} {monsterName(enemyInfo.template, isEn)} <span className="text-red-400 font-semibold">{isEn ? 'Lv.' : 'Nv.'}{enemyInfo.level}</span></span>
          <span>HP <span className="text-slate-300">{enemyInfo.stats.maxHp}</span></span>
          <span>ATK <span className="text-slate-300">{enemyInfo.stats.atk}</span></span>
          <span>DEF <span className="text-slate-300">{enemyInfo.stats.def}</span></span>
          {explored && <span className="text-green-700 text-[10px]">{isEn ? 'Resolved' : 'Resolvido'}</span>}
        </div>
      )}

      {enemyInfo?.template.trait && (
        <p className="mt-1 text-[11px] text-amber-700 dark:text-amber-200">
          {TRAIT_INFO[enemyInfo.template.trait][lang]}
        </p>
      )}

      {content?.type === 'treasure' && (
        <div className="text-[11px] text-slate-400">
          {explored
            ? <span className="text-green-700">{isEn ? 'Collected' : 'Coletado'}</span>
            : <span>{isEn ? 'Defeat the Golden Demon to claim a chest.' : 'Derrote o Demônio Dourado para receber um baú.'}</span>
          }
        </div>
      )}

      {__UI_NOVA__ && NOVA && content?.type === 'npcRescue' && !explored && (
        <p className="text-[11px]">{isEn ? 'Defeat the predator to free its captive.' : 'Vença o predador para resgatar quem ele prendeu.'}</p>
      )}

      {content?.type === 'market' && (
        <div className="text-[11px] text-indigo-400/80">
          {isEn ? 'Walk here to enter the shop.' : 'Vá até aqui para entrar na loja.'}
        </div>
      )}
      {content?.type === 'tileMarket' && (
        <div className="text-[11px] text-sky-400/80">
          {isEn ? 'Walk here to buy extra deck tiles.' : 'Vá até aqui para comprar peças extras para o deck.'}
        </div>
      )}
    </div>
  )
}

export function TileInfoPanel({ tile, onClose, tilesPlaced = 0 }: { tile: PlacedTile; onClose(): void; tilesPlaced?: number }) {
  const lang = useSettingsStore(s => s.lang)
  const isEn = lang === 'en'

  const { content, level, explored, x, y } = tile

  const emptyTemplate = content.type === 'empty' ? stableMonsterForTile(tile) : null
  const emptyStats = emptyTemplate ? estimateMonster(emptyTemplate, level, 'normal', tilesPlaced) : null

  const headerLabel =
    content.type === 'market'   ? (isEn ? 'Market' : 'Mercado') :
    content.type === 'tileMarket' ? (isEn ? 'Tile Market' : 'Mercado de Tiles') :
    content.type === 'redTower' ? (isEn ? 'Red Tower' : 'Torre Vermelha') :
    content.type === 'dungeonEvent' ? (isEn ? 'Dungeon Event' : 'Evento de Dungeon') :
    content.type === 'monster'  ? (isEn ? 'Monster Lair' : 'Covil') :
    content.type === 'treasure' ? (isEn ? 'Treasure' : 'Tesouro') :
    content.type === 'blueTower'? (isEn ? 'Blue Tower' : 'Torre Azul') :
    content.type === 'whiteTower' ? (isEn ? 'White Tower' : 'Torre Branca') :
                                   (isEn ? 'Explored' : 'Explorado')

  const headerColor =
    content.type === 'market'   ? 'text-indigo-400' :
    content.type === 'tileMarket' ? 'text-sky-400' :
    content.type === 'redTower' || content.type === 'dungeonEvent' ? 'text-red-400' :
    content.type === 'monster'  ? 'text-red-400' :
    content.type === 'treasure' ? 'text-yellow-400' :
    content.type === 'blueTower'? 'text-sky-400' :
    content.type === 'whiteTower' ? 'text-slate-200' : 'text-slate-400'

  return (
    <div>
      <div className="flex items-center gap-2 mb-2">
        <span className={cn('text-[10px] font-bold uppercase tracking-widest', headerColor)}>
          {headerLabel}
        </span>
        <span className="text-[10px] text-slate-500 dark:text-slate-600">
          ({x}, {y}) · L{level}
        </span>
        <button
          onClick={onClose}
          className="ml-auto text-[10px] text-slate-400 hover:text-slate-300 transition-colors"
        >✕</button>
      </div>

      {content.type === 'monster' && (() => {
        const lvl      = content.monsterLevel ?? level
        const template = MONSTER_MAP.get(content.monsterType ?? '') ?? MONSTERS[0]
        const g        = estimateMonster(template, lvl, (content.monsterRarity ?? 'normal') as MonsterRarity, tilesPlaced)
        return (
          <div className="flex gap-4 text-[11px] text-slate-400">
            <span>{template.emoji} {monsterName(template, isEn)} <span className="text-red-400 font-semibold">Nv.{lvl}</span></span>
            <span>HP <span className="text-slate-300">{g.maxHp}</span></span>
            <span>ATK <span className="text-slate-300">{g.atk}</span></span>
            <span>DEF <span className="text-slate-300">{g.def}</span></span>
            {explored && <span className="text-green-700 text-[10px]">{isEn ? 'Defeated' : 'Derrotado'}</span>}
          </div>
        )
      })()}

      {content.type === 'treasure' && (
        <div className="text-[11px] text-slate-400">
          {explored
            ? <span className="text-green-700">{isEn ? 'Collected' : 'Coletado'}</span>
            : <span>{isEn ? 'Defeat the Golden Demon to claim a chest.' : 'Derrote o Demônio Dourado para receber um baú.'}</span>
          }
        </div>
      )}

      {content.type === 'empty' && emptyTemplate && emptyStats && (() => {
        const template = emptyTemplate
        const g = emptyStats
        return (
          <div className="flex gap-3 text-[11px] text-slate-400">
            <span>{template.emoji} {monsterName(template, isEn)} <span className="text-red-400 font-semibold">Nv.{level}</span></span>
            <span>HP <span className="text-slate-300">{g.maxHp}</span></span>
            <span>ATK <span className="text-slate-300">{g.atk}</span></span>
            <span>DEF <span className="text-slate-300">{g.def}</span></span>
          </div>
        )
      })()}

      {content.type === 'market' && (
        <div className="text-[11px] text-indigo-400/80">
          {isEn ? 'Walk here to enter the shop.' : 'Vá até aqui para entrar na loja.'}
        </div>
      )}
      {content.type === 'tileMarket' && (
        <div className="text-[11px] text-sky-400/80">
          {isEn ? 'Walk here to buy extra deck tiles.' : 'Vá até aqui para comprar peças extras para o deck.'}
        </div>
      )}
    </div>
  )
}
