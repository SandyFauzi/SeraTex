# Panduan SeraTex

SeraTex adalah editor LaTeX yang berjalan sepenuhnya di laptop Anda. Tampilannya
dibuka lewat browser (seperti Jupyter Notebook), tetapi tidak membutuhkan internet,
akun, atau server luar. Semua proyek tersimpan di folder `proyek` di dalam folder
SeraTex. Tampilan SeraTex berbahasa Inggris; panduan ini menyebut nama tombol persis
seperti yang tertulis di layar.

Isi panduan:

1. Kebutuhan
2. Memasang SeraTex
3. Membuka dan menutup SeraTex
4. Menulis dokumen
5. Menulis bersama lewat jaringan lokal
6. Pindahan dari Overleaf atau Prism
7. Menyimpan dan mencadangkan proyek
8. Jika ada masalah
9. macOS (eksperimental)
10. Catatan untuk asisten praktikum

---

## 1. Kebutuhan

- Windows 10 atau 11 versi 64-bit. Untuk Mac, lihat bagian 9.
- Ruang kosong sekitar 4 GB. Bila laptop Anda sudah memiliki LaTeX yang lengkap, cukup
  beberapa MB.
- Browser apa saja yang modern: Chrome, Edge, atau Firefox.
- Internet hanya diperlukan bila Anda menjalankan `SETUP` sendiri. Bila folder SeraTex
  Anda dapat dari asisten (lewat flashdisk), internet tidak diperlukan sama sekali.

## 2. Memasang SeraTex

### Lokasi folder

Folder SeraTex boleh diletakkan di drive dan folder mana saja, termasuk `Downloads` atau
`Documents`, asalkan Windows mengizinkan Anda menulis di sana. Hindari `C:\Program Files`.

Pemasang TeX Live hanya berjalan di alamat yang pendek dan tanpa spasi. Setup menanganinya
sendiri:

| Lokasi folder SeraTex | Tempat TeX Live, bila perlu dipasang |
| --- | --- |
| Alamat sederhana, misalnya `D:\SeraTex` | Di dalam folder SeraTex |
| Ada spasi atau huruf khusus, alamatnya panjang, atau di OneDrive | `C:\ProgramData\SeraTex` |

Hanya folder dengan alamat sederhana yang dapat disalin ke laptop lain dan langsung
dipakai tanpa internet (lihat bagian 10).

### Cara A: folder dari asisten (paling mudah)

1. Salin **seluruh** folder SeraTex dari flashdisk ke, misalnya, `D:\SeraTex`.
2. Selesai. Langsung lanjut ke bagian 3.

### Cara B: pasang sendiri dari internet

1. Unduh berkas `windows-x64.zip` terbaru dari
   [halaman Releases](https://github.com/SandyFauzi/SeraTex/releases/latest), lalu **ekstrak
   seluruhnya**. Jangan menjalankan `SETUP` dari dalam ZIP.
2. Klik dua kali **`SETUP`** (berikon prisma).
3. Tunggu. Bila laptop belum memiliki LaTeX, setup mengunduh sekitar 1,3 GB, jadi lamanya
   bergantung pada kecepatan internet; dengan koneksi biasa bisa memakan waktu puluhan
   menit. Bila Python dan LaTeX sudah ada, setup selesai dalam hitungan detik.
4. Setelah selesai, SeraTex terbuka sendiri dan jendela setup tertutup. Tidak ada
   tombol yang perlu ditekan.

Setup tidak mengajukan pertanyaan. Jendelanya hanya berhenti bila ada langkah yang gagal;
pesannya ditampilkan sampai Anda menekan Enter.

### Bila Python atau LaTeX sudah terpasang

Setup memeriksa laptop terlebih dahulu, **melewati yang sudah ada**, dan memasang hanya yang
kurang:

| Yang ditemukan | Yang dilakukan setup |
| --- | --- |
| Python 3.8 atau lebih baru | Dipakai langsung |
| MiKTeX atau TeX Live yang lengkap | Dipakai langsung |
| MiKTeX atau TeX Live yang kurang beberapa paket | Paket yang kurang ditambahkan ke sana, lalu dipakai |
| Tidak ada, terlalu lama, atau tetap gagal diuji | Versi portabel dipasang |

LaTeX dianggap lengkap bila memiliki `latexmk`, `biber`, `synctex`, XeLaTeX, LuaLaTeX, serta
paket yang dipakai templat SeraTex, dan berhasil mengompilasi dokumen uji. Bila tidak dapat
dilengkapi (misalnya MiKTeX tanpa Perl), alasannya ditampilkan di jendela setup.

Bila ingin tetap memasang versi portabel, misalnya untuk menyiapkan folder yang akan
dibagikan, jalankan dari Command Prompt di folder SeraTex:

```
SETUP.bat -Portable
```

### Yang ditulis setup

Setup menulis ke dalam folder SeraTex. Di luar itu hanya ada dua hal: TeX Live di
`C:\ProgramData\SeraTex` bila alamat folder SeraTex tidak cocok, dan paket tambahan pada
LaTeX Anda bila ada yang kurang. Registry Windows dan PATH tidak diubah, dan tidak perlu
izin administrator.

Untuk menghapus SeraTex, hapus foldernya, lalu `C:\ProgramData\SeraTex` bila ada.

Setup boleh dijalankan ulang kapan saja. Bagian yang sudah terpasang akan dilewati,
lalu setup menguji ulang LaTeX yang dipakai.

## 3. Membuka dan menutup SeraTex

**Membuka:** klik dua kali **`SeraTex`** (berikon prisma). Akan muncul jendela hitam,
lalu browser terbuka sendiri di alamat `http://127.0.0.1:8765/`.

> Jangan tutup jendela hitam itu selama SeraTex dipakai. Jendela itulah "mesin"-nya;
> browser hanya tampilannya.

Bila browser tidak terbuka sendiri, buka browser lalu ketik alamat yang tertulis di
jendela hitam.

**Menutup:** klik tombol **Shut down** di kanan atas halaman daftar proyek, atau tekan
`Ctrl + C` di jendela hitam. Jendela hitam tertutup sendiri. Pekerjaan Anda sudah
tersimpan otomatis.

**`.exe` dan `.bat`:** folder SeraTex berisi dua versi untuk tiap tombol, dengan isi
yang sama: `SETUP.exe` dan `SETUP.bat`, serta `SeraTex.exe` dan `MULAI.bat`. Pakai
versi `.exe`. Bila antivirus memblokirnya, pakai versi `.bat`. Windows biasanya
menyembunyikan akhiran nama berkas; versi `.exe` dikenali dari ikon prismanya.
Unduhan langsung dari GitHub hanya berisi versi `.bat`.

## 4. Menulis dokumen

### Membuat proyek

Di halaman daftar proyek, klik **New project**, beri nama, lalu pilih templat:

- **Blank document**: kerangka artikel minimal.
- **Scientific article**: contoh lengkap berisi persamaan, tabel, gambar TikZ, rujukan silang,
  dan daftar pustaka. Cocok sebagai titik awal laporan praktikum.

Kedua templat berbahasa Inggris. Untuk dokumen berbahasa Indonesia, ganti
`\usepackage[english]{babel}` menjadi `\usepackage[indonesian]{babel}`, sehingga tanggal dan judul
seperti "Abstract" ikut berubah. Pada **Scientific article**, tambahkan juga baris berikut setelah
`\usepackage{hyperref}`, karena daftar pustaka (biblatex) belum mengenal bahasa Indonesia:

```latex
\DeclareQuoteAlias{english}{indonesian}
\DeclareLanguageMapping{indonesian}{english}
\DefineBibliographyStrings{indonesian}{
    and       = {dan},
    andothers = {dkk\adddot},
    edition   = {ed\adddot},
    in        = {dalam},
}
```

### Tampilan editor

- **Kiri**: daftar berkas proyek dan struktur dokumen (klik judul bagian untuk melompat).
- **Tengah**: kode LaTeX, dengan bilah alat format di atasnya.
- **Kanan**: hasil PDF.

Perubahan disimpan otomatis kurang dari satu detik setelah Anda berhenti mengetik.
Status "Saved" terlihat di sebelah nama proyek.

### Kompilasi

- **Otomatis**: bila sakelar *Auto* di bilah atas menyala, PDF diperbarui sendiri
  sekitar dua detik setelah Anda berhenti mengetik.
- **Manual**: tekan `Ctrl + S`, `Ctrl + Enter`, atau tombol **Compile**.

Bila ada galat, angka merah muncul di tombol **Log** dan titik merah muncul di samping
nomor baris yang bermasalah. Buka panel Log untuk membaca penjelasan dan saran
perbaikannya; klik sebuah galat untuk langsung menuju barisnya.

Kompilasi pertama sebuah proyek yang memakai daftar pustaka (biblatex/biber) bisa
memakan waktu lebih lama, terutama di laptop yang baru pertama kali menjalankan
SeraTex. Kompilasi berikutnya jauh lebih cepat.

### Bantuan menulis

- Ketik `\` untuk melihat daftar perintah beserta penjelasannya. Tekan `Ctrl + Spasi`
  kapan saja untuk memunculkan saran.
- Ketik `\begin{` lalu pilih lingkungan (equation, align, itemize, figure, ...).
  Pasangan `\end{...}` ditambahkan otomatis.
- Setelah memilih saran, tekan `Tab` untuk pindah ke isian berikutnya (misalnya dari isi
  persamaan ke labelnya).
- Di dalam `\ref{`, `\eqref{`, atau `\cite{`, daftar label dan kunci pustaka yang ada di
  proyek muncul sendiri.
- Bilah alat menyediakan tebal, miring, daftar, persamaan, palet simbol (huruf Yunani,
  operator, panah), pemilih ukuran tabel, sisip gambar, tautan, kutipan, dan catatan kaki.
  Paket yang dibutuhkan (misalnya `graphicx`) ditambahkan ke preambul secara otomatis.

### Menghubungkan kode dan PDF

- **Dari PDF ke kode**: klik dua kali bagian mana pun di PDF; editor melompat ke baris
  yang menghasilkannya.
- **Dari kode ke PDF**: letakkan kursor di sebuah baris, lalu tekan `Ctrl + Alt + Panah kanan`
  atau tombol panah di bilah PDF; bagian yang sesuai di PDF akan disorot.

### Menyalin teks dari PDF

Seret tetikus di atas teks PDF untuk memilihnya, lalu tekan `Ctrl + C`. Teks yang disalin sama
dengan yang tampak, termasuk huruf gabungan seperti "fi" dan simbol. Persamaan yang berdiri
sendiri tersalin sebagai deretan simbol tanpa susunan pecahan; salin persamaan dari kodenya.

### Pintasan papan ketik

Di Mac, ganti `Ctrl` dengan `Cmd`, kecuali `Ctrl + Spasi`.

| Tombol | Fungsi |
| --- | --- |
| `Ctrl + S` | Simpan dan kompilasi |
| `Ctrl + Enter` | Kompilasi |
| `Ctrl + Spasi` | Tampilkan saran perintah |
| `Tab` / `Shift + Tab` | Pindah ke isian cuplikan berikutnya / sebelumnya |
| `Ctrl + B` / `I` / `U` | Tebal / miring / garis bawah |
| `Ctrl + /` | Jadikan atau batalkan komentar |
| `Ctrl + F` / `Ctrl + H` | Cari / cari dan ganti |
| `Alt + G` | Lompat ke nomor baris |
| `Esc` lalu `Tab` | Keluar dari editor kode ke tombol berikutnya (tanpa tetikus) |
| `Ctrl + Alt + Panah kanan` | Tampilkan posisi kursor di PDF |
| Klik dua kali di PDF | Lompat ke baris kode |
| `Ctrl + gulir` di PDF | Perbesar atau perkecil PDF |

### Gambar dan berkas lain

Unggah gambar dengan tombol unggah di panel **Files**, atau seret berkas dari Windows
Explorer ke panel tersebut. Klik kanan sebuah berkas untuk mengganti nama, mengunduh,
menghapus, atau menjadikannya berkas utama.

### Mesin LaTeX

Pilih mesin di bilah atas:

- **pdfLaTeX** (bawaan): paling cepat dan paling umum.
- **XeLaTeX** atau **LuaLaTeX**: dibutuhkan bila dokumen memakai paket `fontspec`, huruf
  Windows (misalnya Times New Roman), atau huruf Unicode yang diketik langsung.

## 5. Menulis bersama lewat jaringan lokal

Beberapa orang dapat menyunting satu proyek pada saat yang sama, asalkan laptopnya berada di
jaringan yang sama: WiFi, hotspot ponsel, kabel LAN, atau tethering Bluetooth. Internet tidak
diperlukan. Tamu cukup memakai browser, tanpa memasang SeraTex.

**Pemilik proyek:**

1. Buka proyek, klik **Share** di bilah atas, isi nama, lalu klik **Start sharing**.
2. Bila Windows Firewall bertanya tentang Python, centang jenis jaringan yang sedang dipakai, lalu
   klik **Allow access**. WiFi dan hotspot sering tercatat sebagai jaringan publik.
3. Kirim tautan yang muncul.
4. Setelah selesai, klik **Shared**, lalu **Stop sharing**.

**Tamu:** buka tautan itu, isi nama, lalu klik **Join**. Bila tamu juga memiliki SeraTex, klik
**Join** di halaman daftar proyek; proyek yang sedang dibagikan muncul sendiri, dan tamu tinggal
memasukkan kode enam huruf dari pemilik.

Yang perlu diketahui:

- Kursor dan nama peserta lain terlihat di editor. Klik lingkaran nama di bilah atas untuk
  menuju tempat orang itu menulis.
- `Ctrl + Z` hanya membatalkan ketikan sendiri.
- Berkas tersimpan di laptop pemilik, dan kompilasi juga berjalan di sana. SeraTex pemilik harus
  tetap terbuka selama berbagi. PDF hasilnya tampil di semua layar.
- Bila koneksi tamu terputus sebentar, ketikannya dikirim setelah tersambung lagi. Jangan menutup
  tab sebelum statusnya kembali "Saved".
- LuaLaTeX, shell-escape, dan berkas `latexmkrc` tidak dipakai selama proyek dibagikan.
  Shell-escape dan `latexmkrc` tetap mati setelahnya sampai **Allow shell-escape** dinyalakan lagi
  di Project settings.

> **Bagikan hanya kepada orang yang Anda percaya.** LaTeX dapat membaca berkas di laptop tempat ia
> berjalan, sehingga tamu dapat menulis dokumen yang menyertakan isi berkas Anda. Tautannya memakai
> HTTP biasa, jadi gunakan juga jaringan yang Anda percaya.

## 6. Pindahan dari Overleaf atau Prism

1. **Overleaf**: buka proyek, klik **Menu** di kiri atas, lalu pilih **Download → Source**.
   **Prism**: gunakan fitur ekspor proyek sehingga Anda mendapat berkas ZIP.
2. Di halaman daftar proyek SeraTex, klik **Import ZIP** (atau seret berkas ZIP ke halaman itu).
3. SeraTex menebak berkas utamanya sendiri. Bila tebakannya salah, ubah lewat
   **Project settings → Main file**.

Bila proyek asal memakai XeLaTeX atau LuaLaTeX, ganti mesinnya di bilah atas. Paket
`minted` membutuhkan pilihan **Allow shell-escape** di Project settings; aktifkan
hanya untuk dokumen yang Anda percaya.

## 7. Menyimpan dan mencadangkan proyek

- Semua proyek ada di folder `proyek` di dalam folder SeraTex. Untuk mencadangkan,
  salin folder itu, atau gunakan tombol **Download ZIP** pada tiap proyek.
- Berkas yang dihapus tidak langsung hilang: berkas di dalam proyek dipindahkan ke
  `.seratex\sampah` di folder proyek tersebut, sedangkan proyek yang dihapus dipindahkan
  ke `proyek\.sampah`. Folder yang diawali titik bisa tersembunyi di Windows Explorer;
  aktifkan **View → Hidden items** untuk melihatnya.
- Untuk pindah laptop, salin seluruh folder SeraTex. Proyek ikut terbawa.

## 8. Jika ada masalah

| Gejala | Yang dapat dilakukan |
| --- | --- |
| Antivirus memblokir atau menghapus `SETUP.exe` atau `SeraTex.exe` | Pakai `SETUP.bat` dan `MULAI.bat`; isinya sama. Kedua `.exe` tidak bertanda tangan digital sehingga kadang dicurigai antivirus. |
| Muncul "Windows protected your PC" (SmartScreen) | Muncul bila folder diunduh dari internet. Klik **More info → Run anyway**, atau pakai versi `.bat`. Folder yang disalin lewat flashdisk biasanya tidak memunculkan pesan ini. |
| Muncul "Some SeraTex files are missing" | `SETUP` atau `MULAI` dibuka dari dalam ZIP. Ekstrak seluruh ZIP dahulu, lalu buka dari folder hasil ekstraknya. |
| Muncul "Windows does not allow writing to this folder" | Pindahkan folder SeraTex ke tempat lain, misalnya `Documents`, lalu jalankan `SETUP` lagi. |
| Muncul "A portable folder needs a short path without spaces" | Hanya untuk `-Portable`. Pindahkan folder ke alamat sederhana seperti `D:\SeraTex`, lalu ulangi. |
| Setup gagal saat mengunduh TeX Live | Setup sudah mencoba beberapa server secara otomatis. Periksa internet, lalu jalankan `SETUP` lagi. Bisa juga memilih server sendiri (lihat contoh di bawah tabel). |
| Muncul "No LaTeX engine is installed" | Tutup SeraTex, jalankan `SETUP`, lalu buka `SeraTex` lagi. |
| Muncul "SeraTex is not set up yet" | Python yang dipakai sebelumnya sudah dihapus, atau folder disalin dari laptop yang memakai Python sendiri. Jalankan `SETUP` sekali. |
| Browser tidak terbuka | Baca pesan di jendela hitam. Bila port 8765 sedang dipakai, SeraTex otomatis memakai port berikutnya; alamatnya tertulis di jendela itu. Bila ada galat, jendela itu tetap terbuka sampai Anda menekan Enter. |
| Kompilasi pertama sangat lama | Wajar untuk proyek dengan daftar pustaka di laptop baru. Tunggu hingga selesai; berikutnya akan cepat. |
| Antivirus memblokir `perl.exe`, `biber.exe`, atau `latexmk.exe` | Izinkan program dari folder `runtime` di dalam folder SeraTex. Program-program itu bagian dari TeX Live. |
| PDF tidak berubah walau sudah dikompilasi | Buka panel Log. Galat fatal (misalnya `\end{document}` terhapus) membuat PDF tidak dapat dibuat. |
| Tautan berbagi tidak terbuka di laptop tamu | Pastikan kedua laptop berada di jaringan yang sama. WiFi kampus atau kafe sering memblokir sambungan antarlaptop; pakai hotspot ponsel. Bila laptop pemilik memiliki beberapa jaringan, coba alamat lain di **Shared → The link does not open?**. |
| Izin Windows Firewall terlanjur ditolak | Buka **Windows Security → Firewall & network protection → Allow an app through firewall**, lalu centang Python untuk jaringan yang dipakai. |
| Proyek tidak muncul di daftar **Join** | Sebagian jaringan memblokir pencarian otomatis. Minta tautannya, lalu buka di browser. |
| Kompilasi berhenti setelah 4 menit | Dokumen kemungkinan terjebak (misalnya perulangan TikZ yang tidak berhenti). Periksa perubahan terakhir. |

Contoh memilih server unduhan sendiri (jalankan dari Command Prompt di folder SeraTex):

```
SETUP.exe -Mirror https://mirror.aarnet.edu.au/pub/CTAN/systems/texlive/tlnet
```

Catatan teknis setup tersimpan di `runtime\setup.log`.

## 9. macOS (eksperimental)

Versi Mac **belum pernah diuji di Mac sungguhan**. Gunakan untuk mencoba, dan
laporkan pesan galatnya bila gagal.

**Kebutuhan:** macOS 10.14 atau lebih baru (Intel maupun Apple Silicon), ruang kosong
sekitar 4 GB, dan internet saat setup. Folder SeraTex sebaiknya diletakkan di path
sederhana tanpa spasi, misalnya `~/SeraTex`, dan **bukan** di iCloud Drive.

**Memasang dan membuka:**

1. Klik dua kali `SETUP.command`. Terminal terbuka dan setup berjalan.
2. Setelah selesai, SeraTex langsung terbuka di jendela Terminal yang sama.
3. Berikutnya, buka SeraTex dengan klik dua kali `SeraTex.command`.

Seperti di Windows, setup memakai Python dan LaTeX (misalnya MacTeX) yang sudah ada di
Mac bila lolos uji. Yang belum ada diunduh, karena program TeX Live dan Python untuk
Windows tidak berjalan di Mac. Hasilnya disimpan di `runtime/python-mac` dan
`runtime/texlive-mac`, sehingga satu folder boleh berisi versi Windows dan Mac sekaligus
(sekitar 7 GB bila keduanya terpasang). Untuk selalu memasang versi portabel, jalankan
`./SETUP.command --portable` dari Terminal.

**Bila `.command` tidak mau dibuka:**

| Pesan | Yang dapat dilakukan |
| --- | --- |
| "cannot be opened because it is from an unidentified developer" atau "Apple cannot check it" | Klik kanan berkasnya → **Open** → **Open**. Atau buka **System Settings → Privacy & Security** lalu klik **Open Anyway**. |
| "could not be executed because you do not have appropriate access privileges" | Izin jalankan hilang, biasanya karena folder dipindahkan lewat ZIP buatan Windows. Buka Terminal di folder SeraTex lalu jalankan `chmod +x SETUP.command SeraTex.command`. |

Catatan teknis setup Mac tersimpan di `runtime/setup-mac.log`.

## 10. Catatan untuk asisten praktikum

### Menyiapkan folder untuk dibagikan

1. Letakkan folder di alamat sederhana seperti `D:\SeraTex`, lalu jalankan
   `SETUP.bat -Portable` sekali di laptop asisten sampai selesai. Pilihan
   `-Portable` penting bila laptop asisten sudah memiliki Python atau LaTeX: tanpanya,
   folder tidak akan berisi keduanya dan tidak dapat dipakai di laptop praktikan.
2. Kosongkan folder `proyek` bila berisi proyek pribadi.
3. Salin seluruh folder SeraTex (sekitar 3,5 GB) ke flashdisk.

Praktikan cukup menyalin folder itu dan membuka `SeraTex`; tidak perlu internet.
Satu hal yang tidak ikut terbawa adalah cache biber, karena namanya terikat pada nama
pengguna Windows. Akibatnya, kompilasi pertama dengan daftar pustaka di laptop
praktikan akan lebih lama sekali saja.

### Isi folder

| Folder atau berkas | Isi |
| --- | --- |
| `SETUP.exe`, `SETUP.bat` | Menjalankan `setup\setup.ps1`: memakai Python dan LaTeX yang ada, atau memasang versi portabelnya |
| `SeraTex.exe`, `MULAI.bat` | Menjalankan server lokal dan membuka browser |
| `SETUP.command`, `SeraTex.command`, `setup/setup-mac.sh` | Padanan untuk macOS (eksperimental) |
| `setup\peluncur\` | Kode sumber kedua `.exe`, ikon, dan `build.ps1` untuk membuatnya ulang |
| `app\` | Kode SeraTex (server Python tanpa pustaka tambahan, tampilan HTML/JS) |
| `runtime\python\`, `runtime\texlive\` | Python 3.12 dan TeX Live 2026 portabel untuk Windows |
| `runtime/python-mac/`, `runtime/texlive-mac/` | Padanannya untuk macOS, bila setup Mac pernah dijalankan |
| `runtime\python-path.txt` | Lokasi Python laptop yang dipilih setup, bila Python portabel tidak dipasang |
| `runtime\tmp\` | Folder sementara milik SeraTex (pengganti TEMP sistem) |
| `proyek\` | Proyek praktikan |

Kedua `.exe` dibuat dengan kompiler C# bawaan Windows, tanpa memasang apa pun. Bila
kode peluncur atau logo berubah, buat ulang dengan:

```
powershell -ExecutionPolicy Bypass -File setup\peluncur\build.ps1
```

### Keamanan

- Server hanya mendengarkan alamat `127.0.0.1`, sehingga tidak dapat diakses dari
  laptop lain di jaringan yang sama. Saat sebuah proyek dibagikan, server kedua dibuka khusus
  untuk tamu (port 8790 atau berikutnya) dan ditutup begitu berbagi dihentikan.
- Tamu harus memasukkan kode, dan hanya dapat membuka proyek yang dibagikan. Lima kode salah
  membuat pintu masuk ditutup selama 30 detik.
- Saat proyek dibagikan, shell-escape, berkas `latexmkrc`, dan LuaLaTeX dimatikan, karena ketiganya
  dapat dipakai dokumen untuk menjalankan program. Berkas `.exe`, `.com`, `.bat`, `.cmd`, dan
  `.dll` selalu ditolak di dalam proyek.
- LaTeX tetap dapat membaca berkas lain di laptop pemilik. Hal ini tidak dapat ditutup dari sisi
  SeraTex, sehingga berbagi hanya cocok untuk orang yang dipercaya.
- Permintaan yang mengubah data wajib membawa header khusus, dan nama host diperiksa,
  sehingga situs lain yang dibuka di browser yang sama tidak dapat menyuruh SeraTex
  menghapus atau mengubah berkas.
- Shell-escape mati secara bawaan dan hanya dapat dinyalakan per proyek.
- TeX Live diunduh dari mirror CTAN. Di Windows, mirror Unpad dipakai lewat HTTP karena
  HTTPS-nya bermasalah di Windows. Checksum SHA-512 tiap paket tetap diperiksa oleh
  pemasang TeX Live, tetapi tanda tangan GPG basis data paket tidak diverifikasi. Bila
  ingin semua unduhan lewat HTTPS, jalankan setup dengan `-Mirror` dan alamat HTTPS
  seperti contoh di bagian 8. Setup Mac hanya memakai mirror HTTPS.
- Kedua `.exe` tidak bertanda tangan digital. Tanda tangan digital membutuhkan
  sertifikat berbayar; tanpanya, antivirus kadang mencurigai `.exe` kecil yang baru.

### Batasan yang diketahui

- Versi Windows sudah diuji; versi macOS belum.
- Persamaan yang disalin dari pratinjau PDF kehilangan susunannya; salin dari kode LaTeX.
- Menulis bersama hanya berjalan dalam satu jaringan lokal, tidak lewat internet.
