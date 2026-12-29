import { BIOMES, type Biome } from '../types/map'
import { BIOME_INFO } from '../data/biomes'
import { useBattleStore } from '../store/battleStore'
import { useHeroStore } from '../store/heroStore'
import { useMapStore } from '../store/mapStore'
import { useSettingsStore } from '../store/settingsStore'

/** Opens a new journey in any biome, or at the door of the White Tower. */
export default function DevBiomes() {
  const lang = useSettingsStore(s => s.lang)
  const en = lang === 'en'

  function open(biome: Biome) {
    if (!window.confirm(en ? 'Start a new map? The current map and quests are lost; the hero stays.'
      : 'Começar outro mapa? O mapa e as missões atuais se perdem; o herói continua.')) return false
    useBattleStore.getState().reset()
    useMapStore.getState().resetMap(useHeroStore.getState().level, biome)
    return true
  }

  function openTower() {
    if (!open('forest')) return
    useMapStore.setState(({ grid }) => ({
      scene: 'whiteTower', guardianDefeated: false,
      grid: { ...grid, '0,0': { ...grid['0,0'], content: { type: 'whiteTower' } } },
    }))
  }

  return (
    <fieldset className="flex flex-wrap gap-2 text-slate-800 dark:text-slate-100">
      <legend className="mb-2 text-sm font-bold">{en ? 'DEV · New journey' : 'DEV · Nova jornada'}</legend>
      {BIOMES.map(biome => (
        <button key={biome} type="button" data-testid={'dev-biome-' + biome} onClick={() => open(biome)}
          className="flex-1 rounded border border-slate-400 p-2 text-xs font-semibold">
          {BIOME_INFO[biome].arena[lang]}
        </button>
      ))}
      <button type="button" data-testid="dev-guardian" onClick={openTower}
        className="flex-1 rounded border border-slate-400 p-2 text-xs font-semibold">
        {en ? 'White Tower' : 'Torre Branca'}
      </button>
    </fieldset>
  )
}
