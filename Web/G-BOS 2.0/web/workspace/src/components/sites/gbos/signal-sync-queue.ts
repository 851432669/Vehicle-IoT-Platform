type Attempt = { retryAfterMs: number } | void;

/** Round-robin between vehicles while keeping each vehicle's cursor sequential. */
export async function runSignalQueue<T>(
  units: T[],
  vehicleKey: (unit: T) => string,
  run: (unit: T, retry: boolean) => Promise<Attempt>,
  options: { concurrency: number; signal: AbortSignal; onBackoff: (limit: number) => void },
) {
  const byVehicle = new Map<string, { units: T[]; index: number; retry: boolean }>();
  for (const unit of units) {
    const key = vehicleKey(unit);
    if (!byVehicle.has(key)) byVehicle.set(key, { units: [], index: 0, retry: false });
    byVehicle.get(key)!.units.push(unit);
  }
  const ready = [...byVehicle.values()];
  const active = new Set<Promise<void>>();
  let next = 0, limit = options.concurrency, pauseUntil = 0;
  let failure: { error: unknown } | undefined;
  const { signal, onBackoff } = options;

  while (active.size || (!failure && !signal.aborted && next < ready.length)) {
    if (!failure && !signal.aborted && next < ready.length && Date.now() >= pauseUntil) {
      while (active.size < limit && next < ready.length) {
        const lane = ready[next++];
        const job = run(lane.units[lane.index], lane.retry).then(result => {
          if (result && !lane.retry) {
            lane.retry = true;
            pauseUntil = Math.max(pauseUntil, Date.now() + Math.max(1000, result.retryAfterMs));
            if (limit > 3) {
              limit = 3;
              onBackoff(limit);
            }
          } else {
            lane.index++;
            lane.retry = false;
          }
          if (lane.index < lane.units.length) ready.push(lane);
        }).catch(error => { failure ??= { error }; }).finally(() => active.delete(job));
        active.add(job);
      }
    }
    if (active.size) await Promise.race(active);
    else if (!failure && !signal.aborted && next < ready.length) {
      await new Promise<void>(resolve => {
        const done = () => {
          clearTimeout(timer);
          signal.removeEventListener("abort", done);
          resolve();
        };
        const timer = setTimeout(done, Math.max(0, pauseUntil - Date.now()));
        signal.addEventListener("abort", done, { once: true });
      });
    }
  }
  if (failure) throw failure.error;
  signal.throwIfAborted();
}
