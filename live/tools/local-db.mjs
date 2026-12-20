// Adapter for the same migration and SQL used by hosted D1.
import { DatabaseSync } from 'node:sqlite';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
export function openLocal(path=':memory:',dir='drizzle'){
 const db=new DatabaseSync(path);
 db.exec('CREATE TABLE IF NOT EXISTS migrations(name TEXT PRIMARY KEY)');
 for(const name of readdirSync(dir).filter(n=>n.endsWith('.sql')).sort()){
  if(db.prepare('SELECT name FROM migrations WHERE name=?').get(name))continue;
  db.exec('BEGIN');
  try{db.exec(readFileSync(join(dir,name),'utf8'));db.prepare('INSERT INTO migrations VALUES (?)').run(name);db.exec('COMMIT')}
  catch(e){db.exec('ROLLBACK');throw e}
 }
 return {prepare:sql=>({bind:(...args)=>({
  all:()=>({results:db.prepare(sql).all(...args)}),run:()=>db.prepare(sql).run(...args)
 })}),batch:statements=>{db.exec('BEGIN');try{const result=statements.map(s=>s.run());db.exec('COMMIT');return result}
 catch(e){db.exec('ROLLBACK');throw e}},close:()=>db.close()};
}
