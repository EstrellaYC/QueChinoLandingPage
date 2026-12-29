import {test} from 'node:test'
import assert from 'node:assert/strict'
import {createClipPlayer} from './public/clip-player.js'

function fixture(t){
 const calls=[],states=[]
 const video=Object.assign(new EventTarget(),{
  paused:true,readyState:0,currentTime:0,error:null,
  play(){calls.push('play');this.paused=false;return Promise.resolve()},
  pause(){calls.push('pause');this.paused=true},
  load(){calls.push('load');this.error=null;this.readyState=0;this.currentTime=0},
  removeAttribute(){}
 })
 const player=createClipPlayer(video,state=>states.push(state))
 t?.after(()=>player.dispose())
 return {video,player,calls,states}
}

test('El primer toque inicia el video en el mismo gesto',t=>{
 const {player,calls,states}=fixture(t)
 assert.equal(states.at(-1),'start')
 assert.deepEqual(calls,[])
 player.play()
 assert.deepEqual(calls,['play'])
 assert.equal(states.at(-1),'active')
})

test('El salto a 0:11 inicia la carga y espera los metadatos para buscar',t=>{
 const {video,player,calls}=fixture(t)
 player.play(11.05)
 assert.deepEqual(calls,['play'])
 assert.equal(video.currentTime,0)
 video.readyState=1
 video.dispatchEvent(new Event('loadedmetadata'))
 assert.equal(video.currentTime,11.05)
 video.currentTime=27
 player.play(11.05)
 assert.equal(video.currentTime,11.05)
})

test('Si el navegador bloquea la reproducción se puede volver a tocar',async t=>{
 const {video,player,states}=fixture(t)
 video.play=()=>Promise.reject(new DOMException('','NotAllowedError'))
 await player.play()
 await Promise.resolve()
 assert.equal(states.at(-1),'start')
})

test('Tras un error se puede retomar el video en el mismo segundo con un toque',t=>{
 const {video,player,calls,states}=fixture(t)
 video.currentTime=23
 video.error={code:2}
 video.dispatchEvent(new Event('error'))
 assert.equal(states.at(-1),'error')
 player.retry()
 assert.deepEqual(calls.slice(-2),['load','play'])
 assert.equal(states.at(-1),'active')
 video.readyState=1
 video.dispatchEvent(new Event('loadedmetadata'))
 assert.equal(video.currentTime,23)
})

test('Una espera larga muestra ayuda y el aviso desaparece al reanudar',async t=>{
 t.mock.timers.enable({apis:['setTimeout']})
 const {video,player,states}=fixture(t)
 player.play(11.05)
 await Promise.resolve()
 t.mock.timers.tick(10000)
 assert.equal(states.at(-1),'active')
 video.dispatchEvent(new Event('waiting'))
 t.mock.timers.tick(10000)
 assert.equal(states.at(-1),'slow')
 video.dispatchEvent(new Event('playing'))
 assert.equal(states.at(-1),'active')
})

test('Cerrar detiene el audio e ignora eventos y rechazos pendientes',async()=>{
 const {video,player,calls,states}=fixture()
 let rejectPlay
 video.play=()=>new Promise((_,reject)=>{rejectPlay=reject})
 const pending=player.play(11.05)
 player.dispose()
 assert.ok(calls.includes('pause'))
 const count=states.length
 video.readyState=1
 video.dispatchEvent(new Event('loadedmetadata'))
 video.dispatchEvent(new Event('error'))
 rejectPlay(new DOMException('','NotAllowedError'))
 await pending
 await Promise.resolve()
 assert.equal(video.currentTime,0)
 assert.equal(states.length,count)
})
