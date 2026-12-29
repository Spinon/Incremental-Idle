import { useEffect, useRef, useState } from 'react'
import { HeroSprite } from '../components/icons/hero/HeroComposer'
import { heroDye } from '../components/icons/hero/HeroDyes'
import { ACHIEVEMENT_CATEGORIES, ACHIEVEMENTS, type AchievementCategory } from '../data/achievements'
import { HERO_SKINS } from '../data/skins'
import { requestCriticalCloudSave } from '../lib/cloudAutosave'
import { achievementProgress } from '../modules/progression/achievements'
import type { Cycle } from '../modules/progression/cycle'
import { useMapStore } from '../store/mapStore'
import { useSettingsStore } from '../store/settingsStore'
import { useUIStore } from '../store/uiStore'
import { number } from './gearText'
import { Meter, Note } from './JournalParts'
import JournalQuests from './JournalQuests'
import { CATEGORIES, COUNTER_GROUPS, COUNTERS } from './journalText'
import './grimoire.css'
import './journal.css'

const TABS = {
  quests: ['Missões', 'Quests'], list: ['Conquistas', 'Achievements'], stats: ['Estatísticas', 'Statistics'],
  titles: ['Títulos', 'Titles'], shop: ['Loja', 'Shop'],
} as const
type Tab = keyof typeof TABS
type Status = '' | 'done' | 'todo'
type Scope = 'journey' | 'existence' | 'lifetime'
type Progress = ReturnType<typeof achievementProgress>
interface Props { en: boolean; cycle: Cycle }

function save(changed: boolean) {
  if (changed) requestCriticalCloudSave()
}

/** Quests, achievements, counters, titles and the shop in one sheet. Notices still open it through the tab and the view. */
export default function NovaJournal() {
  const en = useSettingsStore(s => s.lang === 'en')
  const view = useUIStore(s => s.achievementView)
  const tab: Tab = useUIStore(s => s.activeTab) === 'quests' ? 'quests' : view
  const cycle = useMapStore(s => s.cycle)
  const entries = achievementProgress(cycle, en ? 'en' : 'pt')
  const root = useRef<HTMLDivElement>(null)
  useEffect(() => { root.current?.closest('.nv-sheet')?.scrollTo({ top: 0 }) }, [tab])

  function open(next: Tab) {
    const ui = useUIStore.getState()
    ui.setActiveTab(next === 'quests' ? 'quests' : 'achievements')
    if (next !== 'quests') ui.setAchievementView(next)
  }

  return (
    <div className="ng nj" ref={root}>
      <header><h2>{en ? 'Journal' : 'Diário'}</h2></header>
      <div className="ng-tabs" role="group" aria-label={en ? 'Journal' : 'Diário'}>
        {(Object.keys(TABS) as Tab[]).map(id => (
          <button key={id} type="button" data-tab={id} aria-pressed={tab === id} onClick={() => open(id)}>{TABS[id][en ? 1 : 0]}</button>
        ))}
      </div>
      {tab === 'quests' && <JournalQuests en={en} />}
      {tab === 'list' && <Achievements en={en} cycle={cycle} entries={entries} />}
      {tab === 'stats' && <Statistics en={en} cycle={cycle} />}
      {tab === 'titles' && <Titles en={en} cycle={cycle} entries={entries} />}
      {tab === 'shop' && <Shop en={en} cycle={cycle} />}
    </div>
  )
}

function Balance({ en, cycle }: Props) {
  const { points, lifetimePoints, unlocked } = cycle.achievements, all = ACHIEVEMENTS.length
  const text = en ? `${unlocked.length} of ${all} achievements` : `${unlocked.length} de ${all} conquistas`
  return (
    <div className="nj-balance" aria-live="polite">
      <Note of="point" />
      <div><b>{number(points, en)} {en ? `point${points === 1 ? '' : 's'}` : `ponto${points === 1 ? '' : 's'}`}</b>
        <span>{en ? 'Total earned' : 'Total ganho'}: {number(lifetimePoints, en)}</span></div>
      <div><span>{text}</span><Meter value={unlocked.length} max={all} label={text} /></div>
    </div>
  )
}

function Options<T extends string>({ label, value, options, onChange }: {
  label: string; value: T; options: [T, string][]; onChange(value: T): void
}) {
  return (
    <div className="nj-options" role="group" aria-label={label}>
      {options.map(([id, name]) => <button key={id} type="button" aria-pressed={value === id} onClick={() => onChange(id)}>{name}</button>)}
    </div>
  )
}

function Achievements({ en, cycle, entries }: Props & { entries: Progress }) {
  const [category, setCategory] = useState<AchievementCategory | ''>('')
  const [status, setStatus] = useState<Status>('')
  const lang = en ? 1 : 0
  const shown = entries.filter(a => a.hidden ? !category && status !== 'done'
    : (!category || a.category === category) && (!status || a.unlocked === (status === 'done')))
  return <>
    <Balance en={en} cycle={cycle} />
    <div className="nj-categories" role="group" aria-label={en ? 'Category' : 'Categoria'}>
      <button type="button" aria-pressed={!category} onClick={() => setCategory('')}>{en ? 'All' : 'Todas'}</button>
      {ACHIEVEMENT_CATEGORIES.map(id => (
        <button key={id} type="button" aria-pressed={category === id} onClick={() => setCategory(id)}
          title={CATEGORIES[id][lang]} aria-label={CATEGORIES[id][lang]}><Note of={id} /></button>
      ))}
    </div>
    <Options<Status> label={en ? 'Progress' : 'Progresso'} value={status} onChange={setStatus} options={en
      ? [['', 'All'], ['done', 'Unlocked'], ['todo', 'In progress']] : [['', 'Todas'], ['done', 'Concluídas'], ['todo', 'Em curso']]} />
    <div>
      {shown.map((a, i) => a.hidden
        ? <article key={i} className="nj-entry" data-old><Note of="locked" /><b>{en ? 'Secret achievement' : 'Conquista secreta'}</b></article>
        : <article key={a.id} className="nj-entry" data-id={a.id} data-todo={!a.unlocked}>
          <Note of={a.category} />
          <div><b>{a.name}</b><small>{CATEGORIES[a.category][lang]}</small></div>
          <strong title={`${a.points} ${en ? 'points' : 'pontos'}${a.unlocked ? (en ? ', unlocked' : ', concluída') : ''}`}>
            {a.unlocked && <Note of="done" />}<Note of="point" />{a.points}</strong>
          <p className="nj-soft">{a.description}</p>
          {a.title && <p className="nj-prize"><Note of="title" />{en ? 'Unlocks the title' : 'Libera o título'} {a.title}</p>}
          {a.goals.map(goal => (
            <div key={goal.event} className="nj-count">
              {a.goals.length > 1 && <small>{COUNTERS[goal.event][lang]}</small>}
              <Meter value={goal.current} max={goal.target} label={COUNTERS[goal.event][lang]} />
              <span>{number(goal.current, en)} / {number(goal.target, en)}</span>
            </div>
          ))}
        </article>)}
      {!shown.length && <p className="ng-empty" role="status">{en ? 'No matching achievements.' : 'Nenhuma conquista com esses filtros.'}</p>}
    </div>
  </>
}

function Statistics({ en, cycle }: Props) {
  const [scope, setScope] = useState<Scope>('journey')
  const lang = en ? 1 : 0
  return <>
    <Options<Scope> label={en ? 'Period' : 'Período'} value={scope} onChange={setScope} options={en
      ? [['journey', 'Journey'], ['existence', 'Existence'], ['lifetime', 'Lifetime']]
      : [['journey', 'Jornada'], ['existence', 'Existência'], ['lifetime', 'Histórico']]} />
    {COUNTER_GROUPS.map(({ name, counters }) => (
      <section key={name[1]}>
        <h3>{name[lang]}</h3>
        <dl>{counters.map(id => <div key={id} data-stat={id}><dt>{COUNTERS[id][lang]}</dt><dd>{number(cycle[scope][id], en)}</dd></div>)}</dl>
      </section>
    ))}
  </>
}

function Titles({ en, cycle, entries }: Props & { entries: Progress }) {
  const used = cycle.cosmetics.title
  const titles = entries.flatMap(a => a.hidden || !a.title ? [] : [a]).sort((a, b) => +b.unlocked - +a.unlocked)
  const current = titles.find(a => a.id === used)
  return <>
    <p className="nj-using" role="status">{current ? `${en ? 'In use' : 'Em uso'}: ${current.title}` : en ? 'No title in use.' : 'Nenhum título em uso.'}</p>
    <div>
      {titles.map(a => (
        <div key={a.id} className="nj-title" data-old={!a.unlocked}>
          <Note of={a.unlocked ? 'title' : 'locked'} />
          <div><b>{a.title}</b><span className="nj-soft">{a.unlocked ? a.name : a.description}</span></div>
          {a.unlocked && <button type="button" className="ng-button" data-strong={used !== a.id} aria-pressed={used === a.id}
            onClick={() => save(useMapStore.getState().equipTitle(used === a.id ? null : a.id))}>
            {used === a.id ? (en ? 'Remove' : 'Remover') : en ? 'Use' : 'Usar'}</button>}
        </div>
      ))}
    </div>
  </>
}

function Model({ id, size }: { id: string; size: number }) {
  return <span className="nj-model" style={heroDye(id === 'default' ? null : id)} aria-hidden="true"><HeroSprite size={size} /></span>
}

function Shop({ en, cycle }: Props) {
  const lang = en ? 'en' : 'pt'
  const { skin, ownedSkins } = cycle.cosmetics, { points } = cycle.achievements
  const [pending, setPending] = useState<typeof HERO_SKINS[number]>()
  const confirm = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    if (!pending) return
    confirm.current?.focus({ preventScroll: true })
    const key = (event: KeyboardEvent) => { if (event.key === 'Escape') setPending(undefined) }
    document.addEventListener('keydown', key)
    return () => document.removeEventListener('keydown', key)
  }, [pending])

  function card(id: string, name: string, action: React.ReactNode) {
    return <article key={id} data-item={id} data-used={id === (skin ?? 'default')}><Model id={id} size={104} /><b>{name}</b>{action}</article>
  }
  function wear(id: string) {
    const used = id === (skin ?? 'default')
    return <button type="button" className="ng-button" disabled={used} onClick={() => save(useMapStore.getState().equipSkin(id === 'default' ? null : id))}>
      {used ? (en ? 'In use' : 'Em uso') : en ? 'Use' : 'Usar'}</button>
  }

  return <>
    <Balance en={en} cycle={cycle} />
    <div className="nj-shop">
      {card('default', 'Original', wear('default'))}
      {HERO_SKINS.map(item => card(item.id, item.name[lang], ownedSkins.includes(item.id) ? wear(item.id)
        : <button type="button" className="ng-button" data-strong disabled={item.cost > points} onClick={() => setPending(item)}
          aria-label={en ? `Buy ${item.name.en} for ${item.cost} points` : `Comprar ${item.name.pt} por ${item.cost} pontos`}><Note of="point" />{item.cost}</button>))}
    </div>
    {pending && (
      <div className="ng-bar nj-buy" role="alertdialog" aria-labelledby="nj-buy" aria-describedby="nj-cost">
        <Model id={pending.id} size={64} />
        <div>
          <b id="nj-buy">{en ? 'Buy' : 'Comprar'} {pending.name[lang]}?</b>
          <span id="nj-cost">{en ? `Costs ${pending.cost} points. Balance after purchase: ${points - pending.cost}.`
            : `Custa ${pending.cost} pontos. Saldo após a compra: ${points - pending.cost}.`}</span>
        </div>
        <button type="button" className="ng-button" onClick={() => setPending(undefined)}>{en ? 'Cancel' : 'Cancelar'}</button>
        <button type="button" className="ng-button" data-strong ref={confirm} disabled={points < pending.cost || ownedSkins.includes(pending.id)}
          onClick={() => {
            save(useMapStore.getState().buySkin(pending.id))
            setPending(undefined)
          }}>{en ? 'Confirm' : 'Confirmar'}</button>
      </div>
    )}
  </>
}
