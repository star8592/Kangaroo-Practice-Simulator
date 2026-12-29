'use strict'
import assert from 'node:assert/strict'
import fs from 'node:fs'
const page = fs.readFileSync('src/app/assessments/english-speaking/wuhan-buyout/page.tsx', 'utf8')
const css = fs.readFileSync('src/app/assessments/english-speaking/english-speaking.module.css', 'utf8')
const cta = page.indexOf('href="/english/pronunciation/app/exam-trial"')
const checkout = page.indexOf('<NativeCheckoutPanel')
assert(cta >= 0, 'public free trial link missing from Wuhan buyout page')
assert(checkout > cta, 'free trial CTA must appear before the WeChat QR checkout')
assert(page.includes('无需登录、扫码或付款'), 'free trial must explicitly be no-login/no-payment')
assert(page.includes('先免费体验，再决定是否购买'), 'free trial value proposition missing')
assert(css.includes('.freeTrial a') && css.includes('@media(max-width:600px){.freeTrial'), 'free trial CTA must be mobile responsive')
console.log('WUHAN_BUYOUT_FREE_TRIAL_CTA_PASS')
