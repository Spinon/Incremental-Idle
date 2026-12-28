import { BookOpen, Crosshair, Leaf, ShieldPlus, Sparkles, Star, Swords } from 'lucide-react'

/** The picture of each attribute and what a point in it improves. */
export const ATTRIBUTE_HINTS = {
  forca: [Swords, 'Ataque, crítico e stamina', 'Attack, crit and stamina'],
  agilidade: [Leaf, 'Velocidade e esquiva', 'Speed and dodge'],
  destreza: [Crosshair, 'Precisão e chance crítica', 'Accuracy and crit chance'],
  vitalidade: [ShieldPlus, 'Defesa, vida e stamina', 'Defense, HP and stamina'],
  inteligencia: [Sparkles, 'Poder e defesa mágica', 'Magic power and defense'],
  sabedoria: [BookOpen, 'Mana, cura e visão', 'Mana, healing and vision'],
  carisma: [Star, 'Ouro, itens e experiência', 'Gold, drops and XP'],
} as const
