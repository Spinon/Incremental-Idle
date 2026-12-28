import type { CSSProperties } from 'react'
import { BIOME_INFO } from '../data/biomes'
import { requestCriticalCloudSave } from '../lib/cloudAutosave'
import { floorAbove, floorBelow } from '../modules/world/floors'
import { useHeroStore } from '../store/heroStore'
import { gridKey, useMapStore } from '../store/mapStore'
import { useUIStore } from '../store/uiStore'
import type { ItemRarity } from '../types/item'
import { Picture } from './GearBag'
import { number, rarityName } from './gearText'
import { Action, Actions, RoomHeader } from './RoomParts'
import { activeTowers, useTowerRoute } from './towerRoute'

const here = (s: ReturnType<typeof useMapStore.getState>) => s.grid[gridKey(s.playerPos.x, s.playerPos.y)]

export function RoomBlueTower({ en }: { en: boolean }) {
  const tile = useMapStore(here)
  const pos = useMapStore(s => s.playerPos)
  const count = useMapStore(s => activeTowers(s.grid))
  const { next, target, chosen } = useTowerRoute()
  const connected = count > 1
  const others = count > (tile?.content.type === 'blueTower' && tile.explored ? 1 : 0)
  const place = ({ x, y }: { x: number; y: number }) => <b>({x}, {y})</b>

  function choose() {
    const ui = useUIStore.getState()
    ui.pauseSceneAuto()
    useMapStore.getState().holdBlueTower()
    ui.setBlueTowerTeleportOrigin({ ...pos })
    ui.setBlueTowerTeleportSelecting(true)
    ui.setActiveTab('map')
  }

  return <>
    <RoomHeader title={en ? 'Blue Tower' : 'Torre Azul'} badge={`${count} ${en ? `active tower${count === 1 ? '' : 's'}` : count === 1 ? 'torre ativa' : 'torres ativas'}`} />
    <p className="nr-fact">{en ? 'Lv.' : 'Nv.'} {tile?.level}, {en ? 'position' : 'posição'} ({pos.x}, {pos.y})</p>
    <p className="nr-box nr-route">
      {next && <span>{en ? 'Next tower' : 'Próxima torre'} {place(next)}</span>}
      {target ? <span>{en ? 'Destination' : 'Destino'} {place(target)}</span>
        : connected ? (en ? 'No route set.' : 'Sem rota definida.') : en ? 'Activate another tower to travel.' : 'Ative outra torre para viajar.'}
    </p>
    {chosen && <p>{en ? 'Choosing a tower clears your route.' : 'Abrir a seleção cancela a rota atual.'}</p>}
    <Actions>
      <Action strong={!connected} onClick={useMapStore.getState().exitBlueTower}>{en ? 'Leave' : 'Sair'}</Action>
      <Action strong={connected} disabled={!others} onClick={choose}>{en ? 'Choose tower' : 'Escolher torre'}</Action>
    </Actions>
  </>
}

function backToMap() {
  useMapStore.getState().returnFromRedTower()
  useUIStore.getState().setActiveTab('map')
}

export function RoomRedTower({ en }: { en: boolean }) {
  const sealed = useMapStore(s => { const tile = here(s); return tile?.content.type === 'redTower' && tile.explored })
  return <>
    <RoomHeader title={en ? 'Red Tower' : 'Torre Vermelha'} danger={!sealed}
      badge={sealed ? (en ? 'No aura' : 'Sem aura') : en ? 'Sinister aura' : 'Aura sinistra'} />
    <p className="nr-lead">{sealed
      ? (en ? 'The passage is sealed. You cannot enter again.' : 'A passagem se fechou. Não é possível entrar novamente.')
      : en ? 'Fight through the dungeon and defeat the boss.' : 'Abra caminho pela masmorra e derrote o chefe.'}</p>
    <Actions>
      <Action strong={sealed} onClick={backToMap}>{en ? 'Return to map' : 'Voltar ao mapa'}</Action>
      <Action strong={!sealed} disabled={sealed} onClick={() => {
        if (useMapStore.getState().enterRedTowerDungeon(useHeroStore.getState().level)) useUIStore.getState().setActiveTab('map')
      }}>{en ? 'Enter' : 'Entrar'}</Action>
    </Actions>
  </>
}

export const RoomSealed = ({ en }: { en: boolean }) => <>
  <RoomHeader title={en ? 'Dungeon sealed' : 'Masmorra selada'} />
  <div role="status">
    <p className="nr-lead">{en ? 'No tile can be placed.' : 'Nenhuma peça pode ser posicionada.'}</p>
    <p>{en ? 'Returning to the Red Tower…' : 'Voltando à Torre Vermelha…'}</p>
  </div>
</>

export function RoomVictory({ en }: { en: boolean }) {
  const rewards = useMapStore(s => s.redTowerVictoryRewards)
  const plus = (value: number) => '+' + number(value, en)
  return <>
    <RoomHeader title={en ? 'Red Tower conquered' : 'Torre Vermelha conquistada'} />
    <p className="nr-lead">{en ? 'The boss has fallen and the aura has faded.' : 'O chefe caiu e a aura se desfez.'}</p>
    {rewards && <ul className="nr-prizes">
      <li><i className="nv-icon" style={{ '--i': 16 } as CSSProperties} aria-hidden="true" /><b>{en ? 'Gold' : 'Ouro'}</b><strong>{plus(rewards.gold)}</strong></li>
      <li><Picture name="xp" /><b>{en ? 'Base XP' : 'XP base'}</b><strong>{plus(rewards.xp)}</strong></li>
      <li><i className="ng-sand" aria-hidden="true" /><b>{en ? 'Word Sand' : 'Areia de Palavra'}</b><strong>{plus(rewards.wordSand)}</strong></li>
      <li><Picture name="steel" /><b>{en ? 'Forge Steel' : 'Aço de Forja'} T{rewards.materialTier}</b><strong>×{rewards.materialCount}</strong></li>
      <li data-rarity={rewards.itemRarity}><Picture name="chest" />
        <div><b>{en ? rewards.itemNameEn : rewards.itemName}</b><span className="ng-kind"><i aria-hidden="true" />{rarityName(rewards.itemRarity as ItemRarity, en)}</span></div>
        {rewards.itemReceived === false && <span className="nr-loss">{en ? 'Lost: inventory full' : 'Perdido: inventário cheio'}</span>}</li>
    </ul>}
    <Actions><Action strong onClick={backToMap}>{en ? 'Return to map' : 'Voltar ao mapa'}</Action></Actions>
  </>
}

export function RoomWhiteTower({ en }: { en: boolean }) {
  const biome = useMapStore(s => s.biome)
  const guardianDefeated = useMapStore(s => s.guardianDefeated)
  const below = floorBelow(biome), target = below ?? floorAbove(biome)
  const place = target && BIOME_INFO[target].arena[en ? 'en' : 'pt'], open = !!below || guardianDefeated
  const { exitWhiteTower, travelFloor, challengeGuardian } = useMapStore.getState()

  function challenge() {
    // Have the trial screen ready before the guardian calls for it.
    void import('../components/GuardianTrial').catch(() => {})
    challengeGuardian(useHeroStore.getState().level)
  }
  function travel() {
    if (travelFloor(useHeroStore.getState().level)) requestCriticalCloudSave()
  }

  return <>
    <RoomHeader title={en ? 'White Tower' : 'Torre Branca'} danger={!open}
      badge={open ? (en ? 'Passage open' : 'Passagem aberta') : en ? 'Guarded' : 'Vigiada'} />
    <p className="nr-lead">{open
      ? (en ? `The passage leads to: ${place}. This map stays as you leave it.` : `A passagem leva para: ${place}. Este mapa fica como você deixar.`)
      : en ? `A guardian blocks the way to: ${place}. Losing ends the journey, like any defeat.`
        : `Um guardião bloqueia o caminho para: ${place}. Perder encerra a jornada, como em qualquer derrota.`}</p>
    <Actions>
      <Action onClick={exitWhiteTower}>{en ? 'Leave' : 'Sair'}</Action>
      {open ? <Action strong onClick={travel}>{below ? (en ? 'Go down' : 'Descer') : en ? 'Go up' : 'Subir'}</Action>
        : <Action strong onClick={challenge}>{en ? 'Challenge' : 'Enfrentar'}</Action>}
    </Actions>
  </>
}
