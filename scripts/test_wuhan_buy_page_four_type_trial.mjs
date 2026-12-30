import assert from 'node:assert/strict'
import fs from 'node:fs'
const page=fs.readFileSync('src/app/assessments/english-speaking/wuhan-buyout/page.tsx','utf8')
assert(page.includes('/english/pronunciation/app/exam-trial-wuhan'))
assert(page.includes('WUHAN_FREE_FULL_SIMULATOR'))
assert(page.includes('wuhanFullTrialEnabled()&&'), 'full trial must use explicit rollout flag')
assert(page.includes('免费体验四种题型')||page.includes('四题型快速体验'))
assert(page.includes('完整模拟考试'))
assert(page.includes('18项完整试题'))
assert(page.includes('data-testid="wuhan-full-free-exam"'))
assert(page.includes('data-testid="wuhan-four-type-trial"'))
assert.equal((page.match(/exam-trial-wuhan/g)||[]).length,1)
console.log('WUHAN_BUYOUT_DUAL_FREE_ENTRY=PASS full_18_item_and_four_type_separate=true')
