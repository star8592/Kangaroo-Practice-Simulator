import type {PoolClient} from 'pg';
import {ClassroomFailure} from './classroom-web-core';

// Verify the columns with the ordinary application connection. LIMIT 0 reads
// no classroom data, and the health check never performs schema changes.
export async function assertAssignmentSchema(db:PoolClient):Promise<void>{
 try{
  await db.query('SELECT starts_at,due_at FROM accent.class_assignments LIMIT 0');
  await db.query('SELECT starts_at,expires_at FROM accent.word_assignments LIMIT 0');
  await db.query('SELECT is_group_share,expires_at FROM accent.assignment_invitation_links LIMIT 0');
 }catch(error){
  if(['42703','42P01','42501'].includes(String((error as {code?:string})?.code)))
   throw new ClassroomFailure(503,'课堂作业数据库结构尚未就绪');
  throw error;
 }
}
