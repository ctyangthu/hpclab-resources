{
let D, F, I, cards, busy; // 目前顯示的資料，由 use() 換上
let infraChecked; // 最近一次向實驗室核對機房盤點的時間
const PLACES = ['圖書館機房', 'ST430 機房', 'ST429 研究室', 'ST312 研究室', '總務處'];
const VIEWS = ['overview', 'gpus', 'clusters', 'machines', 'about'];
const LAB = 'https://hpclab.thu.edu.tw'; // 伺服器要允許這個網站跨網域讀取（見 README），否則退回 data.js
const LIVE_MS = 15e3;   // 即時讀取間隔，和實驗室自己的監控頁相同
const INFRA_MS = 600e3; // 機房盤點不是即時資料，10 分鐘讀一次
const RETRY_MS = 300e3; // 直接讀不到時，多久再試一次
const SNAP_MS = 60e3;   // 沒有即時連線時，多久檢查一次 data.js
const STALE_MIN = 45;   // 資料超過這麼久沒更新，就標成延遲

const $ = (s) => document.querySelector(s);
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[c]));
const nf = new Intl.NumberFormat('zh-TW');
const num = (v, d = 0) => (v == null || v === '' ? '—' : d ? Number(v).toFixed(d) : nf.format(Math.round(Number(v))));
const tpe = (iso) => new Date(iso).toLocaleString('zh-TW', {timeZone: 'Asia/Taipei', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false});
const ymd = (s) => String(s).replaceAll('-', '/');
const short = (m) => String(m).replace(/^NVIDIA\s+/, '');
const pIdx = (p) => { const i = PLACES.indexOf(p); return i < 0 ? PLACES.length : i; };
const isBusy = (c) => c.busy; // 判斷規則在 transform.js
const isHeld = (c) => c.held;
const isGa = (c) => c.source === 'thu-ga';
const rate = (c) => (isGa(c) ? '占用率' : '使用率'); // 總務處給的是對外占用率，不能和 GPU 使用率混用
const byName = (a, b) => String(a).localeCompare(String(b), 'zh-TW', {numeric: true});
const drawn = {};
// 內容沒變就不重畫，保留捲動位置與焦點
const set = (sel, html) => { if (drawn[sel] !== html) { drawn[sel] = html; $(sel).innerHTML = html; } };

// ---------- 資料新舊：每次檢查都重算，資料舊了就不說「此刻」
const ageMin = () => Math.max(0, (Date.now() - Date.parse(F.updated_at)) / 6e4);
const ago = (min) => (min < 1 ? '不到 1 分鐘前' : min < 60 ? `${Math.floor(min)} 分鐘前` : min < 2880 ? `${Math.floor(min / 60)} 小時前` : `${Math.floor(min / 1440)} 天前`);
// 盤點日期距離資料時間幾天
const infraAge = () => Math.round((Date.parse(new Date(F.updated_at).toLocaleDateString('sv-SE', {timeZone: 'Asia/Taipei'})) - Date.parse(I.updated_at)) / 864e5);
const hms = (ms) => new Date(ms).toLocaleTimeString('zh-TW', {timeZone: 'Asia/Taipei', hour12: false});
let liveAt = 0; // 上次直接讀到即時資料的時間
const isLive = () => Date.now() - liveAt < 4 * LIVE_MS;
const drawFresh = () => {
  const live = isLive(), min = ageMin(), stale = !live && min >= STALE_MIN;
  const when = stale ? ago(min) : '此刻';
  set('#headline', `${num(F.gpus_total)} 張 GPU，<span>${when}${busy.length ? ` ${busy.length} 張在運算` : '全部閒置'}</span>`);
  document.querySelectorAll('.t-ago').forEach((e) => { e.textContent = live ? '即時' : ago(min); });
  const box = $('#fresh');
  box.className = `fresh${live ? ' live' : stale ? ' stale' : ''}`;
  box.querySelector('span').textContent = live
    ? `即時連線中，每 ${LIVE_MS / 1e3} 秒更新，最近一次 ${hms(liveAt)}。`
    : stale
      ? `資料是 ${ago(min)}的，更新延遲了。頁面會繼續檢查，有新資料就自動換上。`
      : `${ago(min)}更新。頁面開著時會自動換上新資料，不用重新整理。`;
};

const drawOverview = () => {
  // ---------- 共用文字
  document.querySelectorAll('.t-live').forEach((e) => { e.textContent = tpe(F.updated_at); });
  document.querySelectorAll('.t-infra').forEach((e) => { e.textContent = ymd(I.updated_at); });
  document.querySelectorAll('[data-v]').forEach((e) => {
    const key = e.dataset.v;
    if (key === 'names') { e.textContent = D.clusters.map((c) => c.name).join('、'); return; }
    const [o, k] = key.split('.');
    e.textContent = num((o === 'fleet' ? F : I)[k]);
  });

  // ---------- 首頁：標題與數字
  const fig = (v, unit, label, sub, cls = '') =>
    `<div class="fig ${cls}"><b>${v}<small>${unit}</small></b><span>${label}</span><em>${sub}</em></div>`;
  set('#figs', [
    fig(num(F.gpus_total), '張', 'GPU', `${num(F.gpus_live)} 張即時回報`),
    fig(num(busy.length), '張', '運算中', '使用率達 20%；總務處依來源判斷', busy.length ? 'run' : ''),
    fig(num(F.vram_total_gb), 'GB', '標稱顯存', '獨立顯存加總，不含統一記憶體'),
    fig(num(F.machines_physical), '台', '實體機', `另有 ${num(F.vms)} 台 VM`),
    fig(num(F.cpu_threads), '條', 'CPU 執行緒', '實體機合計'),
    fig(num(F.ram_total_gb), 'GB', '記憶體', F.unified_total_gb ? `實體機合計，含統一記憶體 ${num(F.unified_total_gb)} GB` : '實體機合計'),
  ].join(''));

  // ---------- 首頁：各地點的 GPU
  const STATES = {busy: '運算中', held: '顯存被佔', idle: '閒置', off: '無資料'};
  const state = (c) => (c.status !== '即時' ? 'off' : isBusy(c) ? 'busy' : isHeld(c) ? 'held' : 'idle');
  set('#legend', Object.entries(STATES).map(([k, label]) => `<li class="${k}"><i></i>${label} <b>${cards.filter((c) => state(c) === k).length}</b></li>`).join(''));
  const meter = (label, v, cls = '') => `<div class="m ${cls}"><span>${label}</span><i><u style="width:${Math.min(100, v ?? 0)}%"></u></i><b>${v == null ? '—' : `${v}%`}</b></div>`;
  const tile = (c) => {
    const k = state(c);
    return `<li class="tile ${k}"><div class="t"><b>${esc(c.machine)}</b><span>${STATES[k]}</span></div><p>${esc(short(c.model))}</p>`
      + (c.unified_gb ? `<p>${num(c.unified_gb)} GB 統一記憶體</p>` : '')
      + (k === 'off' ? `<p>${esc(c.status)}</p>` : meter(rate(c), c.util_pct) + (c.unified_gb ? '' : meter('顯存', c.vram_used_pct, 'v'))) + '</li>';
  };
  const places = [...new Set([...PLACES, ...cards.map((c) => c.place)])].filter((p) => cards.some((c) => c.place === p));
  set('#fleet', places.map((p) => {
    const list = cards.filter((c) => c.place === p).sort((a, b) => (b.vram_gb || b.unified_gb || 0) - (a.vram_gb || a.unified_gb || 0) || byName(a.machine, b.machine));
    const sum = (key) => list.reduce((s, c) => s + (Number(c[key]) || 0), 0);
    const uni = sum('unified_gb');
    const mem = uni ? `獨立顯存 ${num(sum('vram_gb'))} GB，統一記憶體 ${num(uni)} GB` : `共 ${num(sum('vram_gb'))} GB`;
    const ga = list.filter(isGa), at = ga.map((c) => c.sampled_at).filter(Boolean).sort()[0]; // 最早的一筆採樣
    const src = !ga.length ? '' : at ? `，${hms(Date.parse(at))} 起的採樣` : '，目前沒有採樣，只列設備清冊';
    const hosts = D.machines.filter((m) => m.place === p && m.kind === '實體機').length;
    return `<section class="site"><header><h3>${esc(p)}</h3><p>${list.length} 張 GPU，${mem}，${hosts} 台實體機${src}</p></header><ul class="tiles">${list.map(tile).join('')}</ul></section>`;
  }).join(''));

  // ---------- 首頁：值得注意
  {
    const items = [];
    const g = (v) => `<b>${esc(v)}</b>`;
    if (!busy.length) items.push(['', '目前沒有 GPU 在運算（使用率都低於 20%）。']);
    busy.forEach((c, i) => items.push(['run', `運算中：${esc(c.machine)}（${esc(c.place)}，${esc(short(c.model))}）${rate(c)} ${g(c.util_pct)}%，${c.unified_gb ? '' : `已用顯存 ${g(num(c.vram_used_gib, 1))} / ${g(num(c.vram_total_gib, 1))} GiB，`}功耗 ${g(num(c.power_w))} W。`
      + (i === busy.length - 1 ? '其餘有即時資料的卡都沒有在運算。' : '')]));
    cards.filter(isHeld).forEach((c) => items.push(['warn', `顯存被佔住：${esc(c.machine)}（${esc(c.place)}）已用顯存 ${g(c.vram_used_pct)}%，但${isGa(c) ? '來源判斷沒有在運算' : `使用率只有 ${g(c.util_pct)}%`}，可能有閒置的程式沒有釋放顯存。`]));
    const dark = cards.filter((c) => c.status !== '即時');
    if (dark.length) {
      const noGpu = D.machines.filter((m) => !m.gpu && m.kind === '實體機' && m.status !== '即時監控');
      items.push(['', `沒有即時 GPU 資料的卡有 ${g(dark.length)} 張：` + dark.map((c) => `${esc(c.machine)}（${esc(short(c.model))}，${esc(c.status)}）`).join('、') + '。'
        + (noGpu.length ? `另外 ${noGpu.map((m) => esc(m.machine)).join('、')} 也還沒接上完整監控。` : '')]);
    }
    D.clusters.forEach((c) => c.services.filter((s) => /^待辦/.test(s)).forEach((s) => items.push(['warn', `基礎設施頁標註的待辦（${esc(c.name)}）：${esc(s.replace(/^待辦\s*·\s*/, ''))}。`])));
    items.push(['', `基礎設施的盤點日期是 ${g(ymd(I.updated_at))}，${infraAge() > 0 ? `比算力監控早 ${g(infraAge())} 天` : '和算力監控同一天'}。兩邊統計範圍不同，數字不能直接相比（例如 GPU ${g(F.gpus_total)} 張對 ${g(I.gpus)} 張），引用時要說明用的是哪一邊。`]);
    set('#notes', items.map(([cls, html]) => `<li class="${cls}">${html}</li>`).join(''));
  }

  // ---------- 首頁：GPU 型號
  {
    const by = new Map();
    for (const c of cards) {
      if (!by.has(c.model)) by.set(c.model, {model: c.model, vram: Number(c.vram_gb) || 0, uni: c.unified_gb, n: 0, busy: 0, places: {}});
      const r = by.get(c.model);
      r.n += 1;
      if (isBusy(c)) r.busy += 1;
      r.places[c.place] = (r.places[c.place] || 0) + 1;
    }
    const rows = [...by.values()].sort((a, b) => b.vram - a.vram || b.n - a.n);
    const max = Math.max(...rows.map((r) => r.n));
    set('#models', rows.map((r) => {
      const where = Object.entries(r.places).sort((a, b) => pIdx(a[0]) - pIdx(b[0])).map(([p, k]) => `${p} ${k}`).join('、');
      const w = (k) => (k / max) * 100;
      return `<div class="mrow"><div class="ml"><b>${esc(short(r.model))}</b><span>${r.uni ? `${num(r.uni)} GB 統一記憶體` : `${r.vram} GB`}</span></div>`
        + `<div class="mb"><div>${r.busy ? `<i class="b" style="width:${w(r.busy)}%"></i>` : ''}${r.n > r.busy ? `<i style="width:${w(r.n - r.busy)}%"></i>` : ''}</div>`
        + `<span>${r.n} 張${r.busy ? `，${r.busy} 張運算中` : ''}</span></div><p>${esc(where)}</p></div>`;
    }).join(''));
  }

  // ---------- 首頁：叢集小卡
  {
    const good = D.clusters.filter((c) => c.good).length;
    $('#cl-title').textContent = good === D.clusters.length
      ? `${D.clusters.length} 個機房叢集都正常`
      : `${D.clusters.length} 個機房叢集，${D.clusters.length - good} 個要注意`;
    set('#cl-mini', D.clusters.map((c) => `<a class="cl" href="#cluster-${esc(c.id)}"><b>${esc(c.name)}</b><span class="chip ${c.good ? '' : 'warn'}">${esc(c.status)}</span>`
      + `<dl>${c.quick.slice(0, 3).map((q) => `<div><dt>${esc(q.label)}</dt><dd>${esc(q.value)}</dd></div>`).join('')}</dl><svg viewBox="0 0 20 20" aria-hidden="true"><path d="M7 4l6 6-6 6" fill="none" stroke="currentColor" stroke-width="2"/></svg></a>`).join(''));
  }
};

// ---------- 每張 GPU
const chip = (s) => {
  const cls = s === '即時' || s === '即時監控' ? '' : s === '遙測異常' || s === '離線' ? 'bad' : 'off';
  return `<span class="chip ${cls}">${esc(s)}</span>`;
};
const drawGpus = (place) => {
  const list = cards.filter((c) => !place || c.place === place)
    .sort((a, b) => isBusy(b) - isBusy(a) || (b.util_pct ?? -1) - (a.util_pct ?? -1) || (b.vram_used_pct ?? -1) - (a.vram_used_pct ?? -1) || (b.vram_gb || 0) - (a.vram_gb || 0));
  $('#gpu-count').textContent = `${list.length} 張，運算中 ${list.filter(isBusy).length} 張`;
  set('#gpu-rows', list.map((c) => {
    const st = isBusy(c) ? '<span class="chip busy">運算中</span>' : chip(c.status);
    const util = c.util_pct == null ? '—' : `${c.util_pct}<span class="util"><i style="width:${Math.min(100, c.util_pct)}%"></i></span>`;
    return `<tr><td><b>${esc(c.machine)}</b></td><td>${esc(c.place)}</td><td>${esc(short(c.model))}</td><td class="num"${c.unified_gb ? ' data-l="統一記憶體 GB"' : ''}>${c.unified_gb ? `<span class="uni">統一</span> ${num(c.unified_gb)}` : num(c.vram_gb)}</td><td class="st">${st}</td>`
      + `<td class="num${isBusy(c) ? ' hot' : ''}"${isGa(c) ? ' data-l="占用率 %"' : ''}>${util}</td><td class="num">${c.vram_used_gib == null ? '—' : `${num(c.vram_used_gib, 1)} / ${num(c.vram_total_gib, 1)}`}</td>`
      + `<td class="num${isHeld(c) ? ' warm' : ''}">${num(c.vram_used_pct)}</td><td class="num">${num(c.temp_c)}</td><td class="num">${num(c.power_w)}</td>`
      + `<td class="memo">${isGa(c) && c.util_pct != null ? `占用率${c.sampled_at ? `，${hms(Date.parse(c.sampled_at))} 採樣` : ''}` : c.passthrough ? '直通 VM' : ''}</td></tr>`;
  }).join(''));
};

// ---------- 監控端點
const drawMachines = (place) => {
  const list = D.machines.filter((m) => !place || m.place === place)
    .sort((a, b) => pIdx(a.place) - pIdx(b.place) || (a.kind === b.kind ? 0 : a.kind === 'VM' ? 1 : -1) || byName(a.machine, b.machine));
  const phys = list.filter((m) => m.kind === '實體機').length;
  $('#m-count').textContent = `${list.length} 個端點：實體機 ${phys} 台、VM ${list.length - phys} 台`;
  set('#m-rows', list.map((m) => `<tr><td><b>${esc(m.machine)}</b></td><td>${esc(m.place)}</td><td>${esc(m.kind)}</td><td>${esc(m.gpu) || '—'}</td>`
    + `<td class="num">${num(m.ram_gib)}</td><td class="num"${isGa(m) ? ' data-l="CPU 占用率 %"' : ''}>${num(m.cpu_pct, m.cpu_pct == null ? 0 : 1)}</td><td class="st">${chip(m.status)}</td></tr>`).join(''));
};

// ---------- 篩選按鈕（換資料後保留選到的地點）
const picked = {gpu: '', m: ''};
const filter = (sel, key, draw) => {
  const box = $(sel);
  box.addEventListener('click', (ev) => {
    const b = ev.target.closest('button');
    if (!b) return;
    box.querySelectorAll('button').forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
    picked[key] = b.dataset.p;
    draw(picked[key]);
  });
};
filter('#gpu-filter', 'gpu', drawGpus);
filter('#m-filter', 'm', drawMachines);

// ---------- 機房叢集
const drawClusters = () => {
  $('#infra-age').textContent = infraAge() > 0 ? `${infraAge()} 天前` : '今天';
  $('#infra-checked').textContent = tpe(infraChecked);
  const f = (v, unit, label, sub) => `<div><b>${v}<small>${unit}</small></b><span>${label}</span><em>${esc(sub)}</em></div>`;
  set('#infra-figs', [
    f(num(I.physical_nodes), '個', '實體節點', I.note_nodes),
    f(num(I.cpu_threads), '條', 'CPU 執行緒', '機房實體節點合計'),
    f(num(I.memory_gb), 'GB', '記憶體', '機房實體節點合計'),
    f(num(I.gpus), '張', '可排程 GPU', I.note_gpus),
    f(num(I.ceph_tib, Number.isInteger(I.ceph_tib) ? 0 : 1), 'TiB', 'Ceph 儲存', I.note_ceph),
    f(`${num(I.vms_running)}<small>/ ${num(I.vms_total)}</small>`, '台', '虛擬機運行中', '運行中／總數'),
    f(num(I.platforms), '個', '虛擬化平台', I.note_platforms),
  ].join(''));

  const table = (title, head, rows) => rows.length
    ? `<p class="sub">${title}</p><div><table><thead><tr>${head.map((h) => `<th>${h}</th>`).join('')}</tr></thead><tbody>${rows.join('')}</tbody></table></div>`
    : '';
  set('#cluster-cards', D.clusters.map((c) => {
    const quick = c.quick.length ? `<dl class="quick">${c.quick.map((q) => `<div><dt>${esc(q.label)}</dt><dd>${esc(q.value)}</dd></div>`).join('')}</dl>` : '';
    const meters = c.meters.map((m) => `<div class="meter"><div><span>${esc(m.label)}</span><b>${esc(m.value)}</b></div><p><i style="width:${Math.max(0, Math.min(100, Number(m.pct) || 0))}%"></i></p></div>`).join('');
    const nodes = table('節點', ['節點', '角色', 'CPU', '記憶體', 'GPU'], c.nodes.map((n) =>
      `<tr><td><b>${esc(n.node)}</b>${n.up ? '' : ' <span class="chip bad">離線</span>'}</td><td class="w${n.role ? '' : ' none'}">${esc(n.role) || '—'}</td><td>${esc(n.cpu) || '—'}</td><td>${esc(n.ram) || '—'}</td><td class="${n.gpu ? '' : 'none'}">${esc(n.gpu) || '—'}</td></tr>`));
    const vms = table('虛擬機', ['名稱', '用途', '所在節點', '狀態'], c.vms.map((v) =>
      `<tr><td><b>${esc(v.vm)}</b></td><td class="w">${esc(v.use)}</td><td>${esc(v.host)}</td><td><span class="chip ${v.running ? '' : 'off'}">${v.running ? '運行中' : '已停止'}</span></td></tr>`));
    const svcs = c.services.length ? `<p class="sub">服務</p><ul class="svc">${c.services.map((s) => `<li class="${/^待辦/.test(s) ? 'todo' : ''}">${esc(s)}</li>`).join('')}</ul>` : '';
    return `<article class="card" id="cluster-${esc(c.id)}"><div class="top"><h3>${esc(c.name)}${c.subtitle ? ` <small>${esc(c.subtitle)}</small>` : ''}</h3><span class="chip ${c.good ? '' : 'warn'}">${esc(c.status)}</span></div>`
      + `<p class="stackline">${esc(c.stack)}</p>${quick}<div class="split"><div>${nodes}${vms ? svcs : ''}</div><div>${meters}${vms || svcs}</div></div></article>`;
  }).join(''));
};

// ---------- 換上一份資料並重畫
const use = (data, checked = data.fleet.updated_at) => {
  infraChecked = checked;
  D = data; F = D.fleet; I = D.infra; cards = D.cards;
  busy = cards.filter(isBusy);
  drawOverview();
  drawGpus(picked.gpu);
  drawMachines(picked.m);
  drawClusters();
  drawFresh();
};

// ---------- 換頁
const route = (scroll) => {
  const h = location.hash.slice(1);
  const target = h.startsWith('cluster-') ? h : ''; // 首頁叢集一覽直接連到該叢集
  const v = target ? 'clusters' : VIEWS.includes(h) ? h : 'overview';
  document.querySelectorAll('main > section').forEach((s) => { s.hidden = s.dataset.view !== v; });
  document.querySelectorAll('.nav nav a').forEach((a) => {
    if (a.getAttribute('href') === '#' + v) a.setAttribute('aria-current', 'page');
    else a.removeAttribute('aria-current');
  });
  const el = target && document.getElementById(target);
  if (el) el.scrollIntoView();
  else if (scroll) window.scrollTo(0, 0);
};
addEventListener('hashchange', () => route(true));

// ---------- 自動更新：先直接讀實驗室 API，讀不到就用 GitHub 定期重建的 data.js
const useNewer = (data, checked) => { if (Date.parse(data.fleet.updated_at) > Date.parse(F.updated_at)) use(data, checked); };
const api = async (name) => {
  const r = await fetch(`${LAB}/api/${name}`, {cache: 'no-store', credentials: 'omit', signal: AbortSignal.timeout(10e3)});
  if (!r.ok) throw new Error(`${name} ${r.status}`);
  return r.json();
};
let rawInfra = null, infraAt = 0, fails = 0;
const readLive = async () => {
  const infraDue = !rawInfra || Date.now() - infraAt >= INFRA_MS;
  const [g, c] = await Promise.all([api('gpus'), infraDue ? api('cluster-status') : rawInfra]);
  const data = buildHPC(g, c);
  if (infraDue) { rawInfra = c; infraAt = Date.now(); }
  liveAt = Date.now();
  useNewer(data, infraAt);
};
const readSnapshot = async () => {
  const r = await fetch('data.js', {cache: 'no-cache'});
  if (!r.ok) return;
  const t = await r.text();
  useNewer(JSON.parse(t.slice(t.indexOf('{'), t.lastIndexOf('}') + 1))); // CDN 各節點可能不同步，只接受比較新的
};

let nextLive = 0, nextSnap = 0, checking = false; // 開頁時的 data.js 可能來自瀏覽器快取，所以馬上檢查一次
const tick = async () => {
  if (checking || document.hidden) return;
  checking = true;
  if (Date.now() >= nextLive) {
    try {
      await readLive();
      fails = 0;
      nextLive = Date.now() + LIVE_MS;
    } catch {
      // 曾經連上過就先密集重試，連續失敗再拉長；從沒連上（多半是伺服器未開放）就隔 5 分鐘
      fails += 1;
      nextLive = Date.now() + (liveAt ? Math.min(RETRY_MS, LIVE_MS * 2 ** (fails - 1)) : RETRY_MS);
    }
  }
  if (!isLive() && Date.now() >= nextSnap) {
    nextSnap = Date.now() + SNAP_MS;
    try { await readSnapshot(); } catch { /* 斷線：保留現有資料，下次再試 */ }
  }
  checking = false;
  drawFresh();
};
// 頁面在背景時暫停，切回來馬上補一次
setInterval(tick, 1e3);
document.addEventListener('visibilitychange', tick);

use(window.HPC);
route(false);
tick();
}
