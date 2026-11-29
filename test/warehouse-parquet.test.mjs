import {test} from "node:test";
import assert from "node:assert/strict";
import {mkdtempSync,rmSync,copyFileSync,writeFileSync,symlinkSync,readFileSync} from "node:fs";
import {tmpdir} from "node:os";
import path from "node:path";
import {createHash} from "node:crypto";
import {execFileSync} from "node:child_process";
import {loadDailyCloses} from "../lib/local-data.ts";
const range={start:"2025-01-01",end:"2025-01-02"};
test("real zstd parquet, legacy fallback, conflict, corrupt and escaping source",()=>{
 const dir=mkdtempSync(path.join(tmpdir(),"optimizer-parquet-"));
 return (async()=>{
  try{
   execFileSync(process.env.PARQUET_FIXTURE_PYTHON||"python3",["test/warehouse-parquet-fixture.py",dir]);
   const file=path.join(dir,"BTCUSDT/klines_1m/binance/2025-01.parquet"),flat=path.join(dir,"BTCUSDT/klines_1m/2025-01.parquet");
   const load=(r=range,s="BTCUSDT")=>loadDailyCloses(dir,s,"binance",r,new AbortController().signal);
   const data=await load();
   assert.deepEqual(data.closes,[{timestamp:range.start,close:139},{timestamp:range.end,close:179}]);
   assert.equal(data.chunks[0].sha256,createHash("sha256").update(readFileSync(file)).digest("hex"));
   const one=await load({start:range.end,end:range.end});assert.equal(one.closes[0].close,179);
   await assert.rejects(load({start:range.start,end:"2025-01-03"}),/Incomplete/);
   copyFileSync(file,flat);await assert.rejects(load(),/ambiguous/);
   rmSync(file);assert.deepEqual((await load()).closes,data.closes);
   rmSync(flat);symlinkSync(path.join(dir,"ETHUSDT/klines_1m/binance/2025-01.parquet"),flat);
   await assert.rejects(load(),/Invalid local warehouse path/);
   rmSync(flat);writeFileSync(flat,"not parquet");
   await assert.rejects(load());
   await assert.rejects(load(range,"../outside"),/Invalid source/);
  }finally{rmSync(dir,{recursive:true,force:true});}
 })();
});
