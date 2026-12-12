import assert from "node:assert/strict";
import {wuhanScoringEnabled} from "../src/lib/wuhan-scoring-db";
const prod:NodeJS.ProcessEnv={
 NODE_ENV:"production",SOCTHINK_WUHAN_ASYNC_SCORING:"1",SOCTHINK_WUHAN_STAGE_KEY_FILE:"/etc/socthink/wuhan-scoring/stage.key",
 SOCTHINK_WUHAN_SCORING_DATABASE_URL:"postgres://wuhan_scoring_ingress_runtime:secret@127.0.0.1/socthink_wuhan_scoring_prod",
 SOCTHINK_WUHAN_SCORING_READER_DATABASE_URL:"postgres://wuhan_scoring_reader_runtime:secret@127.0.0.1/socthink_wuhan_scoring_prod",
 SOCTHINK_BILLING_DATABASE_URL:"postgres://billing:secret@127.0.0.1/socthink_billing_prod"
};
assert.equal(wuhanScoringEnabled(prod),true);
assert.equal(wuhanScoringEnabled({...prod,SOCTHINK_WUHAN_ASYNC_SCORING:"0"}),false);
assert.equal(wuhanScoringEnabled({...prod,SOCTHINK_WUHAN_SCORING_DATABASE_URL:undefined}),false);
assert.equal(wuhanScoringEnabled({...prod,SOCTHINK_WUHAN_SCORING_DATABASE_URL:"postgres://billing:secret@127.0.0.1/socthink_billing_prod"}),false);
assert.equal(wuhanScoringEnabled({...prod,SOCTHINK_WUHAN_SCORING_DATABASE_URL:"postgres://wuhan_scoring_ingress_runtime:secret@remote.invalid/socthink_wuhan_scoring_prod"}),false);
assert.equal(wuhanScoringEnabled({...prod,SOCTHINK_WUHAN_SCORING_READER_DATABASE_URL:"postgres://wuhan_scoring_reader_runtime:secret@127.0.0.1/socthink_billing_prod"}),false);
assert.equal(wuhanScoringEnabled({...prod,SOCTHINK_WUHAN_SCORING_DATABASE_URL:"postgres://wuhan_scoring_ingress_runtime:secret@127.0.0.1/socthink_wuhan_scoring_prod?sslmode=disable"}),false);
const dev:NodeJS.ProcessEnv={
 NODE_ENV:"development",USER:"master",SOCTHINK_WUHAN_ASYNC_PREVIEW:"1",SOCTHINK_WUHAN_STAGE_KEY_FILE:"/tmp/test-stage.key",
 SOCTHINK_VOUCHER_PREVIEW:"1",SOCTHINK_VOUCHER_PREVIEW_LOOKUP_KEY:"a".repeat(64),
 SOCTHINK_BILLING_DATABASE_URL:"postgres://master:secret@127.0.0.1/billing_ci",
 SOCTHINK_PUBLIC_ORIGIN:"http://localhost:3000",
 SOCTHINK_WUHAN_SCORING_DATABASE_URL:"postgres://master:secret@127.0.0.1/wuhan_stage_ci?options=-c%20role%3Dwuhan_scoring_ingress_runtime",
 SOCTHINK_WUHAN_SCORING_READER_DATABASE_URL:"postgres://master:secret@127.0.0.1/wuhan_stage_ci?options=-c%20role%3Dwuhan_scoring_reader_runtime"
};
assert.equal(wuhanScoringEnabled(dev),true);
assert.equal(wuhanScoringEnabled({...dev,SOCTHINK_WUHAN_ASYNC_PREVIEW:"0"}),false);
assert.equal(wuhanScoringEnabled({...dev,SOCTHINK_WUHAN_SCORING_DATABASE_URL:"postgres://master:secret@127.0.0.1/billing_ci?options=-c%20role%3Dwuhan_scoring_ingress_runtime"}),false);
assert.equal(wuhanScoringEnabled({...dev,SOCTHINK_WUHAN_SCORING_DATABASE_URL:"postgres://master:secret@127.0.0.1/wuhan_stage_ci"}),false);
console.log("WUHAN_SCORING_DATABASE_GATES_PASS production exact DB; isolated dev roles; no billing fallback");
