const fs=require('fs');
const path=require('path');
const {DatabaseSync}=require('node:sqlite');

const dataDir=fs.existsSync('/var/data')?'/var/data':path.join(__dirname,'..','data');
fs.mkdirSync(dataDir,{recursive:true});
const db=new DatabaseSync(path.join(dataDir,'faceless-tech.sqlite'));
db.function('NOW',()=>new Date().toISOString());

const pool={
  async query(sql,params=[]){
    const statement=db.prepare(sql.replace(/\$\d+/g,'?'));
    if(statement.columns().length){
      const rows=statement.all(...params);
      return {rows:rows.map(r=>({...r})),rowCount:rows.length};
    }
    const info=statement.run(...params);
    return {rows:[],rowCount:Number(info.changes||0)};
  }
};

async function initDb(){
  db.exec(`
    PRAGMA foreign_keys = ON;
    CREATE TABLE IF NOT EXISTS users(
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      email TEXT UNIQUE NOT NULL,
      password_hash TEXT NOT NULL,
      role TEXT NOT NULL DEFAULT 'user' CHECK(role IN ('user','admin')),
      created_at TEXT DEFAULT CURRENT_TIMESTAMP
    );
    CREATE TABLE IF NOT EXISTS domain_requests(
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      label TEXT NOT NULL,
      target TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','active','rejected','revoked','dns_error')),
      cloudflare_record_id TEXT,
      admin_note TEXT,
      created_at TEXT DEFAULT CURRENT_TIMESTAMP,
      updated_at TEXT DEFAULT CURRENT_TIMESTAMP,
      UNIQUE(label)
    );
    CREATE INDEX IF NOT EXISTS requests_user_idx ON domain_requests(user_id);
  `);
}
module.exports={pool,initDb};
