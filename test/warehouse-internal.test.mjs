import {test} from "node:test";
import assert from "node:assert/strict";
import {createHmac} from "node:crypto";
import {internalWarehouse} from "../lib/warehouse-internal.ts";
const secret="s".repeat(43),nonce="n".repeat(43),url="http://127.0.0.1:1234/api/internal/warehouse-daily?symbols=BTCUSDT,ETHUSDT&exchange=binance&start=2025-01-01&end=2025-04-11";
const req=(u=url,h={authorization:"Bearer "+secret,"x-warehouse-nonce":nonce})=>new Request(u,{headers:h});
const fixture=(opts={})=>{
 let count=0;
 const handle=internalWarehouse({secret,exchange:"binance",now:()=>new Date("2025-05-01T00:00:00Z"),load:async(q)=>{count++;return {q};},...opts});
 return {handle,count:()=>count};
};
test("disabled and invalid auth/nonce/Origin never read",async()=>{
 for(const f of [fixture({secret:undefined}),fixture({exchange:undefined})]){assert.equal((await f.handle(req())).status,503);assert.equal(f.count(),0);}
 const f=fixture();
 for(const h of [{},{authorization:"Bearer "+"x".repeat(43),"x-warehouse-nonce":nonce},{authorization:"Bearer "+secret,"x-warehouse-nonce":"short"},{authorization:"Bearer "+secret,"x-warehouse-nonce":nonce,origin:"https://evil.test"},{authorization:"Bearer "+"é".repeat(43),"x-warehouse-nonce":nonce}]){
  assert.equal((await f.handle(req(url,h))).status,401);
 }
 assert.equal(f.count(),0);
});
test("explicit venue, exact range, symbols and query allowlist",async()=>{
 const f=fixture();
 for(const bad of [url.replace("binance","agg"),url.replace("binance","bybit"),url+"&exchange=binance",url+"&url=http://evil.test",url.replace("2025-04-11","2025-04-10"),url.replace("2025-04-11","2025-05-01"),url.replace("ETHUSDT","BTCUSDT")])assert.equal((await f.handle(req(bad))).status,400);
 assert.equal(f.count(),0);
});
test("exact UTF-8 body MAC is nonce-bound and no-store",async()=>{
 const f=fixture(),res=await f.handle(req()),body=await res.text();
 assert.equal(res.status,200);assert.equal(res.headers.get("cache-control"),"private, no-store");
 const mac=(n,b)=>createHmac("sha256",secret).update("portfolio.warehouse_daily.v1\n"+n+"\n"+b).digest("hex");
 assert.equal(res.headers.get("x-warehouse-mac"),mac(nonce,body));
 assert.notEqual(res.headers.get("x-warehouse-mac"),mac("m".repeat(43),body));assert.notEqual(res.headers.get("x-warehouse-mac"),mac(nonce,body+" "));
 assert(!body.includes(secret));assert.equal(f.count(),1);
});
test("busy, invalid load and oversize refuse without signed output",async()=>{
 let release;const hold=new Promise(r=>release=r);
 const f=fixture({load:async()=>{await hold;return {ok:true};}});
 const pending=f.handle(req());assert.equal((await f.handle(req())).status,503);release();assert.equal((await pending).status,200);
 for(const load of [async()=>{throw Error("private path");},async()=>({text:"x".repeat(512*1024)})]){
  const r=await fixture({load}).handle(req());assert.equal(r.status,502);assert.equal(r.headers.get("x-warehouse-mac"),null);assert(!(await r.text()).includes("private path"));
 }
});
