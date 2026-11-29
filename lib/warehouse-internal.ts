// Private, opt-in daily sample endpoint. Authentication and MAC cover a
// reader observation, not the exchange's truth or historical point-in-time.
import { createHmac, timingSafeEqual } from "node:crypto";
import { dayNumber } from "./optimization-data.ts";
import { parseQuery, readBasket, validVenue, type Query } from "./warehouse-daily.ts";

const tokenPattern=/^[A-Za-z0-9_-]{43}$/;
const headers={"Cache-Control":"private, no-store"};
const fail=(status:number)=>Response.json({error:"Warehouse sample unavailable"},{status,headers});
type Basket=Awaited<ReturnType<typeof readBasket>>;
type Options={secret:string|undefined;exchange:string|undefined;now?:()=>Date;load:(q:Query,signal:AbortSignal)=>Promise<Basket>};
export function sampleMAC(secret:string,nonce:string,body:string){
  return createHmac("sha256",secret).update("portfolio.warehouse_daily.v1\n"+nonce+"\n").update(body,"utf8").digest("hex");
}
export function internalWarehouse(o:Options){
  let busy=false;
  return async(req:Request)=>{
    const secret=o.secret,exchange=o.exchange;
    if(!secret||!tokenPattern.test(secret)||!exchange||!validVenue(exchange))return fail(503);
    const auth=req.headers.get("authorization")??"",nonce=req.headers.get("x-warehouse-nonce")??"";
    if(req.headers.has("origin")||!tokenPattern.test(nonce)||!/^Bearer [A-Za-z0-9_-]{43}$/.test(auth)||
      !timingSafeEqual(Buffer.from(auth),Buffer.from("Bearer "+secret)))return fail(401);
    const params=new URL(req.url).searchParams;
    let q:Query;
    try{
      if([...params.keys()].some(k=>!["symbols","start","end","exchange"].includes(k))||
        params.get("exchange")!==exchange)throw Error("Invalid selection");
      q=parseQuery(params,(o.now??(()=>new Date()))().toISOString().slice(0,10),exchange);
      if(dayNumber(q.end)-dayNumber(q.start)+1<101)throw Error("Insufficient history");
    }catch{return fail(400);}
    if(busy)return fail(503);
    busy=true;
    try{
      const result=await o.load(q,AbortSignal.any([req.signal,AbortSignal.timeout(90_000)]));
      const body=JSON.stringify(result);
      if(Buffer.byteLength(body)>512*1024)throw Error("Sample too large");
      return new Response(body,{headers:{...headers,"Content-Type":"application/json","X-Warehouse-MAC":sampleMAC(secret,nonce,body)}});
    }catch{return fail(502);}finally{busy=false;}
  };
}
