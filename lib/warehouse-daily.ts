// Strict consumer contract for warehouse minute-open timestamps (Unix seconds).
// No inference from order of rows, no partial dates or cross-venue merge.
import { createHash } from "node:crypto";
import { dayNumber } from "./optimization-data.ts";

const MINUTES=1440, DAY=86400;
export const MAX_DAYS=366;
export const MAX_SYMBOLS=12;
export const MAX_CHUNK_BYTES=16*1024*1024;
export const validSymbol=(s:string)=>/^[A-Z0-9][A-Z0-9_-]{0,63}$/.test(s);
export const validVenue=(s:string)=>/^[a-z0-9][a-z0-9_-]{0,31}$/.test(s)&&s!=="agg";
const date=(d:number)=>new Date(d*86400000).toISOString().slice(0,10);
export type Range={start:string;end:string};
export type Query=Range&{symbols:string[];exchange:string};
export type DailyClose={timestamp:string;close:number};
export type Chunk=Range&{sha256:string;bytes:number;minute_rows:number};
export type SourceResult={closes:DailyClose[];chunks:Chunk[]};
export function parseQuery(params:URLSearchParams,today:string,exchange:string):Query {
  if(!validVenue(exchange))throw Error("Invalid configured warehouse exchange");
  for(const key of ["symbols","start","end","tf","exchange"]){
    if(params.getAll(key).length>1)throw Error("Duplicate query parameter");
  }
  if(params.has("exchange")&&params.get("exchange")!==exchange)throw Error("Only configured warehouse exchange is supported");
  if(params.has("tf")&&params.get("tf")!=="1m")throw Error("Only 1m source candles are supported");
  const symbols=(params.get("symbols")??"").split(",");
  if(symbols.length<2||symbols.length>MAX_SYMBOLS||new Set(symbols).size!==symbols.length||symbols.some(s=>!validSymbol(s)))throw Error("Select 2–12 distinct warehouse symbols");
  const start=params.get("start"),end=params.get("end");
  const a=dayNumber(start),b=dayNumber(end),cutoff=dayNumber(today);
  if(a>b||b>=cutoff||b-a+1>MAX_DAYS)throw Error("Select up to 366 complete UTC days ending before today");
  return {symbols,exchange,start:start!,end:end!};
}
export function monthRanges(range:Range):Range[]{
  const out:Range[]=[];
  let a=dayNumber(range.start),b=dayNumber(range.end);
  while(a<=b){
    const first=date(a),d=new Date(first+"T00:00:00Z");
    d.setUTCDate(1);d.setUTCMonth(d.getUTCMonth()+1);
    const last=Math.min(b,d.getTime()/86400000-1);
    out.push({start:first,end:date(last)});a=last+1;
  }
  return out;
}
function number(x:unknown):number {
  if(typeof x==="bigint"&&x>=BigInt(0)&&x<=BigInt(Number.MAX_SAFE_INTEGER))return Number(x);
  if(typeof x!=="number"||!Number.isFinite(x))throw Error("Invalid numeric candle");
  return x;
}
export function minuteCloses(rows:unknown,range:Range,allowOutside=false):DailyClose[]{
  if(!Array.isArray(rows))throw Error("Invalid warehouse response shape");
  const a=dayNumber(range.start)*DAY,b=(dayNumber(range.end)+1)*DAY;
  const expected=(b-a)/60,seen=new Uint8Array(expected),closes=new Map<number,number>();
  let count=0;
  if(rows.length>31*MINUTES)throw Error("Too many minute rows in monthly chunk");
  for(const row of rows){
    if(!row||typeof row!=="object"||Array.isArray(row))throw Error("Invalid candle row");
    const ts=number(row.timestamp);
    if(!Number.isSafeInteger(ts)||ts%60!==0)throw Error("Expected minute-open Unix seconds");
    if(ts<a||ts>=b){if(allowOutside)continue;throw Error("Candle outside requested range");}
    const index=(ts-a)/60;
    if(seen[index])throw Error("Duplicate minute candle");
    seen[index]=1;count++;
    const o=number(row.open),h=number(row.high),l=number(row.low),c=number(row.close),v=number(row.volume);
    if(l<=0||o<l||c<l||o>h||c>h||v<0)throw Error("Invalid OHLCV");
    if(ts%DAY===DAY-60)closes.set(Math.floor(ts/DAY),c);
  }
  if(count!==expected||closes.size!==expected/MINUTES)throw Error("Incomplete UTC minute coverage");
  return Array.from({length:expected/MINUTES},(_,i)=>{
    const d=a/DAY+i;
    return {timestamp:date(d),close:closes.get(d)!};
  });
}
export function digest(bytes:Uint8Array,range:Range,closes:DailyClose[]):Chunk {
  return {...range,sha256:createHash("sha256").update(bytes).digest("hex"),bytes:bytes.byteLength,minute_rows:closes.length*MINUTES};
}
async function boundedBody(res:Response):Promise<Uint8Array>{
  if(!res.ok||!res.body)throw Error("Warehouse request failed");
  const reader=res.body.getReader();
  const chunks:Uint8Array[]=[];let size=0;
  try{
    while(true){const r=await reader.read();if(r.done)break;size+=r.value.byteLength;
      if(size>MAX_CHUNK_BYTES){await reader.cancel();throw Error("Warehouse chunk too large");}
      chunks.push(r.value);
    }
  }finally{reader.releaseLock();}
  const out=new Uint8Array(size);let offset=0;
  for(const chunk of chunks){out.set(chunk,offset);offset+=chunk.length;}
  return out;
}
export async function remoteDaily(base:string,symbol:string,exchange:string,range:Range,signal:AbortSignal,fetcher:typeof fetch=fetch):Promise<SourceResult>{
  if(!validSymbol(symbol)||!validVenue(exchange))throw Error("Invalid source selection");
  const closes:DailyClose[]=[],chunks:Chunk[]=[];
  for(const r of monthRanges(range)){
    signal.throwIfAborted();
    const url=new URL(base.replace(/\/$/,"")+"/data/"+encodeURIComponent(symbol)+"/klines");
    url.search=new URLSearchParams({tf:"1m",exchange,start:r.start+"T00:00:00Z",end:r.end+"T23:59:00Z",format:"json"}).toString();
    const res=await fetcher(url,{signal:AbortSignal.any([signal,AbortSignal.timeout(15000)]),redirect:"error",cache:"no-store"});
    const raw=await boundedBody(res);
    const days=minuteCloses(JSON.parse(new TextDecoder("utf-8",{fatal:true}).decode(raw)),r);
    closes.push(...days);chunks.push(digest(raw,r,days));
  }
  return {closes,chunks};
}
let basketBusy=false;
export async function readBasket(query:Query,source:"warehouse_http"|"warehouse_parquet",load:(symbol:string)=>Promise<SourceResult>){
  if(basketBusy)throw Error("Warehouse reader busy");
  basketBusy=true;
  try{return await readBasketOnce(query,source,load);}finally{basketBusy=false;}
}
async function readBasketOnce(query:Query,source:"warehouse_http"|"warehouse_parquet",load:(symbol:string)=>Promise<SourceResult>){
  const results:Record<string,DailyClose[]>={},chunks:Record<string,Chunk[]>={};
  // Sequential symbols/chunks keep upstream and local memory bounded.
  for(const symbol of query.symbols){
    try{
      const data=await load(symbol);
      results[symbol]=data.closes;chunks[symbol]=data.chunks;
    }catch{throw Error("Incomplete or invalid warehouse history for "+symbol);}
  }
  return {schema_version:"portfolio.warehouse_daily.v1",series:results,provenance:{
    source,exchange:query.exchange,market_type:"unverified",interval:"1m_to_1d_utc",
    timestamp_convention:"unix_seconds_minute_open",start:query.start,end:query.end,
    daily_coverage:"1440_unique_minutes",digest_scope:source==="warehouse_http"?"response_body_bytes":"parquet_file_bytes",
    point_in_time_verified:false,retrieved_at_utc:new Date().toISOString(),chunks}};
}
