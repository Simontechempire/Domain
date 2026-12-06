const {Pool}=require('pg');
const pool=new Pool({connectionString:process.env.DATABASE_URL,ssl:process.env.DATABASE_SSL==='true'?{rejectUnauthorized:false}:undefined});
async function initDb(){
 await pool.query(`
 CREATE TABLE IF NOT EXISTS users(id BIGSERIAL PRIMARY KEY,email TEXT UNIQUE NOT NULL,password_hash TEXT NOT NULL,role TEXT NOT NULL DEFAULT 'user' CHECK(role IN ('user','admin')),created_at TIMESTAMPTZ DEFAULT NOW());
 CREATE TABLE IF NOT EXISTS domain_requests(id BIGSERIAL PRIMARY KEY,user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,label TEXT NOT NULL,target TEXT NOT NULL,status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','active','rejected','revoked','dns_error')),cloudflare_record_id TEXT,admin_note TEXT,created_at TIMESTAMPTZ DEFAULT NOW(),updated_at TIMESTAMPTZ DEFAULT NOW(),UNIQUE(label));
 CREATE INDEX IF NOT EXISTS requests_user_idx ON domain_requests(user_id);
 `);
 const email=(process.env.ADMIN_EMAIL||'').trim().toLowerCase(),pass=process.env.ADMIN_PASSWORD||'';
 if(email&&pass){const bcrypt=require('bcryptjs'),hash=await bcrypt.hash(pass,12);await pool.query("INSERT INTO users(email,password_hash,role) VALUES($1,$2,'admin') ON CONFLICT(email) DO UPDATE SET role='admin'",[email,hash]);}
}
module.exports={pool,initDb};
