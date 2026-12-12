// Fonction serverless (Vercel). Variable d'environnement requise : ANTHROPIC_API_KEY
export default async function handler(req,res){
  if(req.method!=="POST")return res.status(405).end();
  const prompt=String((req.body&&req.body.prompt)||"").slice(0,4000);
  if(!prompt)return res.status(400).json({error:"prompt"});
  const r=await fetch("https://api.anthropic.com/v1/messages",{method:"POST",headers:{"content-type":"application/json","x-api-key":process.env.ANTHROPIC_API_KEY,"anthropic-version":"2023-06-01"},body:JSON.stringify({model:"claude-sonnet-5-5",max_tokens:1500,messages:[{role:"user",content:prompt}]})});
  if(!r.ok)return res.status(502).json({error:"upstream"});
  const d=await r.json(),t=(d.content||[]).map(c=>c.text||"").join(""),m=t.match(/\{[\s\S]*\}/);
  if(!m)return res.status(502).json({error:"format"});
  try{res.status(200).json(JSON.parse(m[0]))}catch(e){res.status(502).json({error:"json"})}
}
