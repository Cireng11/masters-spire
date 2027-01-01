import type { DialogueTrigger } from '../types';

export const DIALOGUE_TEMPLATES: Record<DialogueTrigger, Record<string, string[]>> = {
  ON_ENTER_FLOOR: {
    DEFAULT: ['{hero}: "Lantai {floor}... tetap waspada, semuanya."'],
    Penakut: ['{hero}: "L-Lantai {floor}? Master, apa kita yakin tidak mundur saja?"'],
    Nekat: ['{hero}: "Lantai {floor}! Mana {enemy} yang paling kuat? Biar aku habisi dulu!"'],
    Loyal: ['{hero}: "Demi Master, aku akan menaklukkan Lantai {floor}!"'],
    Egois: ['{hero}: "Jangan sampai kalian menghambatku di Lantai {floor}."'],
    Jenius: ['{hero}: "Pola ancaman Lantai {floor} mulai terbaca. Ikuti ritmeku."'],
    Tabah: ['{hero}: "Lantai {floor} hanyalah ujian lain. Aku tak akan tumbang."'],
  },
  ON_LOW_HP: {
    DEFAULT: ['{hero}: "Ugh... lukaku cukup parah!"'],
    Penakut: ['{hero}: "Aku tak mau mati di sini! Tolong sembuhkan aku!"'],
    Nekat: ['{hero}: "Darah? Bagus! Sekarang aku baru pemanasan!"'],
    Loyal: ['{hero}: "Selama masih bernapas, aku tetap berdiri untuk Master."'],
    Egois: ['{hero}: "Healer! Apa kerjamu?! Sembuhkan aku sekarang!"'],
    Tabah: ['{hero}: "Belum... ini belum cukup untuk menjatuhkanku!"'],
  },
  ON_ALLY_DIED: {
    DEFAULT: ['{hero}: "{ally}... tidak! Kita harus membalasnya!"'],
    Penakut: ['{hero}: "{ally} baru saja mati... aku berikutnya, kan?!"'],
    Nekat: ['{hero}: "{enemy} sialan! Kau akan membayar nyawa {ally}!"'],
    Loyal: ['{hero}: "Pengorbanan {ally} tidak akan sia-sia. Maju demi Master!"'],
    Egois: ['{hero}: "{ally} terlalu lemah. Untung bukan aku."'],
    Tabah: ['{hero}: "Beristirahatlah, {ally}. Aku akan meneruskan perjuanganmu."'],
  },
  ON_SYNTHESIS_SACRIFICE: {
    DEFAULT: ['{hero}: "Maafkan aku, {ally}... kekuatanmu akan hidup di dalam diriku."'],
    Penakut: ['{hero}: "Apakah... apakah suatu hari aku juga akan dikorbankan seperti {ally}?"'],
    Loyal: ['{hero}: "Jika ini kehendak Master, aku menerima kekuatan {ally} tanpa ragu."'],
    Egois: ['{hero}: "Akhirnya {ally} berguna juga untuk memperkuatku."'],
  },
  ON_VICTORY: {
    DEFAULT: ['{hero}: "Lantai {floor} berhasil ditaklukkan. Kita masih hidup."'],
    Penakut: ['{hero}: "Kita selamat dari Lantai {floor}... syukurlah..."'],
    Nekat: ['{hero}: "Hahaha! Lantai {floor} terlalu mudah! Lanjut ke atas!"'],
    Loyal: ['{hero}: "Kemenangan di Lantai {floor} kami persembahkan untuk Master."'],
    Jenius: ['{hero}: "Hasil yang sesuai perhitungan. Lantai {floor} selesai."'],
  },
};
