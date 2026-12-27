import { useEffect, useRef, useState } from 'react'
import {
  Award, BarChart3, Castle, Check, Compass, Crown, Gem, LockKeyhole,
  Medal, Store, Swords, Trophy, Users, WandSparkles,
} from 'lucide-react'
import { ACHIEVEMENTS, ACHIEVEMENT_CATEGORIES, type AchievementCategory } from '../data/achievements'
import { HERO_SKINS } from '../data/skins'
import { requestCriticalCloudSave } from '../lib/cloudAutosave'
import { achievementProgress } from '../modules/progression/achievements'
import type { Cycle } from '../modules/progression/cycle'
import { useMapStore } from '../store/mapStore'
import { useSettingsStore } from '../store/settingsStore'
import { useUIStore } from '../store/uiStore'
import { HeroSprite } from './icons/hero/HeroComposer'
import { heroDye } from './icons/hero/HeroDyes'
import './AchievementPanel.css'

type Language = 'pt' | 'en'
type Scope = 'journey' | 'existence' | 'lifetime'
type Skin = Pick<typeof HERO_SKINS[number], 'id' | 'name' | 'cost'>
type Progress = ReturnType<typeof achievementProgress>[number]
const categories = {
  combat: { pt: 'Combate', en: 'Combat', icon: Swords },
  exploration: { pt: 'Exploração', en: 'Exploration', icon: Compass },
  party: { pt: 'Grupo', en: 'Party', icon: Users },
  magic: { pt: 'Magia', en: 'Magic', icon: WandSparkles },
  treasure: { pt: 'Tesouro', en: 'Treasure', icon: Gem },
  tower: { pt: 'Torres', en: 'Towers', icon: Castle },
}
const views = [
  { id: 'list', pt: 'Conquistas', en: 'Achievements', icon: Medal },
  { id: 'stats', pt: 'Estatísticas', en: 'Statistics', icon: BarChart3 },
  { id: 'titles', pt: 'Títulos', en: 'Titles', icon: Crown },
  { id: 'shop', pt: 'Loja', en: 'Shop', icon: Store },
] as const
const stats = {
  victories: ['Vitórias do herói', 'Hero victories'],
  bossesDefeated: ['Chefes derrotados', 'Bosses defeated'],
  defeats: ['Derrotas', 'Defeats'],
  escapes: ['Fugas', 'Escapes'],
  xpEarned: ['Experiência ganha', 'Experience earned'],
  levelsGained: ['Níveis ganhos', 'Levels gained'],
  goldEarned: ['Ouro recebido', 'Gold earned'],
  spellsCreated: ['Magias criadas', 'Spells created'],
  chestsOpened: ['Baús abertos', 'Chests opened'],
  tilesPlaced: ['Peças colocadas', 'Tiles placed'],
  tilesExplored: ['Casas exploradas', 'Tiles explored'],
  dungeonTilesPlaced: ['Peças em masmorras', 'Dungeon tiles placed'],
  dungeonTilesExplored: ['Casas exploradas em masmorras', 'Dungeon tiles explored'],
  redTowersCleared: ['Torres Vermelhas vencidas', 'Red Towers cleared'],
  redTowersBlocked: ['Torres Vermelhas sem encaixe', 'Red Towers blocked'],
  questsCompleted: ['Missões concluídas', 'Quests completed'],
  explorerVictories: ['Vitórias dos exploradores', 'Explorer victories'],
  explorerDefeats: ['Derrotas dos exploradores', 'Explorer defeats'],
  journeysEnded: ['Jornadas encerradas', 'Journeys ended'],
  manualResets: ['Reinícios manuais', 'Manual resets'],
  stuckResets: ['Reinícios sem encaixe', 'No-move resets'],
} satisfies Record<keyof Cycle['lifetime'], [string, string]>

function save(changed: boolean) {
  if (changed) requestCriticalCloudSave()
}

function Statistics({ lang, cycle }: { lang: Language; cycle: Cycle }) {
  const [scope, setScope] = useState<Scope>('journey')
  const en = lang === 'en'
  const number = new Intl.NumberFormat(en ? 'en-US' : 'pt-BR')
  return <>
    <div className="ac-switch">
      {(['journey', 'existence', 'lifetime'] as const).map((id, i) =>
        <button key={id} aria-pressed={scope === id} onClick={() => setScope(id)}>
          {(en ? ['Journey', 'Existence', 'Lifetime'] : ['Jornada', 'Existência', 'Histórico'])[i]}
        </button>)}
    </div>
    <dl className="ac-stats">
      {(Object.keys(stats) as (keyof typeof stats)[]).map(key =>
        <div key={key} data-stat={key}><dt>{stats[key][en ? 1 : 0]}</dt><dd>{number.format(cycle[scope][key])}</dd></div>)}
    </dl>
  </>
}

function Badge({ category, complete }: { category: AchievementCategory; complete: boolean }) {
  const Icon = categories[category].icon
  return <span className="ac-badge" data-category={category} aria-hidden="true">
    <Icon size={24} />{complete && <Check size={16} />}
  </span>
}

function Records({ lang, entries }: { lang: Language; entries: Progress[] }) {
  const en = lang === 'en'
  const [status, setStatus] = useState('')
  const [category, setCategory] = useState('')
  const results = entries.filter(a => a.hidden ? !category && status !== 'done' :
    (!category || a.category === category) && (!status || a.unlocked === (status === 'done')))
  return <>
    <div className="ac-filters">
      <select value={category} aria-label={en ? 'Category' : 'Categoria'} onChange={e => setCategory(e.target.value)}>
        <option value="">{en ? 'All categories' : 'Todas as categorias'}</option>
        {ACHIEVEMENT_CATEGORIES.map(id => <option key={id} value={id}>{categories[id][lang]}</option>)}
      </select>
      <select value={status} aria-label={en ? 'Progress' : 'Progresso'} onChange={e => setStatus(e.target.value)}>
        <option value="">{en ? 'All' : 'Todas'}</option>
        <option value="done">{en ? 'Unlocked' : 'Concluídas'}</option>
        <option value="todo">{en ? 'In progress' : 'Em curso'}</option>
      </select>
    </div>
    <div className="ac-grid">
      {results.map((a, i) => a.hidden ?
        <article key={i} className="ac-secret"><LockKeyhole size={21} />{en ? 'Secret achievement' : 'Conquista secreta'}</article> :
        <article key={a.id} data-done={a.unlocked}>
          <div className="ac-row">
            <Badge category={a.category} complete={a.unlocked} />
            <div className="ac-name"><small>{categories[a.category][lang]}</small><h3>{a.name}</h3></div>
            <strong className="ac-price" aria-label={a.points + (en ? ' points' : ' pontos')}><Award size={17} />{a.points}</strong>
          </div>
          <p>{a.description}</p>
          {a.title && <span className="ac-reward"><Crown size={15} />{a.title}</span>}
          <div className="ac-progress">
            {a.goals.map(g => <div key={g.event}>
              {a.goals.length > 1 && <small>{stats[g.event][en ? 1 : 0]}</small>}
              <progress aria-label={stats[g.event][en ? 1 : 0]} value={g.current} max={g.target} />
              <b>{g.current} / {g.target}</b>
            </div>)}
          </div>
        </article>)}
    </div>
    {!results.length && <p className="ac-empty" role="status">{en ? 'No matching achievements.' : 'Nenhuma conquista com esses filtros.'}</p>}
  </>
}

function Titles({ lang, entries, title }: { lang: Language; entries: Progress[]; title: string | null }) {
  const en = lang === 'en'
  return <div className="ac-grid">
    {entries.map(a => {
      if (a.hidden || !a.title) return null
      const active = title === a.id
      return <article key={a.id} data-done={active}>
        <div className="ac-row">
          <Badge category={a.category} complete={active} />
          <div className="ac-name"><small>{a.name}</small><h3>{a.title}</h3></div>
        </div>
        {a.unlocked ?
          <button aria-pressed={active} onClick={() => save(useMapStore.getState().equipTitle(active ? null : a.id))}>
            {active ? (en ? 'Remove title' : 'Remover título') : (en ? 'Equip title' : 'Usar título')}
          </button> : <p className="ac-lock"><LockKeyhole size={15} />{a.description}</p>}
      </article>
    })}
  </div>
}

function Preview({ id }: { id: string }) {
  return <div className="ac-preview" style={heroDye(id === 'default' ? null : id)} aria-hidden="true"><HeroSprite size={71} /></div>
}

function Shop({ lang, cycle }: { lang: Language; cycle: Cycle }) {
  const en = lang === 'en'
  const dialog = useRef<HTMLDialogElement>(null)
  const [pending, setPending] = useState<Skin | null>(null)
  const { skin, ownedSkins } = cycle.cosmetics
  const balance = cycle.achievements.points
  useEffect(() => { if (pending) dialog.current?.showModal() }, [pending])
  const original = { id: 'default', name: { pt: 'Original', en: 'Original' }, cost: 0 }
  return <>
    <div className="ac-grid ac-shop">
      {[original, ...HERO_SKINS].map(item => {
        const owned = item === original || ownedSkins.includes(item.id)
        const active = item.id === (skin ?? 'default')
        return <article key={item.id} data-done={active} data-item={item.id}>
          <Preview id={item.id} />
          <h3>{item.name[lang]}</h3>
          {owned ? <button disabled={active} onClick={() => save(useMapStore.getState().equipSkin(item === original ? null : item.id))}>
            {active && <Check size={16} />}{active ? (en ? 'Equipped' : 'Em uso') : (en ? 'Equip' : 'Equipar')}
          </button> :
          <button disabled={item.cost > balance} onClick={() => setPending(item)}>
            {en ? 'Buy' : 'Comprar'} <span className="ac-price"><Award size={16} />{item.cost}</span>
          </button>}
        </article>
      })}
    </div>
    <dialog ref={dialog} aria-labelledby="ac-purchase" aria-describedby="ac-balance" onClose={() => setPending(null)}>
      {pending && <>
        <Preview id={pending.id} />
        <h3 id="ac-purchase">{en ? 'Buy ' : 'Comprar '}{pending.name[lang]}?</h3>
        <p id="ac-balance">{pending.cost} {en ? 'points' : 'pontos'} · {en ? 'Remaining balance' : 'Saldo após a compra'}: {balance - pending.cost}</p>
        <div className="ac-row">
          <button onClick={() => dialog.current?.close()}>{en ? 'Cancel' : 'Cancelar'}</button>
          <button className="ac-confirm" disabled={balance < pending.cost || ownedSkins.includes(pending.id)}
            onClick={() => {
              save(useMapStore.getState().buySkin(pending.id))
              dialog.current?.close()
            }}>{en ? 'Confirm' : 'Confirmar'}</button>
        </div>
      </>}
    </dialog>
  </>
}

export default function AchievementPanel() {
  const lang = useSettingsStore(s => s.lang)
  const en = lang === 'en'
  const view = useUIStore(s => s.achievementView)
  const change = useUIStore(s => s.setAchievementView)
  const cycle = useMapStore(s => s.cycle)
  const { points, lifetimePoints, unlocked } = cycle.achievements
  const entries = achievementProgress(cycle, lang)
  return <section className="ac-panel" aria-labelledby="ac-heading">
    <header>
      <div className="ac-row">
        <Trophy size={30} />
        <div className="ac-name">
          <h2 id="ac-heading">{en ? 'Achievements' : 'Conquistas'}</h2>
          <div className="ac-row"><progress aria-labelledby="ac-heading" value={unlocked.length} max={ACHIEVEMENTS.length} />
            <b>{unlocked.length} / {ACHIEVEMENTS.length}</b>
          </div>
        </div>
      </div>
      <div className="ac-balance" aria-live="polite">
        <strong><Award size={20} />{points} {en ? 'points' : 'pontos'}</strong>
        <small>{en ? 'Total earned' : 'Total ganho'}: {lifetimePoints}</small>
      </div>
    </header>
    <div className="ac-switch">
      {views.map(({ id, icon: Icon, ...label }) =>
        <button key={id} data-view={id} aria-pressed={view === id} onClick={() => change(id)}>
          <Icon size={18} />{label[lang]}
        </button>)}
    </div>
    {view === 'list' && <Records lang={lang} entries={entries} />}
    {view === 'stats' && <Statistics lang={lang} cycle={cycle} />}
    {view === 'titles' && <Titles lang={lang} entries={entries} title={cycle.cosmetics.title} />}
    {view === 'shop' && <Shop lang={lang} cycle={cycle} />}
  </section>
}
