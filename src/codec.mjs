export const MAX_INPUT = 256 * 1024;
export const MAX_ARCHIVE = MAX_INPUT + 530;
const FIXED_HEADER = 18;
const MAGIC = [75, 82, 80, 49]; // KRP1
const alphabet = 256;
const crcTable = Uint32Array.from({ length: alphabet }, (_, value) => {
  for (let i = 0; i < 8; i++) value = (value >>> 1) ^ (value & 1 ? 0xedb88320 : 0);
  return value;
});

export function crc32(bytes) {
  let value = 0xffffffff;
  for (const byte of bytes) value = (value >>> 8) ^ crcTable[(value ^ byte) & 0xff];
  return (value ^ 0xffffffff) >>> 0;
}

function countsOf(bytes) {
  const counts = new Uint32Array(alphabet);
  for (const byte of bytes) counts[byte]++;
  return counts;
}

function huffmanLengths(counts) {
  const queue = [];
  for (const [symbol, weight] of counts.entries()) {
    if (weight) queue.push({ weight, min: symbol, symbol });
  }
  while (queue.length > 1) {
    queue.sort((a, b) => a.weight - b.weight || a.min - b.min);
    const [left, right] = queue.splice(0, 2);
    queue.push({ weight: left.weight + right.weight, min: Math.min(left.min, right.min), left, right });
  }

  const lengths = [];
  function walk(node, depth) {
    if (node.symbol !== undefined) lengths.push({ symbol: node.symbol, length: Math.max(1, depth) });
    else {
      walk(node.left, depth + 1);
      walk(node.right, depth + 1);
    }
  }
  walk(queue[0], 0);
  return lengths;
}

function canonicalCodes(lengths) {
  const ordered = [...lengths].sort((a, b) => a.length - b.length || a.symbol - b.symbol);
  if (ordered.length === 1 && ordered[0].length !== 1) throw new Error('Panjang kode satu simbol harus satu bit.');
  if (ordered.some(entry => entry.length < 1 || entry.length >= alphabet)) {
    throw new Error('Panjang kode tidak valid.');
  }

  let next = 0n;
  let lastLength = 0;
  for (const entry of ordered) {
    next <<= BigInt(entry.length - lastLength);
    if (next >= 1n << BigInt(entry.length)) throw new Error('Tabel kode bertabrakan.');
    entry.code = next.toString(2).padStart(entry.length, '0');
    next++;
    lastLength = entry.length;
  }
  if (ordered.length > 1 && next !== 1n << BigInt(lastLength)) throw new Error('Tabel kode tidak lengkap.');
  return ordered;
}

function details(bytes, archive, entries, payloadBits, checksum) {
  const counts = countsOf(bytes);
  return {
    archive, bytes, payloadBits, checksum,
    headerBytes: FIXED_HEADER + 2 * entries.length,
    symbols: entries.map(entry => ({ ...entry, count: counts[entry.symbol] }))
      .sort((a, b) => b.count - a.count || a.symbol - b.symbol),
  };
}

export function encode(bytes) {
  if (!(bytes instanceof Uint8Array) || !bytes.length || bytes.length > MAX_INPUT) {
    throw new Error('Masukan harus berisi 1–262.144 byte.');
  }

  const counts = countsOf(bytes);
  const entries = canonicalCodes(huffmanLengths(counts));
  const codes = [];
  let payloadBits = 0;
  for (const { symbol, code, length } of entries) {
    codes[symbol] = code;
    payloadBits += counts[symbol] * length;
  }
  const start = FIXED_HEADER + entries.length * 2;
  const archive = new Uint8Array(start + Math.ceil(payloadBits / 8));
  archive.set(MAGIC);
  const header = new DataView(archive.buffer);
  header.setUint32(4, bytes.length);
  header.setUint32(8, payloadBits);
  const checksum = crc32(bytes);
  header.setUint32(12, checksum);
  header.setUint16(16, entries.length);
  for (const [i, entry] of [...entries].sort((a, b) => a.symbol - b.symbol).entries()) {
    archive[FIXED_HEADER + 2 * i] = entry.symbol;
    archive[FIXED_HEADER + 2 * i + 1] = entry.length;
  }

  let cursor = 0;
  for (const symbol of bytes) {
    for (const bit of codes[symbol]) {
      if (bit === '1') archive[start + (cursor >>> 3)] |= 128 >>> (cursor & 7);
      cursor++;
    }
  }
  return details(bytes, archive, entries, payloadBits, checksum);
}

function decodeTree(entries) {
  const root = [];
  for (const { symbol, code } of entries) {
    let node = root;
    for (let i = 0; i < code.length; i++) {
      const bit = Number(code[i]);
      if (i === code.length - 1) node[bit] = symbol;
      else {
        node[bit] ??= [];
        node = node[bit];
      }
    }
  }
  return root;
}

export function decode(archive) {
  if (!(archive instanceof Uint8Array) || archive.length < FIXED_HEADER || archive.length > MAX_ARCHIVE ||
      MAGIC.some((byte, index) => archive[index] !== byte)) throw new Error('Format atau ukuran arsip KRP1 tidak valid.');
  const header = new DataView(archive.buffer, archive.byteOffset, archive.byteLength);
  const rawLength = header.getUint32(4);
  const payloadBits = header.getUint32(8);
  const checksum = header.getUint32(12);
  const count = header.getUint16(16);
  if (!rawLength || rawLength > MAX_INPUT || !count || count > alphabet || count > rawLength ||
      payloadBits < rawLength || payloadBits > rawLength * 8) {
    throw new Error('Ukuran asli, jumlah simbol, atau jumlah bit tidak valid.');
  }
  const start = FIXED_HEADER + 2 * count;
  if (archive.length !== start + Math.ceil(payloadBits / 8)) throw new Error('Panjang arsip tidak cocok dengan header.');
  const unused = (8 - payloadBits % 8) % 8;
  if (archive.at(-1) & ((1 << unused) - 1)) throw new Error('Padding bit harus nol.');

  const lengths = [];
  let previous = -1;
  for (let i = 0; i < count; i++) {
    const k = FIXED_HEADER + i * 2;
    const symbol = archive[k];
    if (symbol <= previous) throw new Error('Tabel simbol harus unik dan berurutan.');
    previous = symbol;
    lengths.push({ symbol, length: archive[k + 1] });
  }
  const entries = canonicalCodes(lengths);
  const root = decodeTree(entries);
  const bytes = new Uint8Array(rawLength);
  let node = root;
  let written = 0;
  for (let offset = 0; offset < payloadBits; offset++) {
    const bit = (archive[start + (offset >>> 3)] >>> (7 - (offset & 7))) & 1;
    node = node[bit];
    if (node === undefined) throw new Error('Jalur kode bit tidak dikenal.');
    if (typeof node === 'number') {
      if (written === rawLength) throw new Error('Jumlah byte hasil melebihi header.');
      bytes[written++] = node;
      node = root;
    }
  }
  if (node !== root || written !== rawLength) throw new Error('Payload berhenti di tengah kode atau hasil kurang lengkap.');
  if (crc32(bytes) !== checksum) throw new Error('CRC32 tidak cocok. Arsip rusak.');
  return details(bytes, archive, entries, payloadBits, checksum);
}
