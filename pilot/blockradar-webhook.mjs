const events = new Set(["signed.success", "signed.failed"]);
const idPattern = /^[a-z0-9-]{1,80}$/i;
const signaturePattern = /^[a-f0-9]{128}$/i;
const maxBytes = 65536;
const encoder = new TextEncoder();
const decoder = new TextDecoder("utf-8", { fatal: true });

async function readPayload(request) {
  const reader = request.body?.getReader();
  if (!reader) return null;
  const buffer = new Uint8Array(maxBytes);
  let length = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) return buffer.subarray(0, length);
    if (length + value.byteLength > buffer.length) {
      await reader.cancel();
      return null;
    }
    buffer.set(value, length);
    length += value.byteLength;
  }
}

export async function receiveBlockradarEvent(request, env) {
  if (!env.BLOCKRADAR_TESTNET_KEY || !env.BLOCKRADAR_TESTNET_WALLET) return 503;
  const signature = request.headers.get("x-blockradar-signature");
  if (!signaturePattern.test(signature || "")) return 401;
  const payload = await readPayload(request);
  if (!payload) return 413;
  const bytes = Uint8Array.from(signature.match(/../g), value => Number.parseInt(value, 16));
  const key = await crypto.subtle.importKey("raw", encoder.encode(env.BLOCKRADAR_TESTNET_KEY), { name: "HMAC", hash: "SHA-512" }, false, ["verify"]);
  if (!await crypto.subtle.verify("HMAC", key, bytes, payload)) return 401;

  let event;
  try { event = JSON.parse(decoder.decode(payload)); }
  catch { return 400; }

  const data = event?.data;
  if (!events.has(event?.event) || data?.wallet?.id !== env.BLOCKRADAR_TESTNET_WALLET
      || data.network !== "testnet" || !idPattern.test(data.id || "")) return 200;
  const reference = typeof data.reference === "string" && /^[a-f0-9]{64}$/.test(data.reference) ? data.reference : null;
  const hash = typeof data.hash === "string" && /^[a-f0-9]{64}$/i.test(data.hash) ? data.hash.toLowerCase() : null;
  await env.DB.prepare(`INSERT INTO pilot_blockradar_events (provider_id, event, reference, transaction_hash, confirmed, received_at)
    VALUES (?, ?, ?, ?, ?, ?) ON CONFLICT (provider_id, event) DO UPDATE SET
      reference = excluded.reference, transaction_hash = excluded.transaction_hash, confirmed = excluded.confirmed,
      received_at = excluded.received_at WHERE excluded.confirmed > pilot_blockradar_events.confirmed`)
    .bind(data.id, event.event, reference, hash, data.confirmed === true ? 1 : 0, new Date().toISOString()).run();
  return 200;
}
