"""Disposable Next route HTTP smoke; no production services or external data."""
import json
import os
import pathlib
import socket
import subprocess
import sys
import tempfile
import time
import urllib.error
import urllib.request

ROOT=pathlib.Path(__file__).resolve().parents[1]
NODE=os.environ.get("NODE","node")
with tempfile.TemporaryDirectory(prefix="optimizer-route-") as d:
    data=pathlib.Path(d)/"data"
    subprocess.run([sys.executable,str(ROOT/"test/warehouse-parquet-fixture.py"),str(data)],check=True)
    with socket.socket() as sock:
        sock.bind(("127.0.0.1",0))
        port=sock.getsockname()[1]
    base=f"http://127.0.0.1:{port}/api/klines"
    with open(pathlib.Path(d)/"next.log","w+") as log:
        proc=subprocess.Popen([NODE,str(ROOT/"node_modules/next/dist/bin/next"),"dev","--hostname","127.0.0.1","--port",str(port)],
            cwd=ROOT,env={**os.environ,"WAREHOUSE_DATA_DIR":str(data),"WAREHOUSE_EXCHANGE":"binance","NEXT_TELEMETRY_DISABLED":"1"},stdout=log,stderr=log)
        def get(q):
            try:
                with urllib.request.urlopen(base+"?"+q,timeout=20) as res:
                    return res.status,json.load(res),res.headers
            except urllib.error.HTTPError as e:return e.code,json.load(e),e.headers
        try:
            for _ in range(100):
                if proc.poll() is not None:raise RuntimeError("Next exited")
                try:
                    status,_,_=get("")
                    if status==400:break
                except (OSError,ValueError):time.sleep(.2)
            else:raise RuntimeError("Next not ready")
            q="symbols=BTCUSDT,ETHUSDT&start=2025-01-01&end=2025-01-02"
            status,body,h=get(q)
            assert status==200,(status,body)
            assert h["Cache-Control"]=="no-store"
            assert body["schema_version"]=="portfolio.warehouse_daily.v1"
            assert body["series"]["BTCUSDT"]==[{"timestamp":"2025-01-01","close":139},{"timestamp":"2025-01-02","close":179}]
            assert body["provenance"]["source"]=="warehouse_parquet"
            assert body["provenance"]["daily_coverage"]=="1440_unique_minutes"
            assert len(body["provenance"]["chunks"]["ETHUSDT"][0]["sha256"])==64
            for bad in [q.replace("ETHUSDT","MISSING"),q.replace("01-02","01-03")]:
                status,body,_=get(bad)
                assert status==502 and "series" not in body,(status,body)
            for bad in [q+"&exchange=agg",q+"&tf=1h",q.replace("ETHUSDT","..%2Fprivate")]:
                status,body,_=get(bad)
                assert status==400,(status,body)
            print("Next route HTTP: 6 cases passed (complete, missing, partial, 3 invalid)")
        except BaseException:
            log.flush();log.seek(0);print(log.read()[-8000:],file=sys.stderr);raise
        finally:
            proc.terminate()
            try:proc.wait(timeout=10)
            except subprocess.TimeoutExpired:proc.kill();proc.wait()
