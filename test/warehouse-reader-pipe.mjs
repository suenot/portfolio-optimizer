// Opt-in test-only reader transport; no listener, no actual Warehouse data.
import assert from "node:assert/strict";
import {createInterface} from "node:readline";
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
const handle=internalWarehouse({secret,exchange:"binance",load:(q,signal)=>readBasket(q,"warehouse_http",sym=>remoteDaily("http://127.0.0.1:48003/api/v1",sym,q.exchange,q,signal,syntheticFetch))});
for await(const line of createInterface({input:process.stdin})){
  const f=JSON.parse(line);assert(f.method==="GET"&&f.path.startsWith("/api/internal/warehouse-daily?"));
  const response=await handle(new Request("http://127.0.0.1:48004"+f.path,{headers:f.headers}));
  const body=await response.text();
  assert(!body.includes(secret));
  console.log("AGENT_PIPE_RESPONSE "+JSON.stringify({status:response.status,headers:Object.fromEntries(response.headers),body,hits:reads}));
}
