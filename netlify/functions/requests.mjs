const dest='anup@oneortho.com, joey@oneortho.com'
const reply=(status,obj={})=>Response.json(obj,{status,headers:{'cache-control':'no-store'}})
export const config={rateLimit:{windowLimit:5,windowSize:60,aggregateBy:['ip']}}
export default async function handle(req){
const env=process.env
const enabled=!!(env.ONEORTHO_APPROVED==='yes'&&env.OO_CLIENT_ID&&env.OO_CLIENT_SECRET&&env.OO_REFRESH_TOKEN&&/^[-a-z0-9._]+@oneortho\.com$/i.test(env.OO_FROM||''))
if(req.method==='GET')return reply(200,{enabled})
if(!enabled)return reply(503)
if(req.method!=='POST'||req.headers.get('origin')!==new URL(req.url).origin||req.headers.get('content-type')!=='application/json')return reply(403)
if(Number(req.headers.get('content-length'))>4000)return reply(413)
try{
const raw=await req.text();if(raw.length>4000)return reply(413)
const d=JSON.parse(raw),history=d.kind==='history'
if(d.website||!['callback','history'].includes(d.kind)||typeof d.first!=='string'||!d.first.trim()||!/^[-\p{L}\p{M} ’'.]{1,55}$/u.test(d.first)||typeof d.phone!=='string'||!/^[- .()0-9]{10,22}$/.test(d.phone)||d.phone.replace(/\D/g,'').length!==10)return reply(400)
let message='First name: '+d.first+'\nPhone: '+d.phone
if(history){
 if(!Array.isArray(d.answers)||d.answers.length!==8||d.answers.some(v=>typeof v!=='string'||!/^[-\p{L} ,’–0-9]{1,65}$/u.test(v)))return reply(400)
 const labels=['Joint','Side','Onset','Duration','Concern or injury','Activity','Imaging','Goal']
 message+='\nPatient-reported summary. Verify identity before filing.\n'+d.answers.map((v,i)=>labels[i]+': '+v).join('\n')
}else{
 if(!['Morning','Afternoon','Any time'].includes(d.when))return reply(400)
 message+='\nPreferred callback time (Dallas): '+d.when
}
const payload=['From: '+env.OO_FROM,'To: '+dest,'Subject: OneOrtho website submission','MIME-Version: 1.0','Content-Type: text/plain; charset=UTF-8','Content-Transfer-Encoding: base64','',Buffer.from(message).toString('base64').match(/.{1,76}/g).join('\r\n')].join('\r\n')
const token=await fetch('https://oauth2.googleapis.com/token',{method:'POST',body:new URLSearchParams({client_id:env.OO_CLIENT_ID,client_secret:env.OO_CLIENT_SECRET,refresh_token:env.OO_REFRESH_TOKEN,grant_type:'refresh_token'}),signal:AbortSignal.timeout(4500)})
if(!token.ok)return reply(502)
const {access_token}=await token.json()
const r=await fetch('https://gmail.googleapis.com/gmail/v1/users/me/messages/send',{method:'POST',headers:{authorization:'Bearer '+access_token,'content-type':'application/json'},body:JSON.stringify({raw:Buffer.from(payload).toString('base64url')}),signal:AbortSignal.timeout(7000)})
return r.ok&&(await r.json()).id?reply(200,{accepted:true}):reply(502)
}catch{return reply(502)}
}
