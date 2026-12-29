# Design system
Acuan: design/referensi-dashboard.png dan design/referensi-branding.png.

## Warna
| Token | Nilai | Pakai |
|---|---|---|
| --accent | #FF6200 | tombol kirim, bubble user, menu aktif |
| --ink | #0F0F0F | teks, bingkai luar |
| --surface | #EEEADE | panel |
| --card | #FBF8F0 | jawaban AI, tombol |
| --canvas | #C3B89B | latar luar (perkiraan dari gambar) |
| --sidebar | #222220 | sidebar (perkiraan) |
| --success | #16A34A | status |

## Tipografi
Chivo Mono (next/font/google), fallback monospace. 12 / 14 / 16 / 20 px, line-height 1.6.

## Layout
Bingkai gelap membulat, jarak antar panel 6px, radius panel 12px.
    | Sidebar 260 | Chat (fleksibel) | Details 300 |
    |             | composer terpisah |            |
Sidebar: logo HOSHI (lihat bagian Logo); Dashboard, Projects, Tools, Settings; bawah: Profile, Analytics, bar Usage.
Composer: chip Mode dan Model, lampiran, mikrofon, tombol kirim oranye.
Di bawah 1100px Details jadi drawer; di bawah 768px sidebar juga drawer.

## Catatan
Teks putih di atas #FF6200 kontrasnya rendah untuk teks kecil: pakai ukuran minimal 14px dengan bobot 600, atau teks --ink.
Ikon: lucide-react. Diagram turbofan di referensi hanya contoh isi; diagram dibuat dengan Mermaid.

## Logo
Nama produk: HOSHI. Gambar referensi masih bertuliskan "SPACE"; ganti dengan HOSHI.

    ✦  ホシ
       H O S H I

- Bintang empat sudut (SVG) di kiri.
- Katakana "ホシ": DotGothic16 (next/font/google), 28px, bergaya piksel.
- Romaji "HOSHI" di bawahnya: Chivo Mono 11px, letter-spacing 0.45em, lebarnya disejajarkan dengan katakana.
- Warna krem di sidebar gelap; --ink di latar terang. Elemen ホシ diberi lang="ja", logo diberi aria-label="HOSHI".
- Favicon: bintang oranye.
