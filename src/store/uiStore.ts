import { create } from 'zustand'

export type AppTab = 'battle' | 'map' | 'party' | 'equips' | 'spells' | 'consumables' | 'quests' | 'achievements'
export type SceneAutoKind = 'home' | 'market' | 'tower' | 'redTower' | 'whiteTower'
type InventoryPage = 'bag' | 'hero' | 'weapons' | 'chests'

interface SceneAutoState {
  kind: SceneAutoKind | null
  active: boolean
  elapsedMs: number
  durationMs: number
  paused: boolean
}

interface UIStore {
  autoSoldGold: number
  showMiniPlayer: boolean
  toggleMiniPlayer(): void
  setShowMiniPlayer(v: boolean): void
  activeTab: AppTab
  /** Counts every request, also for the tab already open: a room may be covering it. */
  tabRequests: number
  setActiveTab(tab: AppTab): void
  achievementView: 'list' | 'stats' | 'titles' | 'shop'
  setAchievementView(view: UIStore['achievementView']): void
  inventoryPage: InventoryPage
  setInventoryPage(page: InventoryPage): void
  blueTowerTeleportSelecting: boolean
  blueTowerTeleportOrigin: { x: number; y: number } | null
  setBlueTowerTeleportSelecting(v: boolean): void
  setBlueTowerTeleportOrigin(pos: { x: number; y: number } | null): void
  pendingTileNormalizeConsumableId: string | null
  setPendingTileNormalizeConsumableId(id: string | null): void
  sceneAuto: SceneAutoState
  configureSceneAuto(kind: SceneAutoKind, durationMs: number, active: boolean): void
  setSceneAutoElapsed(elapsedMs: number): void
  pauseSceneAuto(): void
  clearSceneAuto(kind?: SceneAutoKind): void
}

export const useUIStore = create<UIStore>()((set) => ({
  autoSoldGold: 0,
  showMiniPlayer: false,
  toggleMiniPlayer:       () => set(s => ({ showMiniPlayer: !s.showMiniPlayer })),
  setShowMiniPlayer: (v) => set({ showMiniPlayer: v }),
  activeTab:   'battle',
  tabRequests: 0,
  setActiveTab: (tab) => set(s => ({
    activeTab: tab,
    tabRequests: s.tabRequests + 1,
    achievementView: tab === s.activeTab ? s.achievementView : 'list',
    inventoryPage: tab === s.activeTab ? s.inventoryPage : 'bag',
  })),
  inventoryPage: 'bag',
  achievementView: 'list',
  setAchievementView: (achievementView) => set({ achievementView }),
  setInventoryPage: (inventoryPage) => set({ inventoryPage }),
  blueTowerTeleportSelecting: false,
  blueTowerTeleportOrigin: null,
  setBlueTowerTeleportSelecting: (v) => set({ blueTowerTeleportSelecting: v }),
  setBlueTowerTeleportOrigin: (pos) => set({ blueTowerTeleportOrigin: pos }),
  pendingTileNormalizeConsumableId: null,
  setPendingTileNormalizeConsumableId: (id) => set({ pendingTileNormalizeConsumableId: id }),
  sceneAuto: {
    kind: null,
    active: false,
    elapsedMs: 0,
    durationMs: 0,
    paused: false,
  },
  configureSceneAuto: (kind, durationMs, active) => set((s) => {
    const nextKind = active ? kind : null
    if (
      s.sceneAuto.kind === nextKind &&
      s.sceneAuto.active === active &&
      s.sceneAuto.durationMs === durationMs
    ) {
      return {}
    }
    return {
      sceneAuto: {
        kind: nextKind,
        active,
        elapsedMs: 0,
        durationMs,
        paused: false,
      },
    }
  }),
  setSceneAutoElapsed: (elapsedMs) => set((s) => ({
    sceneAuto: {
      ...s.sceneAuto,
      elapsedMs,
    },
  })),
  pauseSceneAuto: () => set((s) => (
    s.sceneAuto.active
      ? { sceneAuto: { ...s.sceneAuto, paused: true } }
      : {}
  )),
  clearSceneAuto: (kind) => set((s) => {
    if (kind && s.sceneAuto.kind !== kind) return {}
    return {
      sceneAuto: {
        kind: null,
        active: false,
        elapsedMs: 0,
        durationMs: 0,
        paused: false,
      },
    }
  }),
}))
