/** A snapshot, not an estimate of time to approval. Hide a failed or empty count. */
export function useFreeReviewCount() {
  const request = useRequestFetch()
  return useAsyncData('free-review-count', async () => {
    const result = await request<{ ok: boolean; pending: number }>('/api/queue?summary=free')
      .catch(() => null)
    return result?.ok && Number.isInteger(result.pending) && result.pending > 0 ? result.pending : 0
  }, { default: () => 0 })
}
