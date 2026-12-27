import { ArrowLeft, ChevronRight, House, Map, RotateCcw, Skull, Swords, WandSparkles } from 'lucide-react'
import house from '../assets/interiors/house.webp'
import portrait from '../assets/interiors/house-mobile.webp'
import { Countdown, InteriorScene } from './InteriorScene'
import { useMapStore } from '../store/mapStore'
import { useHeroStore } from '../store/heroStore'
import { useBattleStore, type DefeatSnapshot } from '../store/battleStore'
import { useSettingsStore } from '../store/settingsStore'
import { useUIStore } from '../store/uiStore'
import { FOREST_MONSTER_MAP, monsterName } from '../data/monsters'
import { MONSTER_RARITY_LABEL, MONSTER_RARITY_LABEL_EN } from '../formulas/monsters'
import type { MonsterRarity } from '../types/monster'
import { HOME_MS as AUTO_RESTART_MS } from '../lib/session'

export default function HouseInterior() {
  const leaveScene     = useMapStore(s => s.leaveScene)
  const resetMap       = useMapStore(s => s.resetMap)
  const defeatPending  = useMapStore(s => s.defeatPending)
  const stuckPending   = useMapStore(s => s.stuckPending)
  const heroName       = useHeroStore(s => s.name)
  const heroLevel      = useHeroStore(s => s.level)
  const resetBattle    = useBattleStore(s => s.reset)
  const defeatSnapshot = useBattleStore(s => s.defeatSnapshot)
  const lang           = useSettingsStore(s => s.lang)
  const sceneAuto      = useUIStore(s => s.sceneAuto)

  const shouldAutoRestart = defeatPending || stuckPending
  const elapsed = sceneAuto.kind === 'home' ? sceneAuto.elapsedMs : 0
  const paused = sceneAuto.kind === 'home' && sceneAuto.paused
  const isEn = lang === 'en'

  function startJourney() {
    resetBattle()
    resetMap(heroLevel)
    leaveScene()
  }

  return (
    <InteriorScene variant={`ii-home ${shouldAutoRestart ? 'ii-restart' : ''}`} timed={shouldAutoRestart}
      art={house} portrait={shouldAutoRestart ? undefined : portrait} badge={<><House />{isEn ? 'Home' : 'Casa'}</>}>
      {shouldAutoRestart ? (
        <>
          {stuckPending ? <>
            <h2><Map />{isEn ? 'Map blocked' : 'Mapa bloqueado'}</h2>
            <p>{isEn ? 'No space left to place new tiles.' : 'Não há espaço para novas peças no mapa.'}</p>
          </> : <Defeat snapshot={defeatSnapshot} hero={heroName} en={isEn} />}
          <Countdown paused={paused} pct={Math.min(100, elapsed / AUTO_RESTART_MS * 100)}
            sec={Math.ceil(Math.max(0, AUTO_RESTART_MS - elapsed) / 1000)}
            label={isEn ? 'New journey in' : 'Nova jornada em'}
            pausedLabel={isEn ? 'Auto-restart paused' : 'Reinício automático pausado'}
            hint={isEn ? 'Tap to pause' : 'Toque para pausar'} />
        </>
      ) : <>
        <h2>{isEn ? `Welcome home, ${heroName}!` : `Bem-vindo, ${heroName}!`}</h2>
        <p>{isEn ? 'Rest and plan your next journey.' : 'Descanse e planeje sua próxima jornada.'}</p>
      </>}
      <div className="ii-actions">
        {!shouldAutoRestart && <button type="button" className="ii-primary" onClick={leaveScene}>
          <ArrowLeft />{isEn ? 'Return to Map' : 'Voltar ao mapa'}
        </button>}
        <button type="button" onClick={startJourney} className={shouldAutoRestart ? 'ii-primary' : 'ii-outline'}>
          <RotateCcw />{shouldAutoRestart ? (isEn ? 'Begin New Journey' : 'Iniciar nova jornada')
            : (isEn ? 'New Journey' : 'Nova jornada')}
        </button>
      </div>
      <small>{isEn ? 'A new journey resets the map. You keep your inventory and equipment.'
        : 'Uma nova jornada reinicia o mapa. Você mantém o inventário e os equipamentos.'}</small>
    </InteriorScene>
  )
}

function Defeat({ snapshot, hero, en }: { snapshot: DefeatSnapshot | null; hero: string; en: boolean }) {
  const heading = <h2 className="ii-error"><Skull />{en ? 'Defeated' : 'Derrota'}</h2>
  if (!snapshot) return heading
  const template = FOREST_MONSTER_MAP.get(snapshot.killerMonsterType)
  const enemy = template ? monsterName(template, en) : snapshot.killerName.replace(/^\[[^\]]+\]\s*/, '')
  const rarity = (Object.keys(MONSTER_RARITY_LABEL) as MonsterRarity[]).find(key =>
    key !== 'normal' && [MONSTER_RARITY_LABEL[key], MONSTER_RARITY_LABEL_EN[key]]
      .some(label => snapshot.killerName.startsWith('[' + label))) ?? 'normal'
  const label = en ? MONSTER_RARITY_LABEL_EN[rarity] : MONSTER_RARITY_LABEL[rarity]
  const log = snapshot.log.slice(0, 12)
  const name = (value: string) => value === hero ? hero : enemy
  return <>
    <div className="ii-heading">
      {heading}
      <p>{en ? 'Defeated by' : 'Derrotado por'} <b>{enemy}</b>{' '}
        <b data-rarity={rarity}>{label}</b> · {en ? 'Lv.' : 'Nv.'} {snapshot.killerLevel}</p>
    </div>
    {log.length > 0 && <div className="ii-log">
      <h3>{en ? 'Last battle' : 'Última batalha'} <span>{log.length}</span></h3>
      <ol tabIndex={0} aria-label={en ? 'Battle log' : 'Histórico de batalha'}>
        {log.map((entry, i) => {
          const { spell, attacker, defender, weaponEffect } = entry
          const player = attacker === hero
          const damage = spell ? spell.value : entry.dmg
          return <li key={i} data-side={player ? 'hero' : 'enemy'}>
            {spell ? <WandSparkles /> : player ? <Swords /> : <Skull />}
            <span>{spell ? (en ? spell.nameEn ?? spell.name : spell.name) : name(attacker)}</span>
            <ChevronRight /><span>{name(defender)}</span>
            {entry.isCrit && <em>{en ? 'Critical' : 'Crítico'}</em>}
            <b>{entry.missed ? (en ? 'Miss' : 'Errou') : <>
              {weaponEffect?.icon}{damage > 0 ? (spell?.effectType === 'heal' ? '+' : '-') + damage
                : spell || weaponEffect ? null : damage}
            </>}</b>
          </li>
        })}
      </ol>
    </div>}
  </>
}
