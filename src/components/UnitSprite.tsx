import { MONSTER_MAP } from '../data/monsters'
import { ReactionSlot } from './battle/ReactionSlot'
import type { HeroMotion } from './battle/appearance'
import { HeroSprite } from './icons/hero/HeroComposer'
import { useHeroStore } from '../store/heroStore'
import SpriteSlot, { SpriteOverrides } from './SpriteSlot'
import stand from '../assets/sprites/vigia/white_guardian-idle.png'
import guardianAttack from '../assets/sprites/vigia/white_guardian-attack.png'
import { MonsterSprite, MONSTER_PIXEL_SPRITES, type EnemyMotion } from './icons/MonsterSprites'
import type { MonsterRarity } from '../types/monster'

const guardianArt = { 'white_guardian-idle': stand, 'white_guardian-attack': guardianAttack }
const MONSTER_SPRITE_SIZE = 103
const MONSTER_EMOJI_SIZE = 103
const MONSTER_EMOJI_FONT_SIZE = 70

interface Props {
  side: 'player' | 'enemy'
  monsterType?: string
  monsterRarity?: MonsterRarity
  enraged?: boolean
  monsterVariant?: 'golden' | 'predator' | 'boss'
  heroMotion?: HeroMotion
  onTravel?: (encounter: number, distance: number) => void
  enemyMotion?: EnemyMotion
  slotAttacking?: boolean
  attackDurationMs?: number
}

// ─── Player sprite — reads heroConfig from store ──────────────────────────────

function HeroSvg({ heroMotion, onTravel }: Pick<Props, 'heroMotion' | 'onTravel'>) {
  const config = useHeroStore(s => s.heroConfig)
  return <HeroSprite config={config} size={72} motion={heroMotion} onTravel={onTravel} />
}

// ─── Emoji fallback ───────────────────────────────────────────────────────────

function EnemyEmoji({ emoji }: { emoji: string }) {
  return (
    <div style={{ width: MONSTER_EMOJI_SIZE, height: MONSTER_EMOJI_SIZE }} className="flex items-center justify-center">
      <span
        style={{ fontSize: MONSTER_EMOJI_FONT_SIZE, lineHeight: 1, display: 'block', transform: 'scaleX(-1)', filter: 'drop-shadow(0 2px 8px rgba(0,0,0,0.6))' }}
        role="img"
      >
        {emoji}
      </span>
    </div>
  )
}

export default function UnitSprite({ side, monsterType, monsterRarity, enraged, monsterVariant, enemyMotion, slotAttacking, attackDurationMs, heroMotion, onTravel }: Props) {
  function renderSprite() {
    if (side === 'player') return <HeroSvg heroMotion={heroMotion} onTravel={onTravel} />

    const template = monsterType ? MONSTER_MAP.get(monsterType) : null
    if (!template) return <MonsterSprite monsterId="goblin" size={MONSTER_SPRITE_SIZE} />

    if (MONSTER_PIXEL_SPRITES[template.id]) {
      return (
        <MonsterSprite
          monsterId={template.id}
          rarity={monsterRarity}
          enraged={enraged}
          variant={monsterVariant}
          size={MONSTER_SPRITE_SIZE}
          motion={enemyMotion}
        />
      )
    }
    if (template.id === 'white_guardian') {
      return <Guardian motion={enemyMotion} attacking={slotAttacking} duration={attackDurationMs} />
    }
    const emoji = <EnemyEmoji emoji={template.emoji} />
    const idle = <SpriteSlot name={template.id + '-idle'} size={MONSTER_SPRITE_SIZE}>{emoji}</SpriteSlot>
    return slotAttacking
      ? <SpriteSlot name={template.id + '-attack'} size={MONSTER_SPRITE_SIZE} onceMs={attackDurationMs}>{idle}</SpriteSlot>
      : idle
  }

  return <div className="relative">{renderSprite()}</div>
}

export function Guardian({ motion, attacking, duration, size = 103 }: {
  motion?: EnemyMotion; attacking?: boolean; duration?: number; size?: number
}) {
  const idle = <SpriteSlot name="white_guardian-idle" size={size}>🛡️</SpriteSlot>
  return <span className="relative inline-flex align-bottom" aria-label="white_guardian" style={{ width: size, height: size }}>
    <SpriteOverrides value={guardianArt}>
      {attacking ? <SpriteSlot name="white_guardian-attack" size={size} onceMs={duration}>{idle}</SpriteSlot> : idle}
    </SpriteOverrides>
    {motion && <ReactionSlot id="white_guardian" parts={['white_guardian-body']} speed={motion.speed}
      encounter={motion.encounter} style={{ position: 'absolute', inset: 0, width: size, height: size, imageRendering: 'pixelated' }} />}
  </span>
}
