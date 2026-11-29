import pathlib,sys
import pyarrow as pa
import pyarrow.parquet as pq
root=pathlib.Path(sys.argv[1])
t=1735689600
for symbol in ["BTCUSDT","ETHUSDT"]:
    p=root/symbol/"klines_1m"/"binance"/"2025-01.parquet"
    p.parent.mkdir(parents=True)
    ids=list(reversed(range(2880)))
    pq.write_table(pa.table({"timestamp":pa.array([t+i*60 for i in ids],type=pa.int32()),
        "open":pa.array([100.]*len(ids),type=pa.float32()),"high":pa.array([200.]*len(ids),type=pa.float32()),
        "low":pa.array([90.]*len(ids),type=pa.float32()),"close":pa.array([100.+i%100 for i in ids],type=pa.float32()),
        "volume":pa.array([0.]*len(ids),type=pa.float32())}),p,compression="zstd")
