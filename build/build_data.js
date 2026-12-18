// 把兩個 API 的 JSON 轉成網站用的 data.js（window.HPC）。轉換規則在 ../transform.js。
// 用法：node build/build_data.js <api-gpus.json> <api-cluster-status.json> <data.js>
const fs = require('fs');
require('../transform.js');

const [gpus, infra, out] = process.argv.slice(2);
const read = (p) => JSON.parse(fs.readFileSync(p, 'utf8'));
const data = globalThis.buildHPC(read(gpus), read(infra));
fs.writeFileSync(out, `// 由 build/build_data.js 產生，請勿手改\nwindow.HPC = ${JSON.stringify(data)};\n`);
console.log(`cards ${data.cards.length} machines ${data.machines.length} clusters ${data.clusters.length} -> ${out}`);
