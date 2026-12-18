const a=require('../server/assistant');
(async()=>{for(const q of process.argv.slice(2)){const r=await a.ask(q,'investor',{noLog:true});console.log('\nQ:',q,'\n ->',r.refused?'REFUSED '+r.category:r.notInRecord?'NOT IN RECORD':'', r.sources.map(s=>s.id).join(','), '\n   ',r.answer.slice(0,170))}})()
