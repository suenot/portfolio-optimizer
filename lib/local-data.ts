/** Strict local warehouse reader. Only one declared venue; flat legacy = binance. */
import fs from "node:fs";
import path from "node:path";
import { parquetReadObjects, parquetMetadataAsync } from "hyparquet";
import { compressors } from "hyparquet-compressors";
import { digest, minuteCloses, monthRanges, validSymbol, validVenue, MAX_CHUNK_BYTES, type Range, type SourceResult } from "./warehouse-daily.ts";

export function getDataDir():string|null{return process.env.WAREHOUSE_DATA_DIR||null;}
export function listSymbols(dataDir:string):string[]{
  if(!fs.existsSync(dataDir))return [];
  return fs.readdirSync(dataDir,{withFileTypes:true}).filter(e=>e.isDirectory()&&validSymbol(e.name)).map(e=>e.name).sort();
}
function fileWithin(root:string,file:string):string{
  const real=fs.realpathSync(file);
  if(real!==file||!real.startsWith(root+path.sep)||!fs.statSync(real).isFile())throw Error("Invalid local warehouse path");
  return real;
}
export async function loadDailyCloses(dataDir:string,symbol:string,exchange:string,range:Range,signal:AbortSignal):Promise<SourceResult>{
  if(!validSymbol(symbol)||!validVenue(exchange))throw Error("Invalid source selection");
  const root=fs.realpathSync(dataDir),dir=path.join(root,symbol,"klines_1m");
  const closes:SourceResult["closes"]=[],chunks:SourceResult["chunks"]=[];
  for(const r of monthRanges(range)){
    signal.throwIfAborted();
    const name=r.start.slice(0,7)+".parquet";
    const candidates=[path.join(dir,exchange,name)];
    if(exchange==="binance")candidates.push(path.join(dir,name));
    const files=candidates.filter(f=>fs.existsSync(f));
    // Refuse ambiguous overlap rather than merging legacy and venue files.
    if(files.length!==1)throw Error("Missing or ambiguous monthly source");
    const file=fileWithin(root,files[0]);
    if(fs.statSync(file).size>MAX_CHUNK_BYTES)throw Error("Parquet chunk too large");
    const raw=fs.readFileSync(file);
    if(raw.byteLength>MAX_CHUNK_BYTES)throw Error("Parquet chunk too large");
    const buffer=raw.buffer.slice(raw.byteOffset,raw.byteOffset+raw.byteLength) as ArrayBuffer;
    const metadata=await parquetMetadataAsync(buffer);
    if(metadata.num_rows>BigInt(31*1440))throw Error("Too many parquet rows");
    const rows=await parquetReadObjects({file:buffer,metadata,columns:["timestamp","open","high","low","close","volume"],compressors});
    const days=minuteCloses(rows,r,true);
    closes.push(...days);chunks.push(digest(raw,r,days));
  }
  return {closes,chunks};
}
