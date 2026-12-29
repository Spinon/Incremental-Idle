/** What the map and the rest of the table tell each other without a render. */
export const mapLink: {
  /** The place the map shows when it opens next. */
  at: { x: number; y: number } | null
  /** The player holds a tile, so a room must not take the map away. */
  holding: boolean
} = { at: null, holding: false }
