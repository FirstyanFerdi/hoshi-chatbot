# Bab 1: Agen Cerdas dan Kerangka PEAS

Agen cerdas adalah sistem yang mampu mengamati lingkungannya melalui sensor dan mengambil tindakan melalui aktuator untuk mencapai tujuan tertentu secara rasional.

Untuk merancang sebuah agen cerdas secara sistematis, digunakan kerangka kerja PEAS yang terdiri dari empat elemen: Performance Measure (ukuran kinerja), Environment (lingkungan kerja), Actuators (aktuator atau keluaran aksi), dan Sensors (sensor atau masukan persepsi).

Sebagai contoh, pada chatbot akademik, ukuran kinerjanya adalah akurasi jawaban, keterlacakan sitasi dokumen, dan waktu respons yang rendah. Lingkungannya mencakup pengguna lokal, koleksi dokumen perkuliahan, serta API penyedia model bahasa. Aktuatornya berupa tampilan teks streaming dan panggilan tool, sedangkan sensornya berupa pesan pengguna dan dokumen unggahan.

# Bab 2: Jenis Arsitektur Agen

Terdapat beberapa arsitektur dasar agen cerdas berdasarkan cara pengambilan keputusannya. Agen refleks sederhana (simple reflex agent) memilih aksi hanya berdasarkan persepsi saat ini menggunakan aturan kondisi-aksi tanpa menyimpan riwayat lingkungan.

Agen berbasis model (model-based reflex agent) memelihara status internal untuk melacak bagian lingkungan yang tidak terlihat secara langsung pada saat tertentu. Sementara itu, agen berbasis tujuan (goal-based agent) mempertimbangkan informasi tujuan sehingga mampu melakukan perencanaan urutan aksi ke depan.

Agen berbasis utilitas (utility-based agent) melangkah lebih jauh dengan memaksimalkan fungsi utilitas yang mengukur tingkat kepuasan atau kualitas hasil. Terakhir, agen pembelajar (learning agent) memiliki elemen kritik dan elemen pembelajaran untuk terus meningkatkan performanya berdasarkan umpan balik.

# Bab 3: Algoritma Pencarian Heuristik dan A*

Dalam pencarian jalur terpendek pada graf ruang keadaan, pencarian tanpa informasi seperti BFS dan DFS sering kali memerlukan waktu serta memori besar. Oleh karena itu digunakan pencarian heuristik (informed search) yang memanfaatkan fungsi estimasi biaya ke tujuan.

Algoritma A* (A-star) menggabungkan biaya aktual dari simpul awal menuju simpul saat ini, yaitu g(n), dengan estimasi heuristik menuju tujuan, yaitu h(n), menggunakan rumus evaluasi f(n) = g(n) + h(n).

Heuristik disebut admissible apabila nilai h(n) tidak pernah melebihi biaya sebenarnya ke tujuan. Ketika heuristik bersifat admissible dan konsisten (monotonic), algoritma A* dijamin optimal dan lengkap pada graf dengan biaya langkah positif. Contoh heuristik populer pada grid dua dimensi adalah jarak Manhattan untuk pergerakan empat arah dan jarak Euclidean untuk pergerakan bebas.

# Bab 4: Representasi Pengetahuan dan Logika Proposisional

Representasi pengetahuan memungkinkan sistem cerdas menyimpan fakta serta aturan domain sehingga dapat melakukan inferensi otomatis. Logika proposisional merepresentasikan pernyataan deklaratif sebagai simbol proposisi bernilai benar atau salah yang dihubungkan operator logika seperti negasi, konjungsi, disjungsi, implikasi, dan biimplikasi.

Aturan inferensi klasik mencakup Modus Ponens, yaitu dari implikasi P -> Q dan fakta P maka dapat disimpulkan Q. Untuk pembuktian otomatis yang seragam, rumus logika biasanya diubah ke bentuk Conjunctive Normal Form (CNF) atau konjungsi dari klausa-klausa disjungsi.

Algoritma resolusi membuktikan suatu pernyataan dengan cara refutasi: menambahkan negasi dari tujuan yang ingin dibuktikan ke basis pengetahuan, lalu berulang kali menggabungkan pasangan klausa yang saling melengkapi hingga menghasilkan klausa kosong (kontradiksi).

# Bab 5: Dasar Pembelajaran Mesin

Pembelajaran mesin (machine learning) adalah pendekatan kecerdasan buatan yang memungkinkan sistem mempelajari pola dari data tanpa pemrograman aturan eksplisit untuk setiap kasus. Secara umum terdapat tiga paradigma utama pembelajaran mesin.

Pertama, supervised learning menggunakan dataset berlabel (pasangan masukan dan target keluaran) untuk menyelesaikan tugas klasifikasi maupun regresi. Contoh algoritmanya meliputi regresi logistik, pohon keputusan, random forest, dan support vector machine.

Kedua, unsupervised learning mengolah data tanpa label untuk menemukan struktur tersembunyi, seperti pengelompokan (clustering) dengan algoritma K-Means serta reduksi dimensi dengan PCA. Ketiga, reinforcement learning melatih agen melalui interaksi langsung dengan lingkungan menggunakan sinyal imbalan (reward) dan hukuman (penalty) untuk mempelajari kebijakan aksi optimal.

# Bab 6: Embedding, Cosine Similarity, dan Pipeline RAG

Retrieval-Augmented Generation (RAG) memperkaya model bahasa besar (LLM) dengan pengetahuan eksternal yang diambil secara dinamis pada saat kueri dijalankan, sehingga jawaban menjadi lebih akurat, mutakhir, dan dapat diverifikasi melalui sitasi sumber.

Tahap pengindeksan RAG dimulai dengan mengekstrak teks per halaman, memotong dokumen menjadi chunk berukuran sekitar 350 token dengan overlap 50 token, lalu mengubah setiap potongan menjadi vektor numerik berdimensi tetap menggunakan model embedding lokal seperti multilingual-e5-small (384 dimensi). Model keluarga E5 mensyaratkan awalan "passage: " untuk dokumen dan "query: " untuk pertanyaan.

Kemiripan antara vektor kueri dan vektor dokumen diukur menggunakan cosine similarity dengan rumus (a · b) / (||a|| ||b||), atau cosine distance (1 - similarity) pada indeks HNSW di PostgreSQL pgvector. Lima potongan paling relevan (top-5) disisipkan ke prompt sebagai data bernomor [1] hingga [5] agar LLM dapat menjawab dengan sitasi yang jelas.
