import assert from 'node:assert/strict';
import {assignmentWindow} from '../src/lib/classroom-assignment-window';
const now=Date.parse('2026-12-02T06:00:00Z');
assert.deepEqual(assignmentWindow({start_date:'2026-11-30',end_date:'2026-12-05'},now),{starts_at:'2026-11-29T16:00:00.000Z',due_at:'2026-12-05T16:00:00.000Z'});
assert.deepEqual(assignmentWindow({},now),{starts_at:'2026-12-01T16:00:00.000Z',due_at:'2026-12-08T16:00:00.000Z'});
assert.equal(assignmentWindow({end_date:'2026-12-31'},now,true).starts_at,null);
for(const body of [{end_date:'2026-02-30'},{end_date:'2026-12-01'},{start_date:'2026-12-06',end_date:'2026-12-05'},{end_date:'2029-01-01'}])assert.throws(()=>assignmentWindow(body,now));
console.log('ASSIGNMENT_WINDOW_DATE_BOUNDARY_PASS 7 assertions');
