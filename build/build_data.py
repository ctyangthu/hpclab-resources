"""把兩個 API 的 JSON 轉成網站用的 data.js（window.HPC）。

用法：python3 -I build/build_data.py <api-gpus.json> <api-cluster-status.json> <data.js>

規則（和儀表板版相同）：
- GPU 張數與標稱顯存以實體主機計算；VM 直通的 GPU 不重複計算。
- 只當顯示用的卡（display-only，例如 GeForce 210、Intel 內顯）不列入。
- 「即時」＝ GPU 有有效的 exporter 採樣；機器有監控但這張卡沒有採樣，記為「無 GPU 採樣」。
"""
import json
import sys

GIB = 2 ** 30
gpus_path, infra_path, out_path = sys.argv[1], sys.argv[2], sys.argv[3]
g = json.load(open(gpus_path, encoding="utf-8"))
c = json.load(open(infra_path, encoding="utf-8"))


def r1(x):
    return None if x is None else round(x, 1)


def machine_status(m):
    if m.get("online") is False:
        return "離線"
    if m.get("telemetryStatus") == "collector-error":
        return "遙測異常"
    if m.get("telemetryStatus") == "healthy":
        return "即時監控"
    return "僅連線探測"


machines_in = g["machines"] + g["inventory"]["machines"]
vram_by_model = {m["model"]: m["vramGB"] for m in g["gpuModels"]}
machines, cards = [], []
for m in machines_in:
    spec = m.get("gpuSpec") or []
    machines.append({
        "machine": m["label"],
        "place": m.get("place") or "",
        "kind": "VM" if m.get("virtual") else "實體機",
        "gpu": "、".join(spec) if spec else "",
        "ram_gib": None if not m.get("ramTotal") else round(m["ramTotal"] / GIB),
        "cpu_pct": r1(m.get("cpuPercent")),
        "status": machine_status(m),
    })
    if m.get("virtual"):
        continue
    live_cards = [x for x in (m.get("gpus") or []) if x.get("class") != "display-only"]
    for i, model in enumerate(spec):
        x = live_cards[i] if i < len(live_cards) else {}
        st = machine_status(m)
        live = x.get("util") is not None and x.get("utilAvailable") is not False
        if st == "即時監控":
            st = "即時" if live else "無 GPU 採樣"
        mu, mt = x.get("memUsed"), x.get("memTotal")
        has_mem = live and bool(mt)
        cards.append({
            "machine": m["label"] if len(spec) == 1 else f"{m['label']} #{i}",
            "place": m.get("place") or "",
            "model": model,
            "vram_gb": vram_by_model.get(model, x.get("vramGB")),
            "status": st,
            "util_pct": round(x["util"] * 100) if live else None,
            "vram_used_gib": r1((mu or 0) / GIB) if has_mem else None,
            "vram_total_gib": r1(mt / GIB) if has_mem else None,
            "vram_used_pct": round((mu or 0) / mt * 100) if has_mem else None,
            "temp_c": x.get("temp") if live else None,
            "power_w": round(x["power"]) if live and x.get("power") is not None else None,
            "passthrough": bool(x.get("passthrough")),
        })

s = g["summary"]
fleet = {
    "updated_at": g["updatedAt"],
    "machines_physical": s["machinesTracked"],
    "vms": sum(1 for m in machines_in if m.get("virtual")),
    "gpus_total": s["gpusTotal"],
    "gpus_live": s["gpusOnline"],
    "gpus_busy": s["gpusBusy"],
    "vram_total_gb": s["vramTotalGB"],
    "cpu_threads": s["cpuThreadsTotal"],
    "ram_total_gb": s["ramTotalGB"],
    "hosts_up": s["hostsUp"],
    "hosts_total": s["hostsTotal"],
}

cs = c["summary"]
notes = cs.get("notes", {})
infra = {
    "updated_at": c["updatedAt"],
    "physical_nodes": cs["physicalNodes"],
    "cpu_threads": cs["cpuThreads"],
    "memory_gb": cs["memoryGB"],
    "gpus": cs["gpus"],
    "ceph_tib": cs["cephTiB"],
    "vms_running": cs["vmsRunning"],
    "vms_total": cs["vmsTotal"],
    "platforms": cs["platforms"],
    "note_nodes": notes.get("physicalNodes", ""),
    "note_gpus": notes.get("gpus", ""),
    "note_ceph": notes.get("cephTiB", ""),
    "note_platforms": notes.get("platforms", ""),
}

clusters = []
for k in c["clusters"]:
    clusters.append({
        "id": k["id"],
        "name": k["name"],
        "subtitle": k.get("subtitle", ""),
        "stack": k.get("stack", ""),
        "status": k.get("status", ""),
        "good": k.get("statusLevel") == "good",
        "quick": [{"label": q["l"], "value": q["v"]} for q in k.get("quick", [])],
        "meters": [{"label": m["label"], "value": m["value"], "pct": m.get("pct")} for m in k.get("meters", [])],
        "nodes": [{"node": n["name"], "role": n.get("role", ""), "cpu": n.get("cpu", ""), "ram": n.get("ram", ""),
                   "gpu": n.get("gpu", ""), "up": n.get("status") == "up"} for n in k.get("nodes", [])],
        "vms": [{"vm": v["name"], "use": v.get("use", ""), "host": v.get("node", ""),
                 "running": v.get("state") == "running"} for v in k.get("vms", [])],
        "services": list(k.get("services", [])),
    })

data = {"fleet": fleet, "machines": machines, "cards": cards, "infra": infra, "clusters": clusters}
with open(out_path, "w", encoding="utf-8") as f:
    f.write("// 由 build/build_data.py 產生，請勿手改\nwindow.HPC = ")
    json.dump(data, f, ensure_ascii=False, separators=(",", ":"))
    f.write(";\n")
print(f"cards {len(cards)} machines {len(machines)} clusters {len(clusters)} -> {out_path}")
