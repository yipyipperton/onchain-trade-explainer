function hexToBytes(hex: string): Uint8Array {
  const bytes = new Uint8Array(hex.length / 2);
  for (let i = 0; i < bytes.length; i += 1) {
    bytes[i] = Number.parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  }
  return bytes;
}

function bytesToAscii(bytes: Uint8Array): string | null {
  if (bytes.length === 0 || bytes.length > 64) return null;
  let text = "";
  for (const byte of bytes) {
    if (byte === 0) continue;
    if (byte < 32 || byte > 126) return null;
    text += String.fromCharCode(byte);
  }
  const trimmed = text.trim();
  return trimmed.length > 0 ? trimmed : null;
}

/** Decode an ABI-encoded string, or a bytes32 symbol left-padded with zeros. */
export function decodeAbiString(hex: string | null | undefined): string | null {
  if (!hex || typeof hex !== "string") return null;
  const body = hex.startsWith("0x") || hex.startsWith("0X") ? hex.slice(2) : hex;
  if (body.length === 0 || body.length % 2 !== 0 || !/^[0-9a-fA-F]+$/.test(body)) return null;

  if (body.length === 64) {
    const stripped = body.replace(/(00)+$/, "");
    return bytesToAscii(hexToBytes(stripped));
  }

  if (body.length < 128) return null;
  let offset: number;
  try {
    offset = Number(BigInt(`0x${body.slice(0, 64)}`));
  } catch {
    return null;
  }
  const lenPos = offset * 2;
  if (!Number.isInteger(offset) || lenPos + 64 > body.length) return null;
  let length: number;
  try {
    length = Number(BigInt(`0x${body.slice(lenPos, lenPos + 64)}`));
  } catch {
    return null;
  }
  if (!Number.isInteger(length) || length < 0 || length > 256) return null;
  const start = lenPos + 64;
  const data = body.slice(start, start + length * 2);
  if (data.length !== length * 2) return null;
  return bytesToAscii(hexToBytes(data));
}

export function decodeUint(hex: string | null | undefined): bigint | null {
  if (!hex || typeof hex !== "string") return null;
  const body = hex.startsWith("0x") || hex.startsWith("0X") ? hex.slice(2) : hex;
  if (!body || body.length > 64 || !/^[0-9a-fA-F]+$/.test(body)) return null;
  try {
    return BigInt(`0x${body}`);
  } catch {
    return null;
  }
}
