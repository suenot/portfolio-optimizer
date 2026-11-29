import { NextRequest,NextResponse } from "next/server";
import { METHODS,assetStats,elapsed,evaluation,isRecord,methodOf,parseRequest,portfolioMetrics,validateWeights } from "@/lib/optimization-data";
const BACKEND=process.env.HRP_BACKEND_URL||"http://localhost:3001";
export async function POST(req:NextRequest){
  let input:ReturnType<typeof parseRequest>;
  try{input=parseRequest(await req.json());}
  catch(e){return NextResponse.json({error:e instanceof Error?e.message:"Invalid request"},{status:400});}
  try{
    const response=await fetch(BACKEND+"/api/benchmark",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({prices:input.prices}),redirect:"error",signal:AbortSignal.timeout(15000)});
    if(!response.ok)throw Error("Backend refused");
    const data:unknown=await response.json();
    if(!isRecord(data)||!Array.isArray(data.results)||data.results.length!==METHODS.length)throw Error("Incomplete benchmark");
    const seen=new Set<string>();
    const results=data.results.map((r:unknown)=>{
      if(!isRecord(r)||typeof r.name!=="string"||r.name.length>160)throw Error("Invalid benchmark result");
      const method=methodOf(r.method);
      if(seen.has(method)||r.method!==method)throw Error("Duplicate or noncanonical method");
      seen.add(method);
      const weights=validateWeights(r.weights,input.prices);
      return {method,name:method==="pipeline"?"Composite Pipeline (long-only projection)":r.name,weights,...portfolioMetrics(input.prices,weights),elapsedUs:elapsed(r.elapsed_us)};
    });
    return NextResponse.json({results,assetStats:assetStats(input.prices),evaluation:evaluation(input.dates,input.prices)});
  }catch{return NextResponse.json({error:"Rust benchmark unavailable or incomplete; no substitute results were used."},{status:503});}
}
