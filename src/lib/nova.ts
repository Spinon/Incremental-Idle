/** The stage-and-table interface (docs/fila/UI-NOVA-01.md). Other builds leave its code out. */
export const NOVA = __UI_NOVA__ && (import.meta.env.VITE_UI === 'nova' || location.search.includes('ui=nova'))
