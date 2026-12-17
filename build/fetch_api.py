"""抓 hpclab.thu.edu.tw 的兩個公開 API，存成 JSON。

用法：python3 build/fetch_api.py <資料夾>
產生 <資料夾>/api-gpus.json 與 <資料夾>/api-cluster-status.json；任一個失敗就以非 0 結束。
"""
import json
import os
import sys
import urllib.request

APIS = {
    "api-gpus.json": "https://hpclab.thu.edu.tw/api/gpus",
    "api-cluster-status.json": "https://hpclab.thu.edu.tw/api/cluster-status",
}

out = sys.argv[1]
os.makedirs(out, exist_ok=True)
for name, url in APIS.items():
    req = urllib.request.Request(url, headers={"Accept": "application/json", "User-Agent": "hpclab-resources-site"})
    with urllib.request.urlopen(req, timeout=60) as r:
        body = r.read()
    json.loads(body)  # 不是 JSON 就停下來，不要蓋掉舊資料
    with open(os.path.join(out, name), "wb") as f:
        f.write(body)
    print(name, len(body), "bytes")
