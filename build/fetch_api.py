"""抓 hpclab.thu.edu.tw 的兩個公開 API，存成 JSON。

用法：python3 build/fetch_api.py <資料夾>
產生 <資料夾>/api-gpus.json 與 <資料夾>/api-cluster-status.json；任一個失敗就以非 0 結束。
"""
import http.client
import json
import os
import sys
import time
import urllib.request

APIS = {
    "api-gpus.json": "https://hpclab.thu.edu.tw/api/gpus",
    "api-cluster-status.json": "https://hpclab.thu.edu.tw/api/cluster-status",
}

out = sys.argv[1]
os.makedirs(out, exist_ok=True)


def get(url, tries=3):
    """抓一個網址並確認是 JSON；連線中斷、逾時或內容不完整就重試。"""
    req = urllib.request.Request(url, headers={"Accept": "application/json", "User-Agent": "hpclab-resources-site"})
    for n in range(1, tries + 1):
        try:
            with urllib.request.urlopen(req, timeout=30) as r:
                body = r.read()
            json.loads(body)  # 不是 JSON 就停下來，不要蓋掉舊資料
            return body
        except (OSError, http.client.HTTPException, ValueError) as e:
            print(f"{url} 第 {n} 次失敗：{e!r}", file=sys.stderr)
            if n == tries:
                raise
            time.sleep(5 * n)


for name, url in APIS.items():
    body = get(url)
    with open(os.path.join(out, name), "wb") as f:
        f.write(body)
    print(name, len(body), "bytes")
