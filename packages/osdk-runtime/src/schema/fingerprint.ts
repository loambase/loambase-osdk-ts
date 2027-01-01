export interface SchemaVerificationResult {
  matches: boolean;
  expectedFingerprint: string;
  liveFingerprint: string;
  objectCount: number;
  functionCount: number;
}

const SHA256_K = new Uint32Array([
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
  0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
  0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
  0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
  0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
  0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
  0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
  0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
]);

function rotr(value: number, bits: number): number {
  return (value >>> bits) | (value << (32 - bits));
}

/**
 * Pure-TS FIPS 180-4 SHA-256 (synchronous, zero Node-only dependencies so browser bundles stay clean).
 */
function sha256Hex(input: string): string {
  const bytes = new TextEncoder().encode(input);
  const bitLen = bytes.length * 8;
  const paddedLen = Math.ceil((bytes.length + 9) / 64) * 64;
  const buf = new Uint8Array(paddedLen);
  buf.set(bytes);
  buf[bytes.length] = 0x80;

  const view = new DataView(buf.buffer);
  const highBits = Math.floor(bitLen / 0x100000000);
  const lowBits = bitLen >>> 0;
  view.setUint32(paddedLen - 8, highBits, false);
  view.setUint32(paddedLen - 4, lowBits, false);

  let h0 = 0x6a09e667;
  let h1 = 0xbb67ae85;
  let h2 = 0x3c6ef372;
  let h3 = 0xa54ff53a;
  let h4 = 0x510e527f;
  let h5 = 0x9b05688c;
  let h6 = 0x1f83d9ab;
  let h7 = 0x5be0cd19;

  const w = new Uint32Array(64);

  for (let offset = 0; offset < paddedLen; offset += 64) {
    for (let i = 0; i < 16; i += 1) {
      w[i] = view.getUint32(offset + i * 4, false);
    }
    for (let i = 16; i < 64; i += 1) {
      const w15 = w[i - 15]!;
      const w2 = w[i - 2]!;
      const s0 = rotr(w15, 7) ^ rotr(w15, 18) ^ (w15 >>> 3);
      const s1 = rotr(w2, 17) ^ rotr(w2, 19) ^ (w2 >>> 10);
      w[i] = (w[i - 16]! + s0 + w[i - 7]! + s1) >>> 0;
    }

    let a = h0;
    let b = h1;
    let c = h2;
    let d = h3;
    let e = h4;
    let f = h5;
    let g = h6;
    let h = h7;

    for (let i = 0; i < 64; i += 1) {
      const S1 = rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25);
      const ch = (e & f) ^ (~e & g);
      const temp1 = (h + S1 + ch + SHA256_K[i]! + w[i]!) >>> 0;
      const S0 = rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22);
      const maj = (a & b) ^ (a & c) ^ (b & c);
      const temp2 = (S0 + maj) >>> 0;

      h = g;
      g = f;
      f = e;
      e = (d + temp1) >>> 0;
      d = c;
      c = b;
      b = a;
      a = (temp1 + temp2) >>> 0;
    }

    h0 = (h0 + a) >>> 0;
    h1 = (h1 + b) >>> 0;
    h2 = (h2 + c) >>> 0;
    h3 = (h3 + d) >>> 0;
    h4 = (h4 + e) >>> 0;
    h5 = (h5 + f) >>> 0;
    h6 = (h6 + g) >>> 0;
    h7 = (h7 + h) >>> 0;
  }

  return [h0, h1, h2, h3, h4, h5, h6, h7]
    .map((n) => (n >>> 0).toString(16).padStart(8, '0'))
    .join('');
}

function extractRawArrays(schemaJson: unknown): {
  objectTypes: Array<Record<string, unknown>>;
  functions: Array<Record<string, unknown>>;
} {
  if (Array.isArray(schemaJson)) {
    return {
      objectTypes: schemaJson.filter(
        (item): item is Record<string, unknown> => Boolean(item && typeof item === 'object'),
      ),
      functions: [],
    };
  }
  if (!schemaJson || typeof schemaJson !== 'object') {
    return { objectTypes: [], functions: [] };
  }
  const rec = schemaJson as Record<string, unknown>;
  const rawObjects = Array.isArray(rec.objectTypes)
    ? rec.objectTypes
    : Array.isArray(rec.objects)
      ? rec.objects
      : Array.isArray(rec.records)
        ? rec.records
        : Array.isArray(rec.data)
          ? rec.data
          : [];
  const rawFunctions = Array.isArray(rec.functions) ? rec.functions : [];
  return {
    objectTypes: rawObjects.filter(
      (item): item is Record<string, unknown> => Boolean(item && typeof item === 'object'),
    ),
    functions: rawFunctions.filter(
      (item): item is Record<string, unknown> => Boolean(item && typeof item === 'object'),
    ),
  };
}

/**
 * Computes the deterministic 12-char lowercase hex SHA-256 schema fingerprint matching
 * the canonical OSDK `computeSchemaFingerprint` algorithm bit-for-bit.
 */
export function computeSchemaFingerprintFromRaw(schemaJson: unknown): string {
  const { objectTypes, functions: rawFunctions } = extractRawArrays(schemaJson);

  const objects = objectTypes
    .map((ot) => {
      const name = String(ot.name ?? ot.objectName ?? ot.apiName ?? ot.id ?? '').trim();
      const rawProps = Array.isArray(ot.properties)
        ? (ot.properties as Array<Record<string, unknown>>)
        : [];
      let pk = String(ot.primaryKeyProperty ?? ot.primaryKey ?? '').trim();
      if (!pk) {
        const pkProp = rawProps.find((p) => p && (p.primaryKey === true || p.isPrimaryKey === true));
        if (pkProp) {
          pk = String(pkProp.propertyApiName ?? pkProp.apiName ?? '').trim();
        }
      }

      const props = rawProps
        .map((p) => {
          const apiName = String(p.propertyApiName ?? p.apiName ?? '').trim();
          const dt = String(p.dataType ?? 'STRING').trim().toUpperCase();
          const vt = String(p.valueTypeRef ?? p.valueTypeName ?? '').trim();
          const writable =
            p.writable === false || String(p.propertyKind ?? '').toUpperCase() === 'DERIVED'
              ? 'ro'
              : 'rw';
          return `${apiName}:${dt}:${vt}:${writable}`;
        })
        .filter(Boolean)
        .sort();

      const rawLinks = Array.isArray(ot.links)
        ? (ot.links as Array<Record<string, unknown>>)
        : [];
      const links = rawLinks
        .map((l) => {
          const linkName = String(l.linkName ?? l.apiName ?? '').trim();
          const target = String(l.targetObjectName ?? l.relatedObjectName ?? '').trim();
          return `${linkName}->${target}`;
        })
        .filter(Boolean)
        .sort();

      const rawMetrics = Array.isArray(ot.metrics)
        ? (ot.metrics as Array<Record<string, unknown>>)
        : [];
      const metrics = rawMetrics
        .map((m) => {
          const mName = String(m.metricApiName ?? m.apiName ?? '').trim();
          const mType = String(m.metricType ?? 'BASE').trim().toUpperCase();
          return `${mName}:${mType}`;
        })
        .filter(Boolean)
        .sort();

      const rawActions = Array.isArray(ot.actions)
        ? (ot.actions as Array<Record<string, unknown>>)
        : [];
      const actions = rawActions
        .map((a) => {
          const aName = String(a.apiName ?? a.name ?? '').trim();
          const binding = String(a.bindingType ?? a.bindingMode ?? 'SINGLE_INSTANCE')
            .trim()
            .toUpperCase();
          return `${aName}:${binding}`;
        })
        .filter(Boolean)
        .sort();

      return { name, pk, props, links, metrics, actions };
    })
    .filter((o) => o.name)
    .sort((a, b) => a.name.localeCompare(b.name));

  const functions = rawFunctions
    .map((f) => {
      const apiName = String(f.apiName ?? f.name ?? '').trim();
      const scope = String(f.scopeType ?? 'GLOBAL').trim().toUpperCase();
      const target = String(f.targetObjectName ?? '').trim();
      return `${apiName}:${scope}:${target}`;
    })
    .filter(Boolean)
    .sort();

  const canonical = JSON.stringify({ objects, functions });
  return sha256Hex(canonical).slice(0, 12);
}
