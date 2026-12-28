import { lazy } from 'react'
import TabBoundary from '../components/TabBoundary'
import HouseInterior from '../components/HouseInterior'
import MarketInterior from '../components/MarketInterior'
import TowerInterior from '../components/TowerInterior'
import RedTowerInterior from '../components/RedTowerInterior'
import RedTowerBlockedTransition from '../components/RedTowerBlockedTransition'
import { useMapStore } from '../store/mapStore'
import { useSettingsStore } from '../store/settingsStore'

const WhiteTowerInterior = lazy(() => import('../components/WhiteTowerInterior'))
const TileMarketInterior = lazy(() => import('../components/TileMarketInterior'))
const RedTowerVictory = lazy(() => import('../components/RedTowerVictory'))

/** The choices of the current room. Its picture goes to the stage. */
export default function NovaRoom({ interiorKey }: { interiorKey: string | null }) {
  const scene = useMapStore(s => s.scene)
  const en = useSettingsStore(s => s.lang === 'en')
  return (
    <TabBoundary isEn={en}>
      {scene === 'home' && <HouseInterior />}
      {scene === 'market' && <MarketInterior key={interiorKey} />}
      {scene === 'tileMarket' && <TileMarketInterior key={interiorKey} />}
      {scene === 'tower' && <TowerInterior key={interiorKey} />}
      {scene === 'whiteTower' && <WhiteTowerInterior key={interiorKey} />}
      {scene === 'redTower' && <RedTowerInterior key={interiorKey} />}
      {scene === 'redTowerVictory' && <RedTowerVictory />}
      {scene === 'redTowerBlocked' && <RedTowerBlockedTransition />}
    </TabBoundary>
  )
}
