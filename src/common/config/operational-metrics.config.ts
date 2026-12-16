import { createHistogram, monitorEventLoopDelay } from 'node:perf_hooks';

const requests: Record<number, number> = {};
const latency = createHistogram();

export function observeHttp(status: number, durationMs: number) {
  requests[status] = (requests[status] ?? 0) + 1;
  latency.record(Math.max(1, Math.round(durationMs * 1000)));
}

export function startOperationalMetrics() {
  let cpu = process.cpuUsage();
  const loop = monitorEventLoopDelay({ resolution: 20 });
  loop.enable();
  const timer = setInterval(() => {
    const usage = process.cpuUsage(cpu);
    cpu = process.cpuUsage();
    const { rss, heapUsed } = process.memoryUsage();
    const percentiles = latency.count ? [50, 95, 99].map(p => latency.percentile(p) / 1000) : [];
    console.log(JSON.stringify({
      timestamp: new Date().toISOString(), severity: 'info', event: 'operational_metrics',
      intervalSeconds: 60, requests, latencyMs: { p50: percentiles[0], p95: percentiles[1], p99: percentiles[2] },
      cpuMs: (usage.user + usage.system) / 1000, rssBytes: rss, heapUsedBytes: heapUsed,
      eventLoopP95Ms: loop.percentile(95) / 1e6,
    }));
    for (const status of Object.keys(requests)) delete requests[Number(status)];
    latency.reset();
    loop.reset();
  }, 60_000);
  timer.unref();
}
