// Comptes StoryVerse AI côté serveur (Vercel + Upstash Redis).
// Variables d'environnement : KV_REST_API_URL + KV_REST_API_TOKEN (ou UPSTASH_REDIS_REST_URL + UPSTASH_REDIS_REST_TOKEN)
import {scryptSync,randomBytes,timingSafeEqual} from "crypto";
const URL_=process.env.KV_REST_API_URL||process.env.UPSTASH_REDIS_REST_URL,TOK=process.env.KV_REST_API_TOKEN||process.env.UPSTASH_REDIS_REST_TOKEN,MAX=5;
const rc=async(...c)=>{const r=await fetch(URL_,{method:"POST",headers:{Authorization:"Bearer "+TOK},body:JSON.stringify(c)});if(!r.ok)throw new Error("redis");return (await r.json()).result};
const day=()=>new Date().toLocaleDateString("sv-SE",{timeZone:"Europe/Paris"});
const normId=v=>{v=String(v||"").trim();const ph=v.replace(/[\s.\-()]/g,"");if(/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v)&&v.length<=120)return v.toLowerCase();if(/^\+?\d{8,15}$/.test(ph))return ph;return null};
const hashPw=(pw,salt)=>scryptSync(pw,salt,32).toString("hex");
const DEV=["phone","tab","pc"],FMT=["9:16","16:9","1:1"];
const clean=b=>({idea:String(b.idea||"").slice(0,600),chars:(Array.isArray(b.chars)?b.chars:[]).slice(0,4).map(c=>({n:String(c.n||"").slice(0,20),c:/^#[0-9a-f]{6}$/i.test(c.c)?c.c:"#38bdf8"})),main:Math.max(0,Math.min(3,parseInt(b.main)||0)),dur:String(b.dur||"").slice(0,4),fmt:FMT.includes(b.fmt)?b.fmt:"9:16",date:String(b.date||"").slice(0,20)});
async function newToken(id){const t=randomBytes(32).toString("hex");await rc("SET","t:"+t,id,"EX",60*60*24*30);return t}
async function payload(id,token){
  const u=JSON.parse(await rc("GET","u:"+id)),n=Number(await rc("GET","n:"+id+":"+day()))||0,h=JSON.parse((await rc("GET","h:"+id))||"[]");
  return {token,profile:{id,pseudo:u.pseudo||"",now:u.now||[],use:u.use||[]},used:n,hist:h}}
async function authId(req){const m=/^Bearer ([a-f0-9]{64})$/.exec(req.headers.authorization||"");if(!m)return null;return await rc("GET","t:"+m[1])}
export default async function handler(req,res){
  if(req.method!=="POST")return res.status(405).end();
  if(!URL_||!TOK)return res.status(500).json({error:"config"});
  const b=typeof req.body==="string"?JSON.parse(req.body||"{}"):(req.body||{}),out=(c,j)=>res.status(c).json(j);
  try{
    const a=b.action;
    if(a==="signup"||a==="login"){
      const id=normId(b.id),pw=String(b.password||"");
      if(!id||pw.length<6||pw.length>200)return out(400,{error:"bad"});
      if(a==="signup"){
        const salt=randomBytes(16).toString("hex"),ok=await rc("SET","u:"+id,JSON.stringify({s:salt,h:hashPw(pw,salt),pseudo:"",now:[],use:[],created:Date.now()}),"NX");
        if(!ok)return out(409,{error:"exists"});
        return out(200,await payload(id,await newToken(id)))}
      const tries=await rc("INCR","r:"+id);if(tries===1)await rc("EXPIRE","r:"+id,900);if(tries>8)return out(429,{error:"rate"});
      const raw=await rc("GET","u:"+id);if(!raw)return out(401,{error:"bad"});
      const u=JSON.parse(raw),x=Buffer.from(hashPw(pw,u.s),"hex"),y=Buffer.from(u.h,"hex");
      if(x.length!==y.length||!timingSafeEqual(x,y))return out(401,{error:"bad"});
      await rc("DEL","r:"+id);return out(200,await payload(id,await newToken(id)))}
    if(a==="get"){const cid=String(b.id||"");if(!/^[A-Za-z0-9_-]{16}$/.test(cid))return out(400,{error:"bad"});const raw=await rc("GET","c:"+cid);return raw?out(200,JSON.parse(raw)):out(404,{error:"notfound"})}
    const id=await authId(req);if(!id)return out(401,{error:"auth"});
    if(a==="share"){const cid=randomBytes(12).toString("base64url").slice(0,16);await rc("SET","c:"+cid,JSON.stringify(clean(b)));return out(200,{id:cid})}
    if(a==="me")return out(200,await payload(id,null));
    if(a==="logout"){const m=/^Bearer ([a-f0-9]{64})$/.exec(req.headers.authorization||"");await rc("DEL","t:"+m[1]);return out(200,{ok:1})}
    if(a==="profile"){const u=JSON.parse(await rc("GET","u:"+id));u.pseudo=String(b.pseudo||"").slice(0,24);u.now=(Array.isArray(b.now)?b.now:[]).filter(v=>DEV.includes(v));u.use=(Array.isArray(b.use)?b.use:[]).filter(v=>DEV.includes(v));await rc("SET","u:"+id,JSON.stringify(u));return out(200,{ok:1})}
    if(a==="use"){const k="n:"+id+":"+day(),n=await rc("INCR",k);if(n===1)await rc("EXPIRE",k,172800);if(n>MAX){await rc("DECR",k);return out(429,{error:"limit",used:MAX})}return out(200,{used:n})}
    if(a==="hist"){const e=clean(b);
      const h=JSON.parse((await rc("GET","h:"+id))||"[]");h.push(e);await rc("SET","h:"+id,JSON.stringify(h.slice(-20)));return out(200,{ok:1})}
    if(a==="delete"){await rc("DEL","u:"+id,"h:"+id);return out(200,{ok:1})}
    return out(400,{error:"action"})
  }catch(e){return out(500,{error:"server"})}
}
