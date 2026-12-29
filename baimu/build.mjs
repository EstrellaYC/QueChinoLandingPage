import { readFileSync as read, writeFileSync as write, mkdirSync as mkdir, readdirSync } from 'node:fs'
const copy = (a,b)=>write(b,read(a))
const text = p => read(p,'utf8')
const json = p => JSON.stringify(JSON.parse(text(p)))
// Prefix only local resource URLs. Separators in times, dates, time zones, and SVG stay intact.
const scoped = src=>src.replace(/(["'\x60(])\/(?=api\/|admin\b|alumno\.html|estudio\.html|biblioteca\.html|privacidad\.html|\?lang=|\$\{|[\w-]+\.(?:js|css|webp|ttf|png|svg|vtt|mp4)\b)/g,'$1/baimu/')
 .replaceAll('href="/"','href="/baimu/"').replaceAll("href:'/'","href:'/baimu/'").replaceAll("src:'/'","src:'/baimu/'")
const client = file=>scoped(text('public/'+file))
const worker = [
  'const pages = '+ JSON.stringify({home:client('index.html'),studio:client('admin.html'),...Object.fromEntries(readdirSync('public').filter(f=>['alumno.html','estudio.html'].includes(f)).map(f=>['/'+f,client(f)]))}),
  'const curriculum = '+json('curriculum.json'),
  text('scheduling.mjs').replaceAll('export function','function'),
  text('public/unidades.js').replaceAll('export const','const'),
  text('tariffs.mjs').replaceAll('export const','const'),
  text('portal.mjs').replace('export function school','function school'),
  text('payment.mjs').replace('export async function','async function'),
  text('google-events.mjs').replaceAll('export async function','async function'),
  text('google.mjs'),
  text('src/shop.js'),
  text('src/worker.js')
].join('\n')
const dest='dist/client/baimu/'
for(const dir of ['dist/server',dest])mkdir(dir,{recursive:true})
for(const file of readdirSync('public')){
 if(file.endsWith('.html')&&!['privacidad.html','media-kit.html','biblioteca.html'].includes(file))continue
 if(/\.(?:js|css|html)$/.test(file))write(dest+file,client(file))
 else copy('public/'+file,dest+file)
}
write('dist/server/index.js',worker)
write('dist/server/schema.js','export default '+JSON.stringify(['0000_store.sql','0001_auth.sql'].map(file=>text('drizzle/'+file)).join('\n')))

// No account information or privileged pages go to the CDN.
for(const name of ['index.html','alumno.html','estudio.html'])write(dest+name,client(name))
const {default:core}=await import('./dist/server/index.js')
const blank={prepare(sql){
 if(!/^SELECT body FROM docs WHERE id=/.test(sql))throw Error('Unexpected catalog request')
 return {bind(){return this},async first(){return null}}
}}
const response=await core.fetch(new Request('https://www.quechino.com/api/config'),{DB:blank,CLASS_TAX_MODE:'inclusive',BASE_PATH:'/baimu'})
const offer=await response.json()
if(!response.ok||!offer.settings||offer.ready!==false||offer.settings.salesOpen)throw Error('Unsafe static catalog')
write(dest+'catalogo.json',JSON.stringify(offer))
