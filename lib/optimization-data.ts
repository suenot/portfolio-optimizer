// All legacy price arrays are assumed to be aligned daily crypto closes.
// Dated inputs provide a verifiable common UTC-day axis, not price provenance.
export const METHODS = ["hrp","herc","ghrp","mhrp","mvo","black_litterman","nco","entropy_pooling","olps","rba","tic","pipeline"] as const;
export type Method = typeof METHODS[number];
export type Prices = Record<string, number[]>;
export type DailyClose = {timestamp:string;close:number};
const DAY=86_400_000;
export const PERIODS_PER_YEAR=365;
export const RISK_FREE_ANNUAL=0.05;
const riskFreeDaily=Math.expm1(Math.log1p(RISK_FREE_ANNUAL)/PERIODS_PER_YEAR);
const object=(x:unknown): x is Record<string,unknown> => !!x&&typeof x==="object"&&!Array.isArray(x);
const validSymbol=(s:string)=>/^[A-Za-z0-9._:/-]{1,64}$/.test(s);
export function dayNumber(s:unknown):number {
  if(typeof s!=="string"||!/^\d{4}-\d{2}-\d{2}$/.test(s))throw Error("Expected UTC date YYYY-MM-DD");
  const t=Date.parse(s+"T00:00:00Z");
  if(!Number.isFinite(t)||new Date(t).toISOString().slice(0,10)!==s)throw Error("Invalid UTC date");
  return t/DAY;
}
function validateDates(dates:unknown,length:number):string[]{
  if(!Array.isArray(dates)||dates.length!==length)throw Error("Dates must match price observations");
  let previous:number|undefined;
  for(const d of dates){
    const n=dayNumber(d);
    if(previous!==undefined&&n!==previous+1)throw Error("Daily observations must be consecutive; no missing days or duplicates");
    previous=n;
  }
  return dates as string[];
}
export function validatePrices(raw:unknown):Prices{
  if(!object(raw))throw Error("Expected a prices map");
  const symbols=Object.keys(raw).sort();
  if(symbols.length<2||symbols.length>32)throw Error("Expected 2–32 assets");
  const entries=symbols.map(s=>{
    const a=raw[s];
    if(!validSymbol(s)||!Array.isArray(a)||a.length<10||a.length>4096||a.some(v=>typeof v!=="number"||!Number.isFinite(v)||v<=0))throw Error("Expected valid symbols and 10–4096 finite positive prices per asset");
    const returns=a.slice(1).map((v,i)=>Math.log(v/a[i]));
    if(returns.some(r=>!Number.isFinite(r)||Math.abs(r)>20)||variance(returns)<=1e-20)throw Error("Extreme or degenerate returns; model cash separately");
    return [s,a as number[]] as const;
  });
  if(entries.some(([,a])=>a.length!==entries[0][1].length))throw Error("Price series must have the same aligned length");
  return Object.fromEntries(entries);
}
export function parseRequest(raw:unknown){
  if(!object(raw))throw Error("Expected an object");
  const prices=validatePrices(raw.prices);
  const dates=raw.dates===undefined?null:validateDates(raw.dates,Object.values(prices)[0].length);
  return {prices,dates,method:raw.method??"hrp"};
}
export function alignDaily(raw:unknown,symbols:string[],today=new Date().toISOString().slice(0,10)){
  const cutoff=dayNumber(today);
  if(!object(raw)||new Set(symbols).size!==symbols.length||symbols.length<2)throw Error("Select distinct assets");
  const maps=symbols.map(s=>{
    const rows=raw[s];
    if(!Array.isArray(rows)||!rows.length)throw Error("Missing price history for "+s);
    const m=new Map<string,number>();
    for(const row of rows){
      if(!object(row))throw Error("Invalid close for "+s);
      if(dayNumber(row.timestamp)>=cutoff)continue;
      const date=row.timestamp as string,close=row.close;
      if(typeof close!=="number"||!Number.isFinite(close)||close<=0||m.has(date))throw Error("Invalid or duplicate close for "+s);
      m.set(date,close);
    }
    return m;
  });
  const dates=[...maps[0].keys()].filter(d=>maps.every(m=>m.has(d))).sort();
  validateDates(dates,dates.length);
  const prices=validatePrices(Object.fromEntries(symbols.map((s,i)=>[s,dates.map(d=>maps[i].get(d)!)])));
  return {prices,dates};
}
const mean=(r:number[])=>r.reduce((a,b)=>a+b,0)/r.length;
const variance=(r:number[])=>{const m=mean(r);return r.reduce((a,v)=>a+(v-m)**2,0)/(r.length-1);};
export function validateWeights(raw:unknown,prices:Prices):Record<string,number>{
  if(!object(raw)||Object.keys(raw).length!==Object.keys(prices).length)throw Error("Invalid weight set");
  const entries=Object.keys(prices).map(s=>{
    const w=raw[s];
    if(!Object.hasOwn(raw,s)||typeof w!=="number"||!Number.isFinite(w)||w<0||w>1)throw Error("Invalid long-only weight");
    return [s,w] as const;
  });
  if(Math.abs(entries.reduce((a,[,w])=>a+w,0)-1)>1e-8)throw Error("Weights must sum to one");
  return Object.fromEntries(entries);
}
export function simpleReturns(p:number[]){return p.slice(1).map((v,i)=>v/p[i]-1);}
export function returnMetrics(r:number[]){
  const avg=mean(r),ret=avg*PERIODS_PER_YEAR,vol=Math.sqrt(variance(r)*PERIODS_PER_YEAR);
  const excess=(avg-riskFreeDaily)*PERIODS_PER_YEAR;
  const downside=Math.sqrt(mean(r.map(v=>Math.min(0,v-riskFreeDaily)**2))*PERIODS_PER_YEAR);
  let logWealth=0,logPeak=0,maxDD=0;
  for(const v of r){
    logWealth+=Math.log1p(v);logPeak=Math.max(logPeak,logWealth);
    maxDD=Math.max(maxDD,-Math.expm1(logWealth-logPeak));
  }
  return {ret,vol,sharpe:vol>1e-12?excess/vol:null,sortino:downside>1e-12?excess/downside:null,maxDD};
}
export function portfolioMetrics(prices:Prices,weights:Record<string,number>){
  const symbols=Object.keys(prices),returns=symbols.map(s=>simpleReturns(prices[s]));
  // A fixed-weight portfolio rebalanced every observation, gross of costs.
  const total=symbols.reduce((sum,s)=>sum+weights[s],0);
  return returnMetrics(returns[0].map((_,t)=>symbols.reduce((sum,s,i)=>sum+(weights[s]/total)*returns[i][t],0)));
}
export function assetStats(prices:Prices){
  return Object.fromEntries(Object.entries(prices).map(([s,p])=>{
    const {ret,vol}=returnMetrics(simpleReturns(p));
    return [s,{annRet:ret,annVol:vol}];
  }));
}
export function evaluation(dates:string[]|null,prices:Prices){
  return {sample:"in_sample",frequency:"daily_crypto",periods_per_year:365,risk_free_annual:RISK_FREE_ANNUAL,
    return_convention:"annualized_arithmetic_simple",portfolio_convention:"constant_weights_daily_rebalanced_gross_of_costs",
    alignment:dates?"verified_common_utc_day_axis":"caller_asserted_daily_alignment",
    observations:Object.values(prices)[0].length,first_date:dates?.[0]??null,last_date:dates?.at(-1)??null};
}
export function elapsed(raw:unknown):number{
  if(typeof raw!=="number"||!Number.isSafeInteger(raw)||raw<0)throw Error("Invalid elapsed time");
  return raw;
}
export function methodOf(raw:unknown):Method{
  const m=raw==="bl"?"black_litterman":raw==="ep"?"entropy_pooling":raw;
  if(typeof m!=="string"||!(METHODS as readonly string[]).includes(m))throw Error("Unknown method");
  return m as Method;
}
export {object as isRecord};
