// 把實驗室兩個 API 的 JSON 轉成網站用的資料。頁面（即時讀取）與 build/build_data.js（GitHub 定期重建）共用。
//
// 規則：
// - GPU 張數與標稱顯存以實體主機計算；VM 直通的 GPU 不重複計算。
// - 只當顯示用的卡（display-only，例如 GeForce 210、Intel 內顯）不列入。
// - 「即時」＝ GPU 有有效的 exporter 採樣；機器有監控但這張卡沒有採樣，記為「無 GPU 採樣」。
globalThis.buildHPC = (g, c) => {
  const GIB = 2 ** 30;
  const r1 = (x) => (x == null ? null : Math.round(x * 10) / 10);
  const machineStatus = (m) => {
    if (m.online === false) return '離線';
    if (m.telemetryStatus === 'collector-error') return '遙測異常';
    if (m.telemetryStatus === 'healthy') return '即時監控';
    return '僅連線探測';
  };

  const all = [...g.machines, ...g.inventory.machines];
  const vramByModel = Object.fromEntries(g.gpuModels.map((m) => [m.model, m.vramGB]));
  const machines = [], cards = [];
  for (const m of all) {
    const spec = m.gpuSpec || [];
    machines.push({
      machine: m.label,
      place: m.place || '',
      kind: m.virtual ? 'VM' : '實體機',
      gpu: spec.join('、'),
      ram_gib: m.ramTotal ? Math.round(m.ramTotal / GIB) : null,
      cpu_pct: r1(m.cpuPercent),
      status: machineStatus(m),
    });
    if (m.virtual) continue;
    const live = (m.gpus || []).filter((x) => x.class !== 'display-only');
    spec.forEach((model, i) => {
      const x = live[i] || {};
      const ok = x.util != null && x.utilAvailable !== false;
      const hasMem = ok && !!x.memTotal;
      let status = machineStatus(m);
      if (status === '即時監控') status = ok ? '即時' : '無 GPU 採樣';
      cards.push({
        machine: spec.length === 1 ? m.label : `${m.label} #${i}`,
        place: m.place || '',
        model,
        vram_gb: vramByModel[model] ?? x.vramGB ?? null,
        status,
        util_pct: ok ? Math.round(x.util * 100) : null,
        vram_used_gib: hasMem ? r1((x.memUsed || 0) / GIB) : null,
        vram_total_gib: hasMem ? r1(x.memTotal / GIB) : null,
        vram_used_pct: hasMem ? Math.round((x.memUsed || 0) / x.memTotal * 100) : null,
        temp_c: ok ? x.temp ?? null : null,
        power_w: ok && x.power != null ? Math.round(x.power) : null,
        passthrough: !!x.passthrough,
      });
    });
  }

  const s = g.summary, cs = c.summary, notes = cs.notes || {};
  return {
    fleet: {
      updated_at: g.updatedAt,
      machines_physical: s.machinesTracked,
      vms: all.filter((m) => m.virtual).length,
      gpus_total: s.gpusTotal,
      gpus_live: s.gpusOnline,
      gpus_busy: s.gpusBusy,
      vram_total_gb: s.vramTotalGB,
      cpu_threads: s.cpuThreadsTotal,
      ram_total_gb: s.ramTotalGB,
      hosts_up: s.hostsUp,
      hosts_total: s.hostsTotal,
    },
    machines,
    cards,
    infra: {
      updated_at: c.updatedAt,
      physical_nodes: cs.physicalNodes,
      cpu_threads: cs.cpuThreads,
      memory_gb: cs.memoryGB,
      gpus: cs.gpus,
      ceph_tib: cs.cephTiB,
      vms_running: cs.vmsRunning,
      vms_total: cs.vmsTotal,
      platforms: cs.platforms,
      note_nodes: notes.physicalNodes || '',
      note_gpus: notes.gpus || '',
      note_ceph: notes.cephTiB || '',
      note_platforms: notes.platforms || '',
    },
    clusters: c.clusters.map((k) => ({
      id: k.id,
      name: k.name,
      subtitle: k.subtitle || '',
      stack: k.stack || '',
      status: k.status || '',
      good: k.statusLevel === 'good',
      quick: (k.quick || []).map((q) => ({label: q.l, value: q.v})),
      meters: (k.meters || []).map((m) => ({label: m.label, value: m.value, pct: m.pct ?? null})),
      nodes: (k.nodes || []).map((n) => ({node: n.name, role: n.role || '', cpu: n.cpu || '', ram: n.ram || '', gpu: n.gpu || '', up: n.status === 'up'})),
      vms: (k.vms || []).map((v) => ({vm: v.name, use: v.use || '', host: v.node || '', running: v.state === 'running'})),
      services: [...(k.services || [])],
    })),
  };
};
