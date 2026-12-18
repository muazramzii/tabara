# Tabara: Workflow Modul dan Fungsi Butang

Disusun daripada kod dalam branch `upgrade/sdk-58` (termasuk perubahan yang belum di-commit).

## 1. Workflow modul

```mermaid
flowchart TD
    W[Welcome] --> SU[Sign up]
    W --> LI[Log in]
    LI --> FP[Lupa kata laluan] --> RP[Reset password] --> H
    SU --> OB[Onboarding]
    SU -. Google / Facebook .-> OB
    LI -. Google / Facebook .-> OB
    OB --> H
    LI --> H

    subgraph TAB[Tab bawah]
        H[Home]
        HI[History]
        A[Add]
        E[Expenses]
        K[Kapy]
    end

    H --> SB[Set baki]
    H --> BU[Budgets]
    H --> NO[Notifications]
    H --> PR[Profile]
    E --> BU
    E --> K
    PR -- Log out / Delete account --> W
```

## 2. Aliran satu transaksi

```mermaid
flowchart LR
    A[Add: taip atau scan resit] --> DB[(Database: transactions)]
    S[Set baki / gaji masuk] --> DB
    K[Kapy: kad Confirm] --> DB
    DB --> H[Home: baki, streak, budget]
    DB --> HI[History]
    DB --> E[Expenses: carta]
    DB --> N[Notifications]
    HI -- Delete --> DB
```

**Kiraan**
- Baki semasa = semua duit masuk tolak semua duit keluar, dibawa dari bulan ke bulan.
- "Income this month" = gaji dalam Profile atau gaji yang direkod (yang lebih besar), tambah pendapatan lain bulan ini.
- "Spent this month" = perbelanjaan bulan ini, tidak termasuk simpanan dan pelarasan baki.

## 3. Modul dan fungsi butang

### 3.1 Welcome
| Butang | Fungsi |
|---|---|
| Get started | Buka Sign up |
| I already have an account | Buka Log in |

### 3.2 Sign up
| Butang | Fungsi |
|---|---|
| Ikon mata | Tunjuk atau sorok kata laluan |
| Sign up | Semak nama, email, kekuatan dan padanan kata laluan, kemudian buat akaun. Terus ke Onboarding, atau minta sahkan email dulu |
| Google / Facebook | Daftar atau log masuk dengan akaun tu |
| Log in (pautan bawah) | Pergi ke Log in |

### 3.3 Log in
| Butang | Fungsi |
|---|---|
| Ikon mata | Tunjuk atau sorok kata laluan |
| Forgot password? | Buka Lupa kata laluan |
| Log in | Masuk ke Home |
| Google / Facebook | Masuk dengan akaun tu. Kalau gaji dah diset, terus ke Home |
| Sign up (pautan bawah) | Pergi ke Sign up |

### 3.4 Lupa kata laluan dan Reset password
| Butang | Fungsi |
|---|---|
| Send reset code | Hantar kod 6 digit ke email |
| Set new password | Sahkan kod dan tukar kata laluan, kemudian ke Home |
| Send again | Balik ke skrin hantar kod |
| Log in | Balik ke Log in |

### 3.5 Onboarding
| Butang | Fungsi |
|---|---|
| Finish setup | Simpan gaji bulanan dan sasaran simpanan (sasaran tak boleh lebih daripada gaji) |

### 3.6 Home
| Butang | Fungsi |
|---|---|
| Ikon loceng | Buka Notifications. Titik merah muncul bila ada amaran |
| Gambar capybara (atas kanan) | Buka Profile |
| Set current balance | Muncul kalau baki belum pernah diset |
| Adjust balance | Betulkan baki bila tak sama dengan duit sebenar |
| Yes, add it | Rekod gaji bulan ini |
| Not yet | Tutup soalan gaji buat sementara |
| Add | Buka tab Add |
| Budgets | Buka Monthly budgets |
| Ask Kapy | Buka tab Kapy |
| Check progress | Buka tab Expenses |
| See all | Buka History (muncul bila lebih 4 transaksi) |
| Add transaction | Muncul bila belum ada transaksi |
| Try again | Muncul bila data gagal dimuat |

### 3.7 Set baki (Current balance)
| Butang | Fungsi |
|---|---|
| Anak panah balik | Kembali ke Home |
| Yes, it's in / Not yet | Nyatakan sama ada gaji dah termasuk dalam jumlah (muncul bila gaji bulan ni belum direkod) |
| Save balance | Rekod pelarasan supaya baki sama dengan jumlah yang ditaip |

### 3.8 Add
| Butang | Fungsi |
|---|---|
| Expense / Income | Pilih jenis transaksi |
| Scan a receipt | Pilih Take photo atau Choose from gallery. Kalau bacaan jelas, transaksi **terus disimpan** dengan gambar resit dilampirkan, dan muncul dalam History. Butang Undo padam semula, View in History buka senarai. Kalau jumlah tak terbaca atau gambar kabur, ia tak disimpan: borang diisi dan kau semak dulu |
| Attach a photo (Expense sahaja, pilihan) | Ambil gambar atau pilih dari galeri sebagai bukti. Disimpan bersama transaksi. Butang X buang gambar sebelum simpan |
| When (tarikh) | Today, Yesterday, atau pilih dalam kalendar. Tarikh akan datang tak boleh. Close untuk tutup |
| Category | Buka senarai kategori. Close untuk tutup |
| Save transaction / Save income | Simpan ke database, kemudian ke Home |

### 3.9 History
| Butang | Fungsi |
|---|---|
| Kotak carian | Cari ikut kategori, nota atau jumlah. Butang X untuk kosongkan |
| Latest / Needs / Wants | Tapis senarai |
| Ikon resit pada baris | Transaksi tu ada gambar resit |
| Tekan satu transaksi | Pilih View receipt (kalau ada gambar), Delete (padam terus, gambar sekali) atau Cancel |

Tiada fungsi edit. Untuk betulkan transaksi, padam dan masukkan semula.

### 3.10 Expenses
| Butang | Fungsi |
|---|---|
| Butang bulan | Tukar bulan (5 bulan terkini) |
| Ask Kapy about this | Buka tab Kapy |
| Manage | Buka Monthly budgets |
| Add transaction | Muncul bila bulan tu tiada perbelanjaan |

### 3.11 Kapy
| Butang | Fungsi |
|---|---|
| Soalan pantas (4) | Hantar soalan tu terus |
| Ikon klip | Ambil atau pilih gambar resit untuk Kapy baca |
| Anak panah hantar | Hantar mesej |
| Confirm | Simpan transaksi yang Kapy cadangkan |
| Cancel | Tak simpan |
| Try again | Muncul bila simpan gagal |

Confirm, Cancel dan Try again hanya berfungsi selepas server Kapy baharu di-deploy. Server lama rekod terus tanpa tanya, dan tak terima data kewangan daripada app baharu.

### 3.12 Monthly budgets
| Butang | Fungsi |
|---|---|
| Anak panah balik | Kembali |
| Kotak had setiap kategori | Taip had bulanan, kosong bermaksud tiada had |
| Save budgets | Simpan semua had |

### 3.13 Notifications
| Butang | Fungsi |
|---|---|
| Anak panah balik | Kembali |

Amaran dikira sendiri: gaji belum diset, sasaran simpanan tercapai, perbelanjaan lebih 80% daripada bajet, melebihi bajet, atau satu kategori melebihi had.

### 3.14 Profile
| Butang | Fungsi |
|---|---|
| Anak panah balik | Kembali |
| Nama / ikon pensel | Tukar nama (Save atau Cancel) |
| Save setup | Simpan gaji dan sasaran simpanan |
| Suis peringatan | Hidup atau matikan peringatan harian |
| Change time | Pilih masa peringatan (Save atau Cancel) |
| Log out | Sahkan, kemudian keluar |
| Delete my account | Kena taip DELETE, kemudian Delete forever. Akaun dan semua data hilang terus |

Level, streak dan pencapaian hanya paparan, bukan butang.

### 3.15 Popup streak
Muncul bila streak bertambah. Tutup sendiri, atau tekan untuk tutup.

## 4. Keadaan semasa

- Server Kapy baharu belum di-deploy.
- Set baki belum pernah disimpan dalam database.
- Fungsi butang di atas diambil daripada kod. Ia belum diuji satu per satu pada telefon.
- Mesej bila peringatan disekat sebut "Android", walaupun pada iPhone.
