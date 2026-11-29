import {test} from "node:test";
import assert from "node:assert/strict";
import {alignDaily,parseRequest,validatePrices,validateWeights,portfolioMetrics,returnMetrics,evaluation,methodOf} from "../lib/optimization-data.ts";
const a=[100,101,99,102,103,101,104,105,103,106,108,107];
const b=[50,51,49.5,52,51.5,50,53,54,52.5,55,56,55.5];
const dates=Array.from({length:12},(_,i)=>"2025-01-"+String(i+1).padStart(2,"0"));
const rows=(p,d=dates)=>p.map((close,i)=>({timestamp:d[i],close}));
const close=(a,b)=>assert.ok(Math.abs(a-b)<1e-10, a+" != "+b);

test("aligns on common dates rather than tail length, excludes open current day",()=>{
 const result=alignDaily({A:rows(a),B:rows(b,dates.map((_,i)=>"2025-01-"+String(i+2).padStart(2,"0")))},["A","B"],"2025-01-12");
 assert.equal(result.dates.length,10);
 assert.equal(result.dates[0],"2025-01-02");
 assert.equal(result.dates.at(-1),"2025-01-11");
 assert.equal(result.prices.A[0],101);
 assert.equal(result.prices.B[0],50);
});
test("refuses gaps, missing assets, duplicate timestamps and bad values",()=>{
 const gap=rows(a).filter(r=>r.timestamp!=="2025-01-06");
 assert.throws(()=>alignDaily({A:gap,B:rows(b)},["A","B"]),/consecutive/);
 assert.throws(()=>alignDaily({A:rows(a)},["A","B"]),/Missing/);
 assert.throws(()=>alignDaily({A:[...rows(a),rows(a)[0]],B:rows(b)},["A","B"]),/duplicate/);
 for(const v of [0,-1,Infinity,NaN,"100"])assert.throws(()=>validatePrices({A:[v,...a.slice(1)],B:b}));
 assert.throws(()=>validatePrices({A:a,B:b.slice(1)}),/same aligned length/);
 assert.throws(()=>validatePrices({A:a,B:Array(12).fill(100)}),/degenerate/);
});
test("validates date axis and labels legacy alignment honestly",()=>{
 const input=parseRequest({prices:{A:a,B:b},dates});
 assert.equal(evaluation(input.dates,input.prices).alignment,"verified_common_utc_day_axis");
 assert.equal(evaluation(null,input.prices).alignment,"caller_asserted_daily_alignment");
 assert.throws(()=>parseRequest({prices:{A:a,B:b},dates:[...dates.slice(0,-1),"2025-01-14"]}));
 assert.throws(()=>parseRequest({prices:{A:a,B:b},dates:[...dates.slice(0,-1),"2025-02-30"]}));
});
test("rejects missing, extra, negative and nonunit weight sets",()=>{
 const p={A:a,B:b};
 for(const w of [{A:1},{A:.5,C:.5},{A:-.1,B:1.1},{A:.3,B:.3},{A:.5,B:NaN}])assert.throws(()=>validateWeights(w,p));
 assert.deepEqual(validateWeights({B:.6,A:.4},p),{A:.4,B:.6});
 assert.throws(()=>methodOf("unrecognized"));
 assert.equal(methodOf("bl"),"black_litterman");
});
test("365-day arithmetic simple returns, portfolio rebalanced every period",()=>{
 const p={A:[100,200,100],B:[100,100,200]};
 const m=portfolioMetrics(p,{A:.5,B:.5});
 // +50%, +25% on a daily-rebalanced portfolio, not weighted log returns.
 close(m.ret,.375*365);
 close(m.vol,Math.sqrt((.125**2+.125**2)*365));
 close(m.maxDD,0);
 assert.equal(m.sortino,null);
});
test("drawdown compounds simple returns; undefined ratios are null",()=>{
 close(returnMetrics([.1,-.2,.1]).maxDD,.2);
 assert.equal(returnMetrics([0,0,0]).sharpe,null);
 assert.equal(returnMetrics([.01,.01,.01]).sortino,null);
 const m=returnMetrics([.01,-.01,0]);
 close(m.vol,Math.sqrt(.0001*365));
 assert.ok(m.sortino<0);
});
