import pg from 'pg';
let pool;
export function getPool(){
 if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL is not set');
 if (!pool) pool=new pg.Pool({connectionString:process.env.DATABASE_URL});
 return pool;
}
export async function closePool(){if(pool){const current=pool;pool=undefined;await current.end();}}
/** TV2: common transaction boundary; callback receives pg PoolClient. No nested transactions. */
export async function withTransaction(work){
 const tx=await getPool().connect();
 try{await tx.query('BEGIN');const value=await work(tx);await tx.query('COMMIT');return value;}
 catch(error){await tx.query('ROLLBACK').catch(()=>{});throw error;}
 finally{tx.release();}
}
