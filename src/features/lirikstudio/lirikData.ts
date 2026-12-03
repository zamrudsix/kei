/** Data pilihan untuk Lirik Studio (bahasa, kategori → genre, mood, vokal, spoken word, suasana). */

export interface Option {
  value: string;
  label: string;
  /** keterangan untuk AI (Inggris, ringkas) */
  hint?: string;
}

export const LANGUAGES: Option[] = [
  { value: 'English', label: 'English' },
  { value: 'Indonesian', label: 'Bahasa Indonesia' },
  { value: 'Javanese', label: 'Bahasa Jawa' },
  { value: 'Sundanese', label: 'Bahasa Sunda' },
  { value: 'Malay', label: 'Bahasa Melayu' },
  { value: 'Arabic', label: 'العربية (Arab)' },
  { value: 'Latin', label: 'Latin' },
  { value: 'Spanish', label: 'Español' },
  { value: 'Portuguese', label: 'Português' },
  { value: 'French', label: 'Français' },
  { value: 'German', label: 'Deutsch' },
  { value: 'Italian', label: 'Italiano' },
  { value: 'Japanese', label: '日本語 (Jepang)' },
  { value: 'Korean', label: '한국어 (Korea)' },
  { value: 'Mandarin Chinese', label: '中文 (Mandarin)' },
  { value: 'Hindi', label: 'हिन्दी (Hindi)' },
  { value: 'Thai', label: 'ไทย (Thailand)' },
  { value: 'Tagalog', label: 'Tagalog' },
];

export interface Category {
  id: string;
  label: string;
  genres: string[];
}

export const CATEGORIES: Category[] = [
  {
    id: 'religi',
    label: 'Religi & Devosi (Islami • Kristen • Katolik)',
    genres: [
      'Misa Klasik (Katolik)',
      'Gregorian Chant',
      'Himne Gereja',
      'Kidung Jemaat',
      'Worship Kontemporer',
      'Gospel',
      'Lagu Rohani Kristen',
      'Sholawat Pop',
      'Qasidah Modern',
      'Nasyid',
      'Hadroh / Rebana',
      'Lagu Natal',
      'Lagu Ramadan',
    ],
  },
  {
    id: 'pop',
    label: 'Pop & Ballad',
    genres: ['Pop Ballad', 'Pop Indonesia', 'Acoustic Pop', 'Pop Rock', 'Indie Pop', 'Synth-pop', 'City Pop', 'Dream Pop', 'K-Pop Style', 'Power Ballad'],
  },
  {
    id: 'rock',
    label: 'Rock & Metal',
    genres: ['Rock', 'Alternative Rock', 'Pop Punk', 'Punk Rock', 'Hard Rock', 'Heavy Metal', 'Grunge', 'Emo', 'Post-Rock', 'Progressive Rock'],
  },
  {
    id: 'hiphop',
    label: 'Hip-Hop & R&B',
    genres: ['Hip-Hop', 'Boom Bap', 'Trap', 'Drill', 'Rap Indonesia', 'Lo-fi Hip-Hop', 'R&B', 'Neo-Soul'],
  },
  {
    id: 'edm',
    label: 'EDM & Dance',
    genres: ['House', 'Deep House', 'Techno', 'Trance', 'Future Bass', 'Synthwave', 'Drum & Bass', 'Phonk', 'Electro-Pop', 'Disco'],
  },
  {
    id: 'nusantara',
    label: 'Tradisional & Nusantara',
    genres: ['Dangdut', 'Dangdut Koplo', 'Campursari', 'Keroncong', 'Gamelan Pop', 'Pop Sunda', 'Pop Jawa', 'Jaipong', 'Pop Batak', 'Pop Minang', 'Melayu', 'Tarling'],
  },
  {
    id: 'folk',
    label: 'Folk, Country & Akustik',
    genres: ['Folk', 'Singer-Songwriter', 'Country', 'Americana', 'Bluegrass', 'Celtic Folk', 'Acoustic Campfire'],
  },
  {
    id: 'jazz',
    label: 'Jazz, Blues & Soul',
    genres: ['Smooth Jazz', 'Bossa Nova', 'Swing', 'Blues', 'Soul', 'Funk', 'Jazz Lounge'],
  },
  {
    id: 'reggae',
    label: 'Reggae & Latin',
    genres: ['Reggae', 'Ska', 'Dub', 'Reggaeton', 'Latin Pop', 'Salsa', 'Bachata'],
  },
  {
    id: 'cinematic',
    label: 'Sinematik & Klasik',
    genres: ['Orchestral Cinematic', 'Epic Trailer', 'Piano Ballad', 'Chamber Pop', 'Opera Pop', 'Soundtrack Film', 'Neoclassical'],
  },
  {
    id: 'anak',
    label: 'Anak & Keluarga',
    genres: ['Lagu Anak', 'Nina Bobo (Lullaby)', 'Lagu Ulang Tahun', 'Lagu Keluarga'],
  },
];

export const MOODS: string[] = [
  'Sendu / Melankolis',
  'Syahdu / Khusyuk',
  'Harapan / Optimis',
  'Syukur / Bahagia',
  'Ceria / Riang',
  'Semangat / Energik',
  'Romantis',
  'Galau / Patah Hati',
  'Nostalgia / Rindu',
  'Tenang / Damai',
  'Dramatis / Epik',
  'Marah / Intens',
  'Gelap / Misterius',
];

export const VOCALS: Option[] = [
  { value: 'Bebas', label: 'Bebas (AI memilih)', hint: 'no preference, choose what fits best' },
  { value: 'Pria', label: 'Pria', hint: 'solo male vocal' },
  { value: 'Wanita', label: 'Wanita', hint: 'solo female vocal' },
  { value: 'Duet', label: 'Duet', hint: 'male and female duet; mark lines with [Male Vocal] / [Female Vocal] and use [Both] for harmonised parts' },
  { value: 'Paduan Suara', label: 'Paduan Suara / Koor', hint: 'choir / vocal ensemble with a lead; mark choir lines with [Choir]' },
  { value: 'Grup', label: 'Grup / Vokal Harmoni', hint: 'group vocals with tight harmonies and gang vocals' },
];

export const SPOKEN: Option[] = [
  { value: 'none', label: 'Tanpa spoken word' },
  { value: 'intro', label: 'Spoken word di Intro', hint: 'a short spoken-word intro (2–4 lines) tagged [Spoken Word]' },
  { value: 'bridge', label: 'Spoken word di Bridge', hint: 'a spoken-word bridge (3–5 lines) tagged [Spoken Word] over soft instrumentation' },
  { value: 'outro', label: 'Spoken word di Outro', hint: 'a short spoken-word outro (2–4 lines) tagged [Spoken Word]' },
  { value: 'intro-outro', label: 'Intro + Outro', hint: 'spoken-word intro and spoken-word outro, each tagged [Spoken Word]' },
  { value: 'verse', label: 'Spoken word di Verse (puitis)', hint: 'verses are delivered as spoken-word poetry, only the chorus is sung' },
];

export const SPOKEN_NOTE: Record<string, string> = {
  none: 'Tidak ada bagian yang diucapkan.',
  intro: 'Pembuka berupa ucapan singkat sebelum lagu mulai.',
  bridge: 'Bagian bridge dibacakan, musik mengecil.',
  outro: 'Penutup lagu dibacakan pelan.',
  'intro-outro': 'Dibuka dan ditutup dengan ucapan.',
  verse: 'Verse dibacakan puitis, hanya chorus yang dinyanyikan.',
};

export const ATMOSPHERES: Option[] = [
  { value: 'Bebas', label: 'Bebas', hint: '' },
  { value: 'Intim', label: 'Intim / Akustik', hint: 'intimate, close-mic, stripped back and personal' },
  { value: 'Epik', label: 'Epik / Sinematik', hint: 'epic, cinematic, big dynamic build with wide production' },
  { value: 'Live', label: 'Live / Panggung', hint: 'live concert feel with crowd energy and room ambience' },
  { value: 'Sakral', label: 'Sakral / Khidmat', hint: 'sacred, reverent, cathedral reverb and solemn pacing' },
  { value: 'Lofi', label: 'Santai / Lo-fi', hint: 'relaxed lo-fi warmth, tape saturation, laid-back groove' },
  { value: 'Nostalgia', label: 'Nostalgia Retro', hint: 'vintage warmth, retro production, analog character' },
  { value: 'Gelap', label: 'Gelap / Atmosferik', hint: 'dark, moody, atmospheric textures and low-end weight' },
  { value: 'Cerah', label: 'Cerah / Sunrise', hint: 'bright, uplifting, sunlit and airy production' },
  { value: 'Pesta', label: 'Pesta / Dance Floor', hint: 'club-ready, punchy drums, danceable energy' },
];
