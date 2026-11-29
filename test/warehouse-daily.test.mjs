import {test} from "node:test";
import assert from "node:assert/strict";
import {parseQuery,monthRanges,minuteCloses,remoteDaily,readBasket,MAX_CHUNK_BYTES} from "../lib/warehouse-daily.ts";
import {createHash} from "node:crypto";
const range={start:"2025-01-01",end:"2025-01-02"};
const t=Date.parse(range.start+"T00:00:00Z")/1000;
const row=(i)=>({timestamp:t+i*60,open:100,high:200,low:90,close:100+i%100,volume:0});
const rows=(n=2880)=>Array.from({length:n},(_,i)=>row(i));
const query=(overrides={})=>new URLSearchParams({symbols:"BTCUSDT,ETHUSDT",start:range.start,end:range.end,...overrides});

test("strict query and month boundaries",()=>{
 const q=parseQuery(query(),"2025-01-03","binance");
 assert.deepEqual(q,{symbols:["BTCUSDT","ETHUSDT"],exchange:"binance",...range});
 for(const bad of [{symbols:"BTCUSDT,../secret"},{symbols:"BTCUSDT,BTCUSDT"},{symbols:"BTCUSDT,ETHUSDT/../../secret"},{symbols:"BTCUSDT"},{end:"2025-01-03"},{start:"2025-02-30"},{start:"2023-01-01"},{tf:"1h"},{exchange:"agg"},{exchange:"bybit"}]){
   assert.throws(()=>parseQuery(query(bad),"2025-01-03","binance"));
 }
 const repeated=query();repeated.append("start",range.start);
 assert.throws(()=>parseQuery(repeated,"2025-01-03","binance"),/Duplicate/);
 assert.deepEqual(monthRanges({start:"2024-02-28",end:"2024-03-02"}),[
  {start:"2024-02-28",end:"2024-02-29"},{start:"2024-03-01",end:"2024-03-02"}]);
});
test("unordered candles select the actual 23:59 minute",()=>{
 const result=minuteCloses(rows().reverse(),range);
 assert.deepEqual(result,[{timestamp:range.start,close:row(1439).close},{timestamp:range.end,close:row(2879).close}]);
});
test("reject gaps, duplicates, invalid units, incomplete last close and OHLCV",()=>{
 for(const mutate of [a=>a.splice(32,1),a=>a.pop(),a=>a.push({...a[0]}),a=>a[1].timestamp=a[0].timestamp,
  a=>a[0].timestamp*=1000,a=>a[0].timestamp+=1,a=>a[0].close=NaN,a=>a[0].close=201,
  a=>a[0].volume=-1,a=>a[0].timestamp=t-60,a=>a[0].close="101"]){
   const a=rows();mutate(a);assert.throws(()=>minuteCloses(a,range));
 }
});
test("remote uses explicit venue and exact inclusive instants, hashes raw bytes",async()=>{
 const raw=JSON.stringify(rows().reverse());
 const out=await remoteDaily("http://fixture/api/v1","BTCUSDT","binance",range,new AbortController().signal,async(url,opts)=>{
  assert.equal(url.pathname,"/api/v1/data/BTCUSDT/klines");
  assert.deepEqual(Object.fromEntries(url.searchParams),{tf:"1m",exchange:"binance",start:"2025-01-01T00:00:00Z",end:"2025-01-02T23:59:00Z",format:"json"});
  assert.equal(opts.redirect,"error");assert.equal(opts.cache,"no-store");
  return new Response(raw);
 });
 assert.equal(out.chunks[0].sha256,createHash("sha256").update(raw).digest("hex"));
 assert.equal(out.chunks[0].minute_rows,2880);
 assert.equal(out.closes[1].close,row(2879).close);
});
test("remote refuses non-200, oversized stream, and partial source",async()=>{
 const run=(response)=>remoteDaily("http://fixture/api/v1","BTCUSDT","binance",range,new AbortController().signal,async()=>response);
 await assert.rejects(run(new Response("{}",{status:404})),/failed/);
 await assert.rejects(run(new Response(new Uint8Array(MAX_CHUNK_BYTES+1))),/too large/);
 await assert.rejects(run(new Response(JSON.stringify(rows(2879)))),/Incomplete/);
});
test("all-or-nothing basket and provenance",async()=>{
 const q=parseQuery(query(),"2025-01-03","binance");
 const load=async(symbol)=>{if(symbol==="ETHUSDT")throw Error("private path");return {closes:minuteCloses(rows(),range),chunks:[]};};
 await assert.rejects(readBasket(q,"warehouse_http",load),/history for ETHUSDT/);
 const out=await readBasket(q,"warehouse_http",async()=>({closes:minuteCloses(rows(),range),chunks:[]}));
 assert.deepEqual(Object.keys(out.series),q.symbols);
 assert.equal(out.provenance.market_type,"unverified");
 assert.equal(out.provenance.point_in_time_verified,false);
});
