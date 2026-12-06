require('dotenv').config();
const express=require('express'),session=require('express-session'),bcrypt=require('bcryptjs'),helmet=require('helmet'),{rateLimit}=require('express-rate-limit'),path=require('path');
const{pool,initDb}=require('./db'),dns=require('./cloudflare');
const app=express(),PORT=Number(process.env.PORT||3000),BASE=(process.env.BASE_DOMAIN||'facelesstech.eu.org').toLowerCase();
const reserved=new Set((process.env.RESERVED_LABELS||'www,mail,ftp,admin,api,ns1,ns2,root').split(',').map(x=>x.trim().toLowerCase()));
app.disable('x-powered-by');app.set('trust proxy',1);app.use(helmet({contentSecurityPolicy:false}));app.use(express.json({limit:'20kb'}));app.use(express.urlencoded({extended:false}));
app.use(session({secret:process.env.SESSION_SECRET||require('crypto').randomBytes(48).toString('hex'),resave:false,saveUninitialized:false,cookie:{httpOnly:true,sameSite:'lax',secure:process.env.NODE_ENV==='production',maxAge:604800000}}));
app.use(express.static(path.join(__dirname,'../public')));
const authLimit=rateLimit({windowMs:900000,limit:10,standardHeaders:'draft-7',legacyHeaders:false}),requestLimit=rateLimit({windowMs:3600000,limit:5,standardHeaders:'draft-7',legacyHeaders:false});
const auth=(q,s,n)=>q.session.user?n():s.status(401).json({error:'Please log in first.'});
const admin=(q,s,n)=>q.session.user?.role==='admin'?n():s.status(403).json({error:'Administrator access required.'});
let adminSetupToken=null;
const emailOK=v=>typeof v==='string'&&v.length<255&&/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v);
const hostOK=v=>typeof v==='string'&&v.length<=253&&/^(?=.{1,253}$)(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/.test(v);
app.get('/api/config',(q,s)=>s.json({baseDomain:BASE}));
app.get('/health',(q,s)=>s.json({ok:true}));
app.get('/api/me',(q,s)=>s.json({user:q.session.user||null}));
app.post('/api/register',authLimit,async(q,s)=>{try{const e=String(q.body.email||'').trim().toLowerCase(),p=String(q.body.password||'');if(!emailOK(e)||p.length<12||p.length>200)return s.status(400).json({error:'Use a valid email and a password of at least 12 characters.'});const h=await bcrypt.hash(p,12),r=await pool.query("INSERT INTO users(email,password_hash) VALUES($1,$2) RETURNING id,email,role",[e,h]);q.session.regenerate(err=>{if(err)return s.status(500).json({error:'Session error'});q.session.user=r.rows[0];s.json({user:q.session.user});});}catch(e){s.status(e.code==='23505'?409:500).json({error:e.code==='23505'?'Email already registered.':'Registration failed.'});}});
app.post('/api/login',authLimit,async(q,s)=>{try{const e=String(q.body.email||'').trim().toLowerCase(),r=await pool.query('SELECT id,email,password_hash,role FROM users WHERE email=$1',[e]),u=r.rows[0];if(!u||!await bcrypt.compare(String(q.body.password||''),u.password_hash))return s.status(401).json({error:'Incorrect email or password.'});q.session.regenerate(err=>{if(err)return s.status(500).json({error:'Session error'});q.session.user={id:u.id,email:u.email,role:u.role};s.json({user:q.session.user});});}catch(e){s.status(500).json({error:'Login failed.'});}});
app.post('/api/logout',auth,(q,s)=>q.session.destroy(()=>s.json({ok:true})));
app.post('/api/setup-admin',auth,async(q,s)=>{if(!adminSetupToken||String(q.body.token||'')!==adminSetupToken)return s.status(403).json({error:'Invalid or expired setup token.'});const r=await pool.query("UPDATE users SET role='admin' WHERE id=$1 AND NOT EXISTS (SELECT 1 FROM users WHERE role='admin') RETURNING id,email,role",[q.session.user.id]);if(!r.rowCount)return s.status(409).json({error:'An administrator already exists.'});adminSetupToken=null;q.session.user=r.rows[0];s.json({user:q.session.user});});
async function activateDomainRequest(item){
  const record=await dns.createCname(item.label+'.'+BASE,item.target);
  await pool.query("UPDATE domain_requests SET status='active',cloudflare_record_id=$1,admin_note=NULL,updated_at=NOW() WHERE id=$2",[record,item.id]);
  return record;
}
app.post('/api/requests',auth,requestLimit,async(q,s)=>{let item;try{
  const label=String(q.body.label||'').trim().toLowerCase(),target=String(q.body.target||'').trim().toLowerCase().replace(/\.$/,'');
  if(!/^[a-z0-9](?:[a-z0-9-]{0,28}[a-z0-9])?$/.test(label)||label.length<2)return s.status(400).json({error:'Label must be 2–30 characters, letters, numbers or internal hyphens.'});
  if(reserved.has(label))return s.status(400).json({error:'That label is reserved.'});
  if(!hostOK(target))return s.status(400).json({error:'Enter a destination hostname, e.g. app.onrender.com.'});
  const existing=await pool.query('SELECT id,status FROM domain_requests WHERE label=$1',[label]);
  if(existing.rowCount)return s.status(409).json({error:'This subdomain has already been requested or is unavailable. Choose a different label.',existingStatus:existing.rows[0].status});
  const r=await pool.query("INSERT INTO domain_requests(user_id,label,target) VALUES($1,$2,$3) RETURNING id,label,target,status,created_at",[q.session.user.id,label,target]);
  item=r.rows[0];
  try{
    await activateDomainRequest(item);
    return s.status(201).json({request:{...item,status:'active'},fqdn:label+'.'+BASE,status:'active',message:'DNS record created successfully.'});
  }catch(dnsError){
    console.error('Automatic DNS activation failed:',dnsError);
    await pool.query("UPDATE domain_requests SET status='dns_error',admin_note=$1,updated_at=NOW() WHERE id=$2",[String(dnsError.message||'DNS activation failed').slice(0,400),item.id]);
    return s.status(502).json({error:'Request saved, but real DNS activation failed: '+dnsError.message,fqdn:label+'.'+BASE,status:'dns_error'});
  }
}catch(e){
  const duplicate=e.code==='23505'||String(e.code||'').includes('SQLITE_CONSTRAINT_UNIQUE')||/UNIQUE constraint failed/i.test(String(e.message||''));
  console.error('Domain request submission failed:',e);
  return s.status(duplicate?409:500).json({error:duplicate?'This subdomain has already been requested or is unavailable. Choose a different label.':'Could not submit request. Please try again later.'});
}});
app.get('/api/requests',auth,async(q,s)=>{const isAdmin=q.session.user.role==='admin',r=isAdmin?await pool.query('SELECT d.*,u.email FROM domain_requests d JOIN users u ON u.id=d.user_id ORDER BY d.created_at DESC'):await pool.query('SELECT id,label,target,status,admin_note,created_at,updated_at FROM domain_requests WHERE user_id=$1 ORDER BY created_at DESC',[q.session.user.id]);s.json({requests:r.rows.map(x=>({...x,fqdn:x.label+'.'+BASE}))});});
app.post('/api/admin/requests/:id/approve',admin,async(q,s)=>{const id=Number(q.params.id),r=await pool.query("SELECT * FROM domain_requests WHERE id=$1 AND status='pending'",[id]),item=r.rows[0];if(!item)return s.status(404).json({error:'Pending request not found.'});try{const record=await dns.createCname(item.label+'.'+BASE,item.target);await pool.query("UPDATE domain_requests SET status='active',cloudflare_record_id=$1,updated_at=NOW() WHERE id=$2 AND status='pending'",[record,id]);s.json({ok:true,fqdn:item.label+'.'+BASE});}catch(e){await pool.query("UPDATE domain_requests SET status='dns_error',admin_note=$1,updated_at=NOW() WHERE id=$2",[e.message.slice(0,400),id]);s.status(502).json({error:'DNS creation failed: '+e.message});}});
app.post('/api/admin/requests/:id/reject',admin,async(q,s)=>{const r=await pool.query("UPDATE domain_requests SET status='rejected',admin_note=$1,updated_at=NOW() WHERE id=$2 AND status='pending' RETURNING id",[String(q.body.note||'').slice(0,400),Number(q.params.id)]);r.rowCount?s.json({ok:true}):s.status(404).json({error:'Pending request not found.'});});
app.post('/api/admin/requests/:id/revoke',admin,async(q,s)=>{const r=await pool.query("SELECT * FROM domain_requests WHERE id=$1 AND status='active'",[Number(q.params.id)]),item=r.rows[0];if(!item)return s.status(404).json({error:'Active domain not found.'});try{await dns.deleteRecord(item.cloudflare_record_id);await pool.query("UPDATE domain_requests SET status='revoked',updated_at=NOW() WHERE id=$1",[item.id]);s.json({ok:true});}catch(e){s.status(502).json({error:e.message});}});
app.get('/api/admin/dns-check',admin,async(q,s)=>{try{const z=await dns.check();s.json({ok:true,zone:z.name});}catch(e){s.status(502).json({error:e.message});}});
async function main(){await initDb();const pending=await pool.query("SELECT * FROM domain_requests WHERE status='pending'");for(const item of pending.rows){try{await activateDomainRequest(item);console.log('Automatically activated '+item.label+'.'+BASE);}catch(e){await pool.query("UPDATE domain_requests SET status='dns_error',admin_note=$1,updated_at=NOW() WHERE id=$2",[String(e.message||'DNS activation failed').slice(0,400),item.id]);console.error('Could not activate '+item.label+'.'+BASE+':',e.message);}}const admins=await pool.query("SELECT COUNT(*) AS count FROM users WHERE role='admin'");if(Number(admins.rows[0].count)===0){adminSetupToken=require('crypto').randomBytes(32).toString('hex');console.log('ONE-TIME ADMIN SETUP TOKEN: '+adminSetupToken);}app.listen(PORT,'0.0.0.0',()=>console.log('Faceless Tech server listening on 0.0.0.0:'+PORT));}
main().catch(e=>{console.error(e);process.exit(1)});
