import {execFileSync} from 'node:child_process'
import {readFileSync} from 'node:fs'
import {fileURLToPath} from 'node:url'
import {mergeKit} from './public/kit-data.js'

const root=fileURLToPath(new URL('../',import.meta.url))
const git=(args,input)=>execFileSync('git',args,{
 cwd:root,encoding:'utf8',input,env:{...process.env,GIT_TERMINAL_PROMPT:'0',GCM_INTERACTIVE:'Never'}
}).trim()
const ref='refs/heads/baimu-metricas'
const project='https://github.com/EstrellaYC/QueChinoLandingPage.git'
const base=JSON.parse(readFileSync(new URL('./public/kit-base.json',import.meta.url)))
const today=new Intl.DateTimeFormat('sv-SE',{timeZone:'America/Mexico_City'}).format(new Date())
const mode=process.argv[2]
if(!['--check','--seed','--publish','--read'].includes(mode))throw Error('Use --check, --read, --seed or --publish')
const json=obj=>JSON.stringify(obj,null,2)+'\n'
const patch=['--seed','--read'].includes(mode)?base:JSON.parse(readFileSync(0,'utf8').replace(/^\uFEFF/,''))
if(!Object.keys(patch).length)throw Error('Empty update')
const checked=mergeKit(base,patch,today,true)
if(mode==='--check'){
 console.log(json(checked))
 process.exit(0)
}
for(const flags of [[],['--push']]){
 if(git(['remote','get-url',...flags,'--all','origin'])!==project)throw Error('Check origin')
}
const head=()=>git(['ls-remote','--heads','origin',ref]).split(/\s/)[0]
const sha=head()
let current=base
if(sha){
 if(mode==='--seed')throw Error('Already initialized')
 if(!/^[a-f0-9]{40}$/.test(sha))throw Error('Unexpected revision')
 git(['fetch','--no-tags','--no-write-fetch-head','origin',ref])
 if(git(['ls-tree','--name-only',sha])!=='metricas.json')throw Error('Unexpected files')
 const remote=JSON.parse(git(['show',sha+':metricas.json']))
 if(Object.keys(remote).length!==Object.keys(base).length)throw Error('Incomplete snapshot')
 current=mergeKit(base,remote,today,true)
}else if(mode!=='--seed')throw Error('Data branch missing')
if(mode==='--read'){
 console.log(json(current))
 process.exit(0)
}
const next=mergeKit(current,patch,today,true)
if(sha&&json(next)===json(current)){
 console.log('No changes')
 process.exit(0)
}
const blob=git(['hash-object','-w','--stdin'],json(next))
const tree=git(['mktree'],'100644 blob '+blob+'\tmetricas.json\n')
const commit=git(['-c','user.name=Codex','-c','user.email=codex@users.noreply.github.com','commit-tree',tree,
 ...(sha?['-p',sha]:[]),'-m','Public media metrics '+today+' [skip ci]'])
git(['push','--no-follow-tags','origin',commit+':'+ref])
if(head()!==commit)throw Error('Check remote revision')
console.log('Verified '+commit+' · '+Object.keys(patch).join(', '))
