import type { Metric } from '~~/shared/utils/metrics'

export function recordMetric(kind: Metric, segment: string) {
  if (!import.meta.client || navigator.webdriver) return
  void fetch('/api/metrics', {
    method: 'POST', keepalive: true, credentials: 'omit', referrerPolicy: 'no-referrer',
    headers: { 'content-type': 'application/json', 'x-dirtool-metric': '1' },
    body: JSON.stringify({ kind, segment }),
  }).catch(() => { /* Analytics never blocks a launch or a payment. */ })
}
