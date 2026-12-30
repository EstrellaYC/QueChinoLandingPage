import {test} from 'node:test'
import assert from 'node:assert/strict'
import {livePackages,installCheckout} from './live-packages.mjs'
import {blobApp} from './blob-store.mjs'
import {tariffs} from './tariffs.mjs'

const base='https://www.quechino.com'
const store={getWithMetadata:async()=>null}
const publicConfig=async env=>{
 const res=await blobApp(new Request(base+'/baimu/api/config'),{...env,BAIMU_ORIGIN:base},{ip:'192.0.2.5'},store)
 assert.equal(res.status,200)
 return res.json()
}
test('El catálogo o una instalación alterados nunca pueden abrir ventas ni sustituir la oferta de producción',async()=>{
 let writes=0
 const vault={async get(){return 'invalid'},async set(){writes++}}
 for(const method of ['GET','POST']){
  const req=new Request(base+'/baimu/api/activate-checkout',{method,headers:{'content-type':'application/octet-stream'},
   body:method==='GET'?undefined:'{"secret":"whsec_untrusted","links":{}}'})
  assert.equal((await installCheckout(req,vault)).status,403)
 }
 assert.equal(writes,0)
 const inactive=await publicConfig(await livePackages(vault))
 assert.equal(inactive.ready,false)
 assert.equal(inactive.salesStatus,'pending_payments')
 assert.equal(inactive.settings.approved,true)
 assert.equal(inactive.settings.salesOpen,false)
})
test('Solo abre los dos mercados con la oferta completa de 60 minutos y el IVA incluido',async()=>{
 const initial=await livePackages({get:async()=>null})
 const links={}
 for(const [market,rate] of Object.entries(tariffs)){
  for(const [count,total] of Object.entries(rate.plans)){
   links[market+'_'+count]={id:'plink_'+market+count,url:'https://buy.stripe.com/example'+market+count,
    total,currency:rate.currency,taxMode:'inclusive'}
  }
 }
 const settings={...initial,OPEN_PACKAGES:'live',STRIPE_LINKS_JSON:JSON.stringify(links),STRIPE_WEBHOOK_SECRET:'whsec_simulationOnly'}
 const config=await publicConfig(settings)
 assert.equal(config.ready,true)
 assert.equal(config.salesStatus,'open')
 assert.equal(config.beta,false)
 assert.deepEqual(config.enabledMarkets,{mx:true,intl:true})
 assert.deepEqual(JSON.parse(settings.TEACHING_SCHEDULE),{zone:'America/Mexico_City',days:[1,2,3,4,5],hours:[9,10,11,17,18,19]})
 for(const lang of ['es','en','zh'])assert.ok(config.settings.policy[lang].includes('60'))
 assert.deepEqual(config.tariffs.mx.plans,{1:60000,4:200000,8:360000,12:499900})
 assert.deepEqual(config.tariffs.intl.plans,{1:3300,4:11200,8:20000,12:27000})
 assert.doesNotMatch(JSON.stringify(config),/whsec_|plink_|buy\.stripe\.com/)
 for(const override of [{OPEN_PACKAGES:''},{INITIAL_CLASS_OFFER:'wrong'},{STRIPE_WEBHOOK_SECRET:''},{STRIPE_LINKS_JSON:'{}'}]){
  assert.equal((await publicConfig({...settings,...override})).ready,false)
 }
})
