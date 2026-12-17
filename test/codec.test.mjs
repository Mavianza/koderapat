import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { crc32, encode, decode, MAX_INPUT, MAX_ARCHIVE } from '../src/codec.mjs';

const utf8 = text => new TextEncoder().encode(text);

test('CRC32/ISO-HDLC cocok dengan vektor uji standar', () => {
  assert.equal(crc32(utf8('123456789')), 0xcbf43926);
});

test('round trip byte UTF-8, BOM, CRLF, emoji dan huruf non-Latin', () => {
  const bytes = utf8('\uFEFFSalam, Mataram 🧪\r\n한글と日本語\r\n');
  const encoded = encode(bytes);
  assert.equal(encoded.headerBytes + Math.ceil(encoded.payloadBits / 8), encoded.archive.length);
  assert.deepEqual(decode(encoded.archive).bytes, bytes);
});

test('byte identik menghasilkan arsip deterministik saat frekuensi seri', () => {
  const b = Uint8Array.from({ length: 256 }, (_, i) => 255 - i);
  const a = encode(b);
  assert.deepEqual(a.archive, encode(b).archive);
  assert.equal(a.symbols.find(x => x.symbol === 0).code, '00000000');
  assert.equal(a.symbols.find(x => x.symbol === 255).code, '11111111');
  assert.deepEqual(decode(a.archive).bytes, b);
});

test('satu simbol menggunakan satu bit dan overhead teks pendek terlihat', () => {
  const a = encode(utf8('AAAAA'));
  assert.equal(a.payloadBits, 5);
  assert.equal(a.symbols[0].code, '0');
  assert.equal(a.archive.length, 21);
  assert.deepEqual(decode(a.archive).bytes, utf8('AAAAA'));
});

test('kompresi pada batas maksimum dan penolakan panjang di luar batas', () => {
  const b = new Uint8Array(MAX_INPUT).fill(0xd3);
  const a = encode(b);
  assert.ok(a.archive.length < MAX_ARCHIVE);
  assert.deepEqual(decode(a.archive).bytes, b);
  assert.throws(() => encode(new Uint8Array(0)), /Masukan/);
  assert.throws(() => encode(new Uint8Array(MAX_INPUT + 1)), /Masukan/);
  assert.throws(() => decode(new Uint8Array(MAX_ARCHIVE + 1)), /ukuran/);
});

test('header rusak, arsip terpotong, data tambahan, dan padding nonnol ditolak', () => {
  const { archive } = encode(utf8('AAAAA'));
  assert.throws(() => decode(archive.slice(0, -1)), /Panjang arsip/);
  const extended = new Uint8Array(archive.length + 1);
  extended.set(archive);
  assert.throws(() => decode(extended), /Panjang arsip/);
  const padded = archive.slice();
  padded[padded.length - 1] |= 1;
  assert.throws(() => decode(padded), /Padding/);
  const invalid = archive.slice();
  invalid[4] = 0xff;
  assert.throws(() => decode(invalid), /Ukuran asli/);
});

test('CRC menolak isi berubah meskipun jumlah byte masih benar', () => {
  const { archive } = encode(utf8('ABABABAB'));
  archive[archive.length - 1] ^= 128;
  assert.throws(() => decode(archive), /CRC32/);
});

test('tabel simbol duplikat dan kode yang tidak lengkap ditolak', () => {
  const original = encode(utf8('ABABABAB')).archive;
  const duplicate = original.slice();
  duplicate[20] = duplicate[18];
  assert.throws(() => decode(duplicate), /unik/);
  const badCodes = original.slice();
  badCodes[19] = 2;
  badCodes[21] = 2;
  assert.throws(() => decode(badCodes), /tidak lengkap/);
});

test('decoder mendukung input Uint8Array dengan byteOffset', () => {
  const bytes = utf8('kode kanonik');
  const a = encode(bytes).archive;
  const container = new Uint8Array(a.length + 9);
  container.set(a, 3);
  assert.deepEqual(decode(container.subarray(3, 3 + a.length)).bytes, bytes);
});

test('150 distribusi byte sintetis dapat dikembalikan tepat dan prefiks bebas bentrok', () => {
  let state = 139;
  function rand() {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state >>> 8;
  }
  for (let trial = 1; trial <= 150; trial++) {
    const n = 1 + rand() % 2500;
    const symbols = 1 + rand() % 256;
    const bytes = Uint8Array.from({ length: n }, () => rand() % symbols);
    const result = encode(bytes);
    const codes = result.symbols.map(entry => entry.code).sort();
    for (let i = 1; i < codes.length; i++) assert.equal(codes[i].startsWith(codes[i - 1]), false);
    assert.ok(result.payloadBits <= bytes.length * 8);
    assert.deepEqual(decode(result.archive).bytes, bytes);
  }
});


test('arsip contoh distribusi tetap bisa dibaca tanpa data sesi', () => {
  const fixture = readFileSync(new URL('../docs/contoh.krp', import.meta.url));
  const result = decode(fixture);
  assert.equal(result.bytes.length, 1005);
  assert.equal(fixture.length, 590);
  assert.match(new TextDecoder().decode(result.bytes), /Pertemuan 13:/);
  assert.deepEqual(encode(result.bytes).archive, Uint8Array.from(fixture));
});
