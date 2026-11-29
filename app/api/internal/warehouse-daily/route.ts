import { internalWarehouse } from "@/lib/warehouse-internal";
import { getDataDir, loadDailyCloses } from "@/lib/local-data";
import { readBasket,remoteDaily } from "@/lib/warehouse-daily";

export const runtime="nodejs";
const mode=process.env.WAREHOUSE_INTERNAL_MODE;
const base=process.env.WAREHOUSE_URL;
const dataDir=getDataDir();
// Explicit source config; no default URL, implicit fallback or caller destination.
// Initial internal HTTP source supports same-host loopback only.
const loopback=base&&/^http:\/\/127\.0\.0\.1:[1-9][0-9]{0,4}\/api\/v1$/.test(base);
const enabled=(mode==="parquet"&&!!dataDir)||(mode==="http"&&!!loopback);
export const GET=internalWarehouse({
  secret:enabled?process.env.WAREHOUSE_INTERNAL_TOKEN:undefined,
  exchange:process.env.WAREHOUSE_EXCHANGE,
  load:(q,signal)=>readBasket(q,mode==="parquet"?"warehouse_parquet":"warehouse_http",symbol=>mode==="parquet"
    ?loadDailyCloses(dataDir!,symbol,q.exchange,q,signal)
    :remoteDaily(base!,symbol,q.exchange,q,signal)),
});
