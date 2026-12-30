import {randomBytes} from 'node:crypto'

// Keep the encryption key outside school.sqlite and the deployment bundle.
// Concurrent cold starts must all use the same stored key, never the losing
// worker's temporary value. A malformed or unreadable key is never overwritten.
export async function calendarKey(store){
 const name='calendar/v1'
 const read=()=>store.get(name,{type:'text',consistency:'strong'})
 let key=await read()
 if(key===null){
  await store.set(name,randomBytes(32).toString('hex'),{onlyIfNew:true})
  key=await read()
 }
 if(typeof key!=='string'||!/^[a-f0-9]{64}$/.test(key))throw Error('Calendar key unavailable')
 return key
}
