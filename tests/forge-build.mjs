import { build } from 'vite'
const outDir='.qa/live/'+(process.env.RUN || 'final')+'-dist'
process.env.VITE_UI='nova'
await build({mode:'github-pages',envFile:false,logLevel:'error',base:'/',build:{outDir},plugins:[{
  name:'synthetic-test-session',
  transform(code,id){
    if(id.endsWith('/src/main.tsx'))return code+`
      import { useHeroStore as h } from './store/heroStore'
      import { useInventoryStore as i } from './store/inventoryStore'
      import { useMapStore as m } from './store/mapStore'
      import { useBattleStore as b } from './store/battleStore'
      import { initialRandomState as r } from './core/simulation'
      window.fixture={hero:h,bag:i,map:m,battle:b,initialRandomState:r}
    `
  }
}]})
