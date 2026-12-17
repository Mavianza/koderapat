import { encode, decode, MAX_INPUT, MAX_ARCHIVE } from './codec.mjs';

const byId = id => document.getElementById(id);
const source = byId('source');
const file = byId('archive');
const fmt = new Intl.NumberFormat('id-ID', { maximumFractionDigits: 1 });
const encoder = new TextEncoder();
const decoder = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true });
const exampleText = Array.from({ length: 13 }, (_, index) =>
  'Pertemuan ' + (index + 1) + ': data praktikum direkap. Data masuk, data dibaca, data disimpan.\n').join('');
let current = null;
let busy = false;
let stale = false;
let size = 0;

function sizeText(bytes) { return fmt.format(bytes) + ' byte'; }

function message(text, kind = 'neutral') {
  byId('notice').textContent = text;
  byId('notice').dataset.kind = kind;
}

function updateSize() {
  size = source.value.length > MAX_INPUT ? MAX_INPUT + 1 : encoder.encode(source.value).length;
  byId('input-size').textContent = size > MAX_INPUT ? 'Melebihi batas' : sizeText(size);
}

function controls() {
  source.readOnly = busy;
  for (const id of ['example', 'archive', 'order']) byId(id).disabled = busy;
  byId('archive-label').dataset.busy = busy ? 'yes' : 'no';
  byId('compress').disabled = busy || !size;
  for (const id of ['save-archive', 'save-text']) byId(id).disabled = busy || !current || stale;
}

function byteLabel(n) {
  const hex = n.toString(16).padStart(2, '0').toUpperCase();
  if (n === 32) return '0x' + hex + ' spasi';
  if (n === 10) return '0x' + hex + ' LF';
  if (n === 13) return '0x' + hex + ' CR';
  if (n === 9) return '0x' + hex + ' tab';
  return '0x' + hex + (n > 32 && n < 127 ? ' ' + String.fromCharCode(n) : '');
}

function showRows() {
  if (!current) return;
  const entries = [...current.symbols];
  if (byId('order').value === 'length') entries.sort((a, b) => a.length - b.length || a.symbol - b.symbol);
  const rows = entries.map(symbol => {
    const row = document.createElement('tr');
    for (const value of [byteLabel(symbol.symbol), fmt.format(symbol.count), symbol.code, symbol.length]) {
      const cell = document.createElement('td');
      const content = document.createElement('code');
      content.textContent = value;
      cell.append(content);
      row.append(cell);
    }
    return row;
  });
  byId('symbols').replaceChildren(...rows);
}

function display(isRestored = false) {
  const original = current.bytes.length;
  const archive = current.archive.length;
  const max = Math.max(original, archive);
  const payload = archive - current.headerBytes;
  const difference = original - archive;
  byId('empty').hidden = true;
  byId('result').hidden = false;
  byId('result-state').textContent = isRestored ? 'Dipulihkan' : current.symbols.length + ' simbol';
  byId('original-size').textContent = sizeText(original);
  byId('archive-size').textContent = sizeText(archive);
  byId('original-bar').value = 100 * original / max;
  byId('stack').style.width = 100 * archive / max + '%';
  byId('metadata-band').style.width = 100 * current.headerBytes / archive + '%';
  byId('payload-band').style.width = 100 * payload / archive + '%';
  byId('meta-size').textContent = 'Metadata ' + sizeText(current.headerBytes);
  byId('payload-size').textContent = 'Payload ' + sizeText(payload) + ' (' + fmt.format(current.payloadBits) + ' bit)';
  byId('delta').textContent = difference === 0 ? 'Ukuran sama setelah metadata dihitung.'
    : (difference > 0 ? 'Hemat ' : 'Bertambah ') + sizeText(Math.abs(difference)) +
      ' (' + fmt.format(100 * Math.abs(difference) / original) + '%).';
  showRows();
}

async function work(status, callback) {
  if (busy) return;
  busy = true;
  message(status);
  controls();
  try {
    await new Promise(resolve => setTimeout(resolve, 80));
    await callback();
  } catch (error) {
    message(error.message || 'Pekerjaan tidak dapat diselesaikan.', 'error');
  } finally {
    busy = false;
    controls();
  }
}

function compress() {
  return work('Menghitung kode dan menyusun payload…', () => {
    if (size > MAX_INPUT) throw new Error('Teks melebihi batas 256 KiB.');
    if (!source.value.isWellFormed()) throw new Error('Teks mengandung Unicode yang tidak lengkap.');
    const next = encode(encoder.encode(source.value));
    current = next;
    stale = false;
    display();
    message('Arsip siap diunduh. Buka kembali berkas .krp untuk menguji pemulihan.', 'ok');
  });
}

source.addEventListener('input', () => {
  updateSize();
  if (current) {
    stale = true;
    byId('result').hidden = true;
    byId('empty').hidden = false;
    byId('result-state').textContent = 'Teks berubah';
  }
  message(size > MAX_INPUT ? 'Teks melebihi batas 256 KiB.' : 'Pilih Kompresi teks untuk memperbarui hasil.',
    size > MAX_INPUT ? 'error' : 'neutral');
  controls();
});
byId('example').addEventListener('click', () => {
  source.value = exampleText;
  source.dispatchEvent(new Event('input'));
  compress();
});
byId('compress').addEventListener('click', compress);
byId('order').addEventListener('change', showRows);
file.addEventListener('change', async () => {
  const selected = file.files[0];
  if (!selected) return;
  await work('Membaca arsip dan memeriksa checksum…', async () => {
    if (selected.size > MAX_ARCHIVE) throw new Error('Arsip melebihi batas ukuran KRP1.');
    const next = decode(new Uint8Array(await selected.arrayBuffer()));
    let text;
    try { text = decoder.decode(next.bytes); }
    catch { throw new Error('Isi arsip bukan teks UTF-8 yang valid.'); }
    source.value = text;
    updateSize();
    current = next;
    stale = false;
    display(true);
    message('Pemulihan selesai. CRC32 cocok. Unduhan .txt mempertahankan byte asli.', 'ok');
  });
  file.value = '';
});

function download(bytes, name, type) {
  if (!current || stale || busy) return;
  const url = URL.createObjectURL(new Blob([bytes], { type }));
  const link = document.createElement('a');
  link.download = name;
  link.href = url;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 3000);
}

byId('save-archive').addEventListener('click', () => download(current.archive, 'koderapat.krp', 'application/octet-stream'));
byId('save-text').addEventListener('click', () => download(current.bytes, 'koderapat.txt', 'text/plain;charset=utf-8'));
controls();
