import { useState } from 'react'
import { BIOMES, type Biome } from '../types/map'
import { BIOME_INFO } from '../data/biomes'
import DecisionDialog from './DecisionDialog'
import { useBattleStore } from '../store/battleStore'
import { useHeroStore } from '../store/heroStore'
import { useMapStore } from '../store/mapStore'
import { useSettingsStore } from '../store/settingsStore'

/** Opens a new journey in any biome, or at the door of the White Tower. */
export default function DevBiomes() {
  const lang = useSettingsStore(s => s.lang)
  const en = lang === 'en'

  const [asked, setAsked] = useState<Biome | 'tower' | null>(null)

  function start() {
    const biome = asked === 'tower' ? 'forest' : asked!
    setAsked(null)
    useBattleStore.getState().reset()
    useMapStore.getState().resetMap(useHeroStore.getState().level, biome)
    if (asked === 'tower') useMapStore.setState(({ grid }) => ({
      scene: 'whiteTower', guardianDefeated: false,
      grid: { ...grid, '0,0': { ...grid['0,0'], content: { type: 'whiteTower' } } },
    }))
  }

  const button = 'flex-1 rounded border border-slate-400 p-2 text-xs font-semibold'
  return (
    <fieldset className="flex flex-wrap gap-2 text-slate-800 dark:text-slate-100">
      <legend className="mb-2 text-sm font-bold">{en ? 'DEV · New journey' : 'DEV · Nova jornada'}</legend>
      {BIOMES.map(biome => (
        <button key={biome} type="button" data-testid={'dev-biome-' + biome} onClick={() => setAsked(biome)} className={button}>
          {BIOME_INFO[biome].arena[lang]}
        </button>
      ))}
      <button type="button" data-testid="dev-guardian" onClick={() => setAsked('tower')} className={button}>
        {en ? 'White Tower' : 'Torre Branca'}
      </button>
      {asked && (
        <DecisionDialog titleId="dev-title" descriptionId="dev-text" onCancel={() => setAsked(null)}
          className="m-auto w-[calc(100%-2rem)] max-w-sm rounded-lg bg-white p-4 text-slate-800 dark:bg-slate-900 dark:text-slate-100 backdrop:bg-black/60">
          <h2 id="dev-title" tabIndex={-1} className="text-lg font-bold">{en ? 'Start another map?' : 'Começar outro mapa?'}</h2>
          <p id="dev-text" className="my-3 text-sm">{en ? 'The current map and quests are lost. The hero stays.'
            : 'O mapa e as missões atuais se perdem. O herói continua.'}</p>
          <div className="flex gap-2">
            <button type="button" className={button} onClick={() => setAsked(null)}>{en ? 'Cancel' : 'Cancelar'}</button>
            <button type="button" className={button} data-testid="dev-start" onClick={start}>{en ? 'Start' : 'Começar'}</button>
          </div>
        </DecisionDialog>
      )}
    </fieldset>
  )
}
