import type { MonsterTrait } from '../types/monster'

/** What the player reads about each species. The rules live in modules/fight/combat.ts. */
export const TRAIT_INFO: Record<MonsterTrait, { pt: string; en: string }> = {
  venom: {
    pt: 'Veneno acumulado: cada nova picada soma ao veneno anterior, até 4 vezes.',
    en: 'Stacking venom: each new sting adds to the poison, up to 4 times.',
  },
  ambush: {
    pt: 'Emboscada: ataca primeiro, e os golpes que acertam nesse turno são críticos.',
    en: 'Ambush: strikes first, and every hit that lands in that turn is critical.',
  },
  bandages: {
    pt: 'Bandagens: recupera vida nos primeiros turnos. Não recupera enquanto queima.',
    en: 'Bandages: heals during the first turns. Cannot heal while burning.',
  },
  scavenger: {
    pt: 'Carniceiro: quanto menos vida você tem, mais forte ele bate.',
    en: 'Scavenger: the less health you have, the harder it hits.',
  },
  kindling: {
    pt: 'Combustão: a Fúria enche duas vezes mais rápido enquanto você queima.',
    en: 'Kindling: Fury fills twice as fast while you burn.',
  },
}
