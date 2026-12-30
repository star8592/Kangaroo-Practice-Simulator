import assert from 'node:assert/strict'
import fs from 'node:fs'
const page=fs.readFileSync('src/app/assessments/english-speaking/wuhan-buyout/page.tsx','utf8')
assert(page.includes('/english/pronunciation/app/exam-trial-wuhan'))
assert(!page.includes('/english/pronunciation/app/exam-trial"'))
assert(page.includes('免费测试 · 四题型'))
assert(page.includes('先免费测试 · 四题型'))
assert.equal((page.match(/exam-trial-wuhan/g)||[]).length,4)
console.log('WUHAN_BUYOUT_FOUR_TYPE_TRIAL_LINK=PASS all_purchase_states=true')
