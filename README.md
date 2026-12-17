# KodeRapat

Kompresi teks dengan Huffman kanonik, lihat biaya metadata, dan pulihkan teks dari arsip yang diunduh.

**[Unduh ZIP](https://github.com/Mavianza/koderapat/archive/refs/heads/main.zip)** · [Klip alur](docs/alur.gif) · [Arsip contoh KRP](docs/contoh.krp)

![Tangkapan layar KodeRapat: teks asli 1.005 byte dipadatkan menjadi arsip 590 byte.](docs/hasil.webp)

Edisi 18 Desember 2026. Screenshot berasal dari aplikasi yang berjalan dengan teks sintetis. Lihat juga keadaan [awal](docs/awal.webp), [sedang menghitung](docs/proses.webp), [arsip rusak](docs/gagal.webp), [berhasil dipulihkan](docs/pulih.webp), dan [ponsel](docs/ponsel.webp).

## Coba langsung

1. Ekstrak ZIP dan buka **index.html** di browser modern. Tidak perlu server atau instalasi dependensi.
2. Klik **Coba Contoh**. Lihat ukuran teks asli, metadata, payload, dan tabel kode yang bisa diurutkan.
3. Klik **Unduh arsip .krp**, lalu pilih berkas tadi lewat **Pilih arsip .krp**. Setelah CRC32 cocok, klik **Unduh teks .txt** untuk mengambil byte hasil pemulihan.
4. Untuk memakai data sendiri, ganti isi kotak teks dan tekan **Kompresi teks**. Batas satu masukan adalah **256 KiB teks UTF-8**.

Contoh sintetis 13 baris menghasilkan teks **1.005 byte**, payload **510 byte** (4.079 bit dan 1 bit padding), serta metadata **80 byte**. Arsip utuh **590 byte** atau hemat **415 byte (41,3%)**. Untuk teks pendek, overhead metadata dapat melebihi penghematan payload. Coba empat huruf yang sama untuk melihat efek tersebut.

## Tujuan dan ruang lingkup

KodeRapat dibuat untuk mahasiswa yang ingin mencocokkan konsep Huffman dengan arsip biner yang bisa dibuka kembali. PasUkuran mengatur kompresi citra JPEG dan mengecek target ukuran. KodeRapat mengompresi teks secara lossless, memvisualisasikan kode per byte, dan menguji pemulihan dari arsip.

- **Masukan dan contoh.** Ketik atau tempel teks sendiri, atau gunakan contoh sintetis langsung.
- **Analisis.** Bandingkan ukuran asli dan ukuran arsip penuh. Lihat frekuensi dan kode kanonik per byte.
- **Ekspor.** Unduh arsip KRP atau TXT. Arsip menyimpan data yang dibutuhkan untuk dibuka di sesi lain.
- **Pulihkan.** Buka arsip KRP1, periksa format, panjang, tabel kode, padding, dan CRC32 sebelum mengganti dokumen aktif.

Penjelasan bahwa panjang kode per simbol cukup untuk menyusun ulang kode kanonik mengacu pada [RFC 1951 §3.2.2](https://www.rfc-editor.org/rfc/rfc1951.html#section-3.2.2), Mei 1996. Format KRP1 dibuat untuk aplikasi ini dan tidak kompatibel dengan DEFLATE/ZIP. Dasar CRC32 direferensikan dalam [RFC 1952 §2.3.1 dan §8](https://www.rfc-editor.org/rfc/rfc1952.html), Mei 1996.

## Perilaku yang dijamin

**Mengompresi lalu memulihkan input UTF-8 yang valid mengembalikan byte yang sama. Arsip yang gagal validasi termasuk CRC32 tidak mengganti dokumen dan hasil aktif.**

Bentuk Huffman ditentukan dari bobot dan byte terkecil saat bobot seri. Kode kanonik dihasilkan dari panjang kode, diurutkan menurut panjang lalu nilai simbol. Encoder menyimpan kode bit paling signifikan terlebih dahulu. Satu simbol tetap diberi kode satu bit agar dapat dipulihkan. Perhitungan rasio mencakup header, tabel simbol, payload, dan byte terakhir yang memuat padding.

Dekoder memvalidasi magic, batas panjang, urutan simbol, pohon prefiks, padding nol, jumlah byte terpulih, dan CRC32 sebelum UI menerima hasil. Validasi UTF-8 di UI dilakukan setelah pemeriksaan arsip. Unduhan teks terpulih menggunakan byte hasil dekoder langsung, sehingga BOM dan CRLF terpelihara walaupun textarea browser bisa menormalkan tampilan baris. Jika teks diedit, tekan kompresi lagi untuk menghasilkan arsip baru.

CRC32 ditujukan untuk mendeteksi kerusakan umum dan dapat mengalami kolisi. Aplikasi memproses data di perangkat, tanpa layanan pengunggahan. Teks bersifat sementara kecuali disimpan sebagai KRP atau TXT.

### Format KRP1

| Offset (byte) | Isi |
|---|---|
| 0–3 | ASCII KRP1 |
| 4–7 | Panjang byte asli, uint32 big-endian |
| 8–11 | Bit payload yang bermakna, uint32 big-endian |
| 12–15 | CRC32/ISO-HDLC dari byte asli, uint32 big-endian |
| 16–17 | Jumlah simbol, uint16 big-endian |
| 18… | Pasangan byte simbol dan panjang kode, urut simbol menaik |
| Setelah tabel | Payload kode kanonik, MSB dahulu, padding nol pada akhir |

Struktur memiliki penanda versi. Versi mendatang dapat mempertahankan pembaca KRP1 dan menguji pembacaan berkas lama melalui arsip contoh. Aplikasi saat ini tidak menyimpan riwayat di penyimpanan browser.

## Struktur dan cara membangun

- `src/codec.mjs` memuat frekuensi, Huffman kanonik, format KRP1, dan CRC32. Bisa diuji tanpa UI.
- `src/shell.html`, `src/style.css`, dan `src/app.mjs` memuat tampilan dan alur interaksi.
- `index.html` adalah artefak siap buka yang dihasilkan oleh `build.mjs`. CSS dan JavaScript sudah disertakan di dalamnya. Tidak ada CDN atau dependensi runtime.
- `test/` berisi tes algoritma dan tes browser nyata. `docs/` berisi tangkapan layar, klip, serta arsip contoh.

Untuk mengembangkan kode, pakai Node.js 20+ lalu jalankan `npm run build`. Runtime browser memerlukan browser modern yang mendukung modul JavaScript, TextEncoder, dan String.isWellFormed.

## Pengujian aktual

Dijalankan pada Linux dengan Node.js 24.24.0, Chromium 158.0.8127.0 dan Playwright 1.62.0. Kedua set tes dijalankan lagi dari ZIP yang diekstrak bersih.

- **11 tes Node lulus.** Tes mencakup vektor CRC32, data Unicode, serialisasi deterministik, kasus satu simbol, batas masukan, arsip rusak dan data tambahan, padding, tabel kode invalid, pembacaan kembali arsip contoh dari distribusi, serta 150 distribusi byte sintetis.
- **5 tes browser lulus.** Browser membuka HTML secara langsung, menyimpan dan memulihkan arsip, menguji input sendiri dan pengurutan, menolak CRC32 yang salah dan UTF-8 tidak valid, mempertahankan BOM/CRLF pada TXT, dan memeriksa perilaku keyboard serta status proses. Tidak ada permintaan jaringan pada alur ini.
- **Tinjauan visual.** Keadaan kosong, proses, hasil, dan gagal ditinjau pada 1366×768. Tampilan ponsel simulasi 390 dan 320 px diperiksa tanpa overflow horizontal dokumen. Versi Firefox/Safari dan perangkat ponsel fisik belum diuji.

```bash
npm run build
npm test
python -m pip install -r requirements-test.txt
python -m playwright install chromium
python test/browser.py
```

Tes Python opsional untuk pengembangan. Gunakan `KR_CHROMIUM` untuk Chromium yang sudah terpasang. Gunakan `KR_SHOTS` untuk menyimpan tangkapan layar dan arsip contoh selama tes.

## Kalau proyek ini dilanjutkan

Saat ini satu sesi mengolah satu teks. Hasil dapat disimpan dalam format berversi atau TXT.

| Tahap | Pengguna dan fitur paling bernilai | Bagian yang dipakai ulang | Asumsi yang perlu diuji |
|---|---|---|---|
| 1. Bandingkan korpus | Mahasiswa praktikum dapat membandingkan beberapa teks dari satu folder dalam tabel rasio, biaya metadata, dan bit per byte. | Encoder, parser format, serta kalkulasi ukuran. | Apakah perbandingan beberapa korpus membantu menjelaskan kapan header mengalahkan penghematan payload? |
| 2. Format adaptif | Pengajar atau pengguna yang ingin menyimpan teks dapat memilih mode otomatis Huffman atau byte mentah agar metadata tidak mendominasi input kecil. | CRC32 dan pembaca KRP1, dengan format versi baru dan uji lintas versi. | Apakah pengguna memerlukan efisiensi ukuran arsip atau lebih memerlukan transparansi saat belajar? |
