import { NextRequest, NextResponse } from "next/server";
import { getDataDir, loadDailyCloses } from "@/lib/local-data";
import { parseQuery, readBasket, remoteDaily, type Query } from "@/lib/warehouse-daily";

const WAREHOUSE=process.env.WAREHOUSE_URL||"http://localhost:8020/api/v1";
const EXCHANGE=process.env.WAREHOUSE_EXCHANGE||"binance";
let busy=false;
const headers={"Cache-Control":"no-store"};
export async function GET(req:NextRequest){
  let query:Query;
  try{query=parseQuery(req.nextUrl.searchParams,new Date().toISOString().slice(0,10),EXCHANGE);}
  catch(e){return NextResponse.json({error:(e as Error).message},{status:400,headers});}
  if(busy)return NextResponse.json({error:"Warehouse reader busy"},{status:503,headers});
  busy=true;
  try{
    const dataDir=getDataDir();
    const signal=AbortSignal.any([req.signal,AbortSignal.timeout(90000)]);
    const result=await readBasket(query,dataDir?"warehouse_parquet":"warehouse_http",symbol=>dataDir
      ?loadDailyCloses(dataDir,symbol,query.exchange,query,signal)
      :remoteDaily(WAREHOUSE,symbol,query.exchange,query,signal));
    return NextResponse.json(result,{headers});
  }catch(e){
    return NextResponse.json({error:(e as Error).message},{status:502,headers});
  }finally{busy=false;}
}
