// Opt-in test-only reader transport; no listener, synthetic rows or explicit captured snapshot.
import assert from "node:assert/strict";
import {createInterface} from "node:readline";
import {readFileSync} from "node:fs";
import {createHash} from "node:crypto";
import {join} from "node:path";
import {loadDailyCloses} from "../lib/local-data.ts";
import {internalWarehouse} from "../lib/warehouse-internal.ts";
import {readBasket,remoteDaily} from "../lib/warehouse-daily.ts";
const secret=process.env.AGENT_TEST_WAREHOUSE_SECRET;
assert(secret&&/^[A-Za-z0-9_-]{43}$/.test(secret));
let reads=0;
const start=Date.parse("2025-01-01T00:00:00Z")/1000;
const syntheticFetch=async(url,opts)=>{
  assert.equal(url.origin,"http://127.0.0.1:48003");
  assert.equal(url.searchParams.get("exchange"),"binance");
  assert.equal(url.searchParams.get("tf"),"1m");
  assert.equal(opts.redirect,"error");
  const a=Date.parse(url.searchParams.get("start"))/1000,b=Date.parse(url.searchParams.get("end"))/1000;
  const n=(b-a)/60+1;
  assert(n<=44640&&n>0);
  const j=url.pathname.includes("BTCUSDT")?0:1;
  const rows=Array.from({length:n},(_,i)=>{
    const t=a+i*60,d=(t-start)/86400|0;
    const p=100+j*20+d*.1+Math.sin(d*(j+1)/3)*4;
    return {timestamp:t,open:p,high:p+1,low:p-1,close:p,volume:10};
  });
  reads++;
  return new Response(JSON.stringify(rows));
};
const snapshot=process.env.AGENT_TEST_WAREHOUSE_SNAPSHOT;
if(snapshot){
  // Exact bounded public market snapshot from the read-only capture, not a
  // caller-supplied destination in the production tool.
  const manifest=JSON.parse(readFileSync(join(snapshot,"manifest.json"),"utf8"));
  assert.equal(manifest.schema,"agent.warehouse_readonly_snapshot.v1");
  const expected=["BTCUSDT","ETHUSDT"].flatMap(s=>["2025-01","2025-02","2025-03","2025-04"].map(m=>s+"/klines_1m/"+m+".parquet")).sort();
  assert.deepEqual(manifest.files.map(f=>f.path).sort(),expected);
  for(const f of manifest.files){
    const bytes=readFileSync(join(snapshot,f.path));
    assert(bytes.length===f.bytes&&bytes.length<=16*1024*1024);
    assert.equal(createHash("sha256").update(bytes).digest("hex"),f.sha256);
  }
}
const handle=internalWarehouse({secret,exchange:"binance",load:(q,signal)=>readBasket(q,snapshot?"warehouse_parquet":"warehouse_http",async sym=>{
  if(snapshot){const result=await loadDailyCloses(snapshot,sym,q.exchange,q,signal);reads+=result.chunks.length;return result;}
  return remoteDaily("http://127.0.0.1:48003/api/v1",sym,q.exchange,q,signal,syntheticFetch);
})});
for await(const line of createInterface({input:process.stdin})){
  const f=JSON.parse(line);assert(f.method==="GET"&&f.path.startsWith("/api/internal/warehouse-daily?"));
  const response=await handle(new Request("http://127.0.0.1:48004"+f.path,{headers:f.headers}));
  const body=await response.text();
  assert(!body.includes(secret));
  console.log("AGENT_PIPE_RESPONSE "+JSON.stringify({status:response.status,headers:Object.fromEntries(response.headers),body,hits:reads}));
}
