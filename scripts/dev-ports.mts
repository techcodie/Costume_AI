/**
 * Host ports published by our containers, from `docker ps --format {{.Ports}}`.
 *
 * Parsed rather than substring-matched, because Docker COLLAPSES CONTIGUOUS
 * PORTS INTO A RANGE:
 *
 *     0.0.0.0:9000-9001->9000-9001/tcp, [::]:9000-9001->9000-9001/tcp
 *
 * A regex looking for `9000->` finds nothing there, so our own MinIO reported
 * as a foreign process holding the port — the preflight refused to start the
 * stack because the stack was already running. Found by running it.
 *
 * Only the PUBLISHED (left) side counts: a container mapped 5433->5432 holds
 * 5433 on the host and nothing on 5432.
 */
export function publishedPorts(dockerPorts: string): Set<number> {
  const ports = new Set<number>();
  for (const mapping of dockerPorts.split(',')) {
    const host = /:(\d+)(?:-(\d+))?->/.exec(mapping.trim());
    if (host === null) continue;
    const from = Number(host[1]);
    const to = host[2] === undefined ? from : Number(host[2]);
    for (let p = from; p <= to; p += 1) ports.add(p);
  }
  return ports;
}
