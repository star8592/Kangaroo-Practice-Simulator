import crypto from 'node:crypto';
import type {PoolClient} from 'pg';
// Namespaced deterministic IDs are NOT credentials. All access still requires
// the current authenticated class ACL. No token, plaintext link or secret is
// persisted in this helper. Exact content/order and explicit date are part of
// the identity, so intentional new content or deadlines remain distinct.
export function publicationId(namespace:string,scope:readonly unknown[]){
 const b=crypto.createHash('sha256').update('accent/classroom/publication/v1\0').update(namespace).update('\0').update(JSON.stringify(scope)).digest().subarray(0,16);
 b[6]=(b[6]&15)|128;b[8]=(b[8]&63)|128;
 const h=b.toString('hex');
 return h.slice(0,8)+'-'+h.slice(8,12)+'-'+h.slice(12,16)+'-'+h.slice(16,20)+'-'+h.slice(20);
}
export async function lockPublication(db:PoolClient,tenant:string,resource:string){
 await db.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))',['publish:'+tenant+':'+resource]);
}
