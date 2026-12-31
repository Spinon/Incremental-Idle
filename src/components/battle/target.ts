// Front edges sampled from the idle silhouettes at the chosen height,
// in arena pixels before zoom. Includes the lift of flying creatures.
const surfaces: Record<string, [number, number]> = {
  wolf: [41, 50], demon: [32, 81.7257882882883], giant_spider: [37, 65],
  slime: [36, 43], goblin: [27, 70], bandit: [30, 72],
  scorpion: [34, 50], sand_serpent: [25, 72], mummy: [18, 72],
  vulture: [32, 52], fire_djinn: [11, 75],
}

export function monsterTarget(id: string, gap: number) {
  const [edge, height] = surfaces[id] ?? [24, 54]
  return { x: gap - edge, y: -height }
}
