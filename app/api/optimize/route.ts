import { NextRequest, NextResponse } from "next/server";
import { assetStats,elapsed,evaluation,isRecord,methodOf,parseRequest,portfolioMetrics,validateWeights } from "@/lib/optimization-data";

const BACKEND=process.env.HRP_BACKEND_URL || "http://localhost:3001";
export async function POST(req:NextRequest){
  let input:ReturnType<typeof parseRequest>,method:ReturnType<typeof methodOf>;
  try{input=parseRequest(await req.json());method=methodOf(input.method);}
  catch(e){return NextResponse.json({error:e instanceof Error?e.message:"Invalid request"},{status:400});}
  try{
    const response=await fetch(BACKEND+"/api/optimize",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({prices:input.prices,method}),redirect:"error",signal:AbortSignal.timeout(8000)});
    if(!response.ok)throw Error("Backend refused");
    const data:unknown=await response.json();
    if(!isRecord(data)||data.method!==method)throw Error("Wrong method");
    const weights=validateWeights(data.weights,input.prices);
    return NextResponse.json({weights,method,metrics:portfolioMetrics(input.prices,weights),assetStats:assetStats(input.prices),
      backend:"rust",elapsedUs:elapsed(data.elapsed_us),evaluation:evaluation(input.dates,input.prices)});
  }catch{
    // Never substitute another optimizer, including HRP, after a refusal.
    return NextResponse.json({error:"Requested Rust optimizer unavailable or returned an invalid result; no substitute was used."},{status:503});
  }
}
