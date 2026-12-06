const API='https://api.cloudflare.com/client/v4';
function cfg(){const token=process.env.CLOUDFLARE_API_TOKEN,zone=process.env.CLOUDFLARE_ZONE_ID;if(!token||!zone)throw new Error('Cloudflare DNS is not configured.');return{token,zone};}
async function call(path,options={}){const{token}=cfg();const r=await fetch(API+path,{...options,headers:{Authorization:'Bearer '+token,'Content-Type':'application/json',...(options.headers||{})}});const j=await r.json().catch(()=>({}));if(!r.ok||!j.success)throw new Error((j.errors||[]).map(x=>x.message).join('; ')||'Cloudflare API error '+r.status);return j.result;}
async function createCname(name,target){const{zone}=cfg();const r=await call('/zones/'+zone+'/dns_records',{method:'POST',body:JSON.stringify({type:'CNAME',name,content:target,ttl:1,proxied:false})});return r.id;}
async function deleteRecord(id){const{zone}=cfg();return call('/zones/'+zone+'/dns_records/'+encodeURIComponent(id),{method:'DELETE'});}
async function check(){const{zone}=cfg();return call('/zones/'+zone);}
module.exports={createCname,deleteRecord,check};
