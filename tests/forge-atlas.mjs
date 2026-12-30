import {chromium} from 'playwright'
import {readFileSync,writeFileSync,mkdirSync} from 'node:fs'
import assert from 'node:assert/strict'
const dir='src/assets/hero/bow/', manifest=JSON.parse(readFileSync(dir+'arco.json'))
const out=dir+'runtime/'
mkdirSync(out,{recursive:true})
const browser=await chromium.launch({executablePath:process.env.CHROMIUM})
const page=await browser.newPage()
try{
 for(const [key,start,rows] of [['guard',0,1],['attack',0,4],['attack',4,2],['idle',0,5]]){
  const clip=key==='guard'?{file:'guard.webp',columns:1,rows:1,cell:512}:manifest[key]
  const rendered=await page.evaluate(async({data,clip,start,rows})=>{
    const img=new Image()
    img.src='data:image/webp;base64,'+data
    await img.decode()
    const {columns,cell}=clip
    const c=document.createElement('canvas')
    c.width=288*columns;c.height=288*rows
    const ctx=c.getContext('2d')
    const row=document.createElement('canvas')
    row.width=row.height=288
    const dc=row.getContext('2d')
    for(let j=0;j<rows;j++) for(let i=0;i<columns;i++){
      dc.clearRect(0,0,288,288)
      dc.drawImage(img,i*cell,(start+j)*cell,cell,cell,0,0,288,288)
      ctx.drawImage(row,i*288,j*288)
    }
    window.raw=ctx.getImageData(0,0,c.width,c.height).data
    return c.toDataURL().split(',')[1]
  },{data:readFileSync(dir+clip.file).toString('base64'),clip,start,rows})
  const name=out+'ranged-'+key+'-'+start+'.png'
  const bytes=process.env.PACK ? Buffer.from(rendered,'base64') : readFileSync(name)
  const result=await page.evaluate(async data=>{
    const img=new Image();img.src='data:image/png;base64,'+data;await img.decode()
    const c=document.createElement('canvas');c.width=img.naturalWidth;c.height=img.naturalHeight
    const ctx=c.getContext('2d');ctx.drawImage(img,0,0)
    const after=ctx.getImageData(0,0,c.width,c.height).data
    if(after.length!==window.raw.length)throw Error('Atlas dimension mismatch')
    let changed=0,max=0
    for(let i=0;i<after.length;i++)if(after[i]!==window.raw[i]){changed++;max=Math.max(max,Math.abs(after[i]-window.raw[i]))}
    return {length:after.length,changed,max}
  },bytes.toString('base64'))
  assert.equal(result.changed,0)
  console.log(name,bytes.length,result)
  if(process.env.PACK)writeFileSync(name,bytes)
 }
}finally{await browser.close()}
