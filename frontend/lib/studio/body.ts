/**
 * Read a JSON request body without trusting Content-Length: the stream is counted as it arrives and abandoned the moment
 * it passes the limit, so a client that omits or lies about the length cannot make the server buffer a large body.
 * Returns undefined when the body is too large, empty, or not JSON.
 */
export async function readBoundedJson(request: Request, limit: number): Promise<unknown | undefined> {
  const declared = Number(request.headers.get("content-length"));
  if (Number.isFinite(declared) && declared > limit) return undefined;
  const reader = request.body?.getReader();
  if (!reader) return undefined;
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > limit) {
      await reader.cancel().catch(() => undefined);
      return undefined;
    }
    chunks.push(value);
  }
  try {
    return JSON.parse(new TextDecoder().decode(Buffer.concat(chunks)));
  } catch {
    return undefined;
  }
}
