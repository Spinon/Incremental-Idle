import { Anvil, Coins, Map, Shield, Star, Trophy } from 'lucide-react'
import sealed from '../assets/interiors/sealed.webp'
import { MarketSpriteIcon } from './icons/ArcaneIcons'
import { InteriorScene, rarityLabel } from './InteriorScene'
import { useMapStore } from '../store/mapStore'
import { useSettingsStore } from '../store/settingsStore'
import { useUIStore } from '../store/uiStore'

export default function RedTowerVictory() {
  const isEn = useSettingsStore(s => s.lang === 'en')
  const rewards = useMapStore(s => s.redTowerVictoryRewards)
  const returnFromRedTower = useMapStore(s => s.returnFromRedTower)
  const setActiveTab = useUIStore(s => s.setActiveTab)

  function handleReturn() {
    returnFromRedTower()
    setActiveTab('map')
  }

  const format = (n: number) => '+' + n.toLocaleString(isEn ? 'en-US' : 'pt-BR')
  return (
    <InteriorScene variant="ii-victory" art={sealed}>
      <h2><Trophy />{isEn ? 'Red Tower conquered' : 'Torre Vermelha conquistada'}</h2>
      <p>{isEn ? 'The boss has fallen and the aura has faded.' : 'O chefe caiu e a aura se desfez.'}</p>
      {rewards && (
        <ul className="ii-rewards">
          <li><Coins /><div>{isEn ? 'Gold' : 'Ouro'}<b>{format(rewards.gold)}</b></div></li>
          <li><Star /><div>{isEn ? 'Base XP' : 'XP base'}<b>{format(rewards.xp)}</b></div></li>
          <li><MarketSpriteIcon name="wordSand" size={24} />
            <div>{isEn ? 'Word Sand' : 'Areia de Palavra'}<b>{format(rewards.wordSand)}</b></div>
          </li>
          <li><Anvil /><div>{isEn ? 'Forge Steel' : 'Aço de Forja'}
            <b>T{rewards.materialTier} ×{rewards.materialCount}</b></div>
          </li>
          <li data-rarity={rewards.itemRarity}><Shield /><div>
            {isEn ? 'Equipment' : 'Equipamento'} · <strong>{rarityLabel(rewards.itemRarity, isEn)}</strong>
            <b>{isEn ? rewards.itemNameEn : rewards.itemName}</b>
            {rewards.itemReceived === false &&
              <strong className="ii-error">{isEn ? 'Lost: inventory full' : 'Perdido: inventário cheio'}</strong>}
          </div></li>
        </ul>
      )}
      <button type="button" onClick={handleReturn} className="ii-primary">
        <Map />{isEn ? 'Return to Map' : 'Voltar ao mapa'}
      </button>
    </InteriorScene>
  )
}
