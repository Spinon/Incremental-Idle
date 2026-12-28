/** The stage-and-table interface (docs/fila/UI-NOVA-01.md), off unless asked for. */
export const NOVA = import.meta.env.VITE_UI === 'nova' || location.search.includes('ui=nova')
