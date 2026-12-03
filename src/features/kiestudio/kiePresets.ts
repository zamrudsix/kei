/**
 * Preset style, booster, tag lirik, dan acak ramuan untuk Kie Studio.
 * Diport dari poncomodslagu v1.14.0 (renderer.js).
 */

export const LYRIC_TAGS: string[] = ['[Intro]', '[Verse]', '[Pre-Chorus]', '[Chorus]', '[Bridge]', '[Hook]', '[Instrumental]', '[Guitar Solo]', '[Drop]', '[Whisper]', '[Spoken]', '[Outro]'];

const SUF: Record<string, string> = {
  'Viral': 'modern polished mix, punchy low end, wide stereo, instantly memorable hook within 15 seconds, fresh original melody and chord progression',
  'Jazz': 'authentic live-room feel, warm natural tone, tasteful improvised phrasing, rich original harmony, clean balanced mix',
  'Reggae': 'organic live band feel, deep warm bass, tight pocket groove, catchy original melody, clean spacious mix',
  'Pop': 'radio-ready polished mix, catchy original hook, layered harmonies, clear expressive lead vocal',
  'Hip-hop & R&B': 'tight punchy drums, clean vocal-forward mix, memorable original hook, fresh melodic ideas',
  'EDM': 'festival-grade powerful mix, tight low end, tension build into a big drop, original lead sound design',
  'Rock': 'live band energy, tight dynamic drums, expressive lead vocal, memorable original riff and hook',
  'Nusantara': 'authentic traditional instrument tones, groovy live feel, catchy original melody, clean vocal-forward mix',
  'Religi & Chill': 'warm sincere atmosphere, clear expressive vocal, soft dynamic build, clean balanced mix'
};

/** [nama, inti style, kategori] */
const CORE: Array<[string, string, string]> = [
  // [nama, inti style (detail), kategori]
  ['Slowed + Reverb','Slowed and reverb, 68 BPM, A minor, dreamy washed-out female vocal with long hall reverb, warm detuned pads, soft sub bass, muffled lo-fi drums, melancholic late-night mood','Viral'],
  ['Sped Up Nightcore','Sped-up nightcore pop, 165 BPM, bright pitched-up vocal, sparkling synth plucks, bouncy kick and claps, euphoric major-key hook, high-energy','Viral'],
  ['Phonk Drift','Brazilian phonk, 135 BPM, D minor, rolling cowbell melody, distorted 808 sub, crisp hi-hat rolls, chopped dark vocal texture, aggressive drift energy','Viral'],
  ['Amapiano','Amapiano, 112 BPM, deep log drum bassline, shaker and soft percussion, jazzy Rhodes chords, airy pads, smooth laid-back vocal, sunset groove','Viral'],
  ['Afrobeats','Afrobeats, 104 BPM, bouncy percussion, talking drum, clean guitar plucks, warm sub bass, sunny call-and-response vocals, feel-good dance groove','Viral'],
  ['City Pop','City pop, 108 BPM, slap bass, glossy FM electric piano, bright brass stabs, crisp funk guitar, silky vocal, nostalgic neon night drive','Viral'],
  ['DJ Remix Viral','Viral club remix, 128 BPM, punchy kick, rolling bassline, catchy plucked synth hook, riser into big drop, short vocal chops, dance-challenge energy','Viral'],
  ['Hyperpop','Hyperpop, 150 BPM, glitchy stuttering synths, pitched-up vocal layers, distorted 808, bright supersaw bursts, playful chaotic energy, sharp transitions','Viral'],
  ['Jersey Club','Jersey club, 140 BPM, rapid kick pattern, chopped vocal phrases, bouncy snare, deep bass hits, playful energetic dance feel','Viral'],
  ['Melodic Rap','Melodic trap rap, 140 BPM, auto-tuned emotive vocal, plucked guitar loop, hard 808 slides, airy pads, crisp hi-hats, confident yet vulnerable mood','Viral'],
  ['Brazilian Funk','Brazilian funk, 130 BPM, tamborzao drum pattern, heavy sub bass, chanted hook, sharp claps, club party energy','Viral'],
  ['Cinematic Epic','Epic cinematic, 90 BPM, D minor, huge taiko drums, soaring strings, brass swells, powerful choir, long emotional build to a heroic climax','Viral'],
  ['Sad Piano Ballad','Emotional piano ballad, 65 BPM, close-mic grand piano, slow string swells, raw breathy vocal, dynamic build to a big heartfelt chorus','Viral'],
  ['Dreamy Indie','Dreamy indie pop, 95 BPM, shimmering reverb guitars, soft drum machine, warm bass, airy intimate vocal, bedroom-pop nostalgia','Viral'],
  ['Dangdut Viral Remix','Modern dangdut EDM remix, 132 BPM, koplo kendang pattern, suling hook, punchy bass, festive drop, joget party energy, expressive vocal','Viral'],
  ['Pop Galau Viral','Modern emotional Indonesian pop, 78 BPM, soft piano and acoustic guitar, airy strings, heartfelt vocal with a catchy singalong chorus, cinematic build','Viral'],

  ['Smooth Jazz','Smooth jazz, 85 BPM, mellow saxophone lead, Rhodes piano, soft brushed drums, round upright bass, relaxed late-night lounge','Jazz'],
  ['Jazz Ballad','Slow jazz ballad, 60 BPM, warm piano trio, upright bass, soft brushes, intimate close-mic vocal, candlelight mood','Jazz'],
  ['Bossa Nova','Bossa nova, 100 BPM, nylon guitar syncopation, gentle brush drums, soft flute, breathy vocal, sunny cafe afternoon','Jazz'],
  ['Swing Jazz','Swing jazz, 140 BPM, walking bass, bright brass section, driving swing drums, call-and-response horns, vintage dance hall energy','Jazz'],
  ['Big Band','Big band jazz, 150 BPM, full brass and woodwinds, punchy horn hits, tight rhythm section, grand lively arrangement','Jazz'],
  ['Acid Jazz','Acid jazz, 105 BPM, funky bass groove, wah guitar, tight drums, warm Rhodes, cool urban vibe, smooth vocal','Jazz'],
  ['Latin Jazz','Latin jazz, 120 BPM, congas and timbales, bright piano montuno, muted trumpet, fiery syncopated rhythm','Jazz'],
  ['Jazz Fusion','Jazz fusion, 110 BPM, intricate electric bass, synth solos, tight complex drums, virtuosic interplay, energetic and modern','Jazz'],
  ['Gypsy Jazz','Gypsy jazz, 150 BPM, fast acoustic guitar picking, swinging violin, upright bass, lively street cafe energy','Jazz'],
  ['Lo-fi Jazz Hop','Lo-fi jazz hop, 80 BPM, dusty drum loop, mellow jazz chords, vinyl crackle, soft upright bass, cozy study chill','Jazz'],
  ['Vocal Jazz Lounge','Vocal jazz lounge, 75 BPM, velvet female vocal, soft piano, muted trumpet, brushed snare, elegant bar mood','Jazz'],
  ['Neo Soul Jazz','Neo soul jazz, 90 BPM, lush electric piano, warm layered vocals, laid-back drum pocket, sensual groove','Jazz'],

  ['Roots Reggae','Roots reggae, 75 BPM, offbeat guitar skank, deep dub bass, one-drop drums, warm organ bubble, spiritual soulful vocal','Reggae'],
  ['Reggae Pop','Reggae pop, 90 BPM, sunny offbeat guitar, catchy sing-along melody, light organ bubble, beach feel-good, bright vocal','Reggae'],
  ['Reggae Santai','Relaxed reggae, 85 BPM, offbeat guitar, warm round bass, soft percussion, laid-back island vibe, mellow vocal','Reggae'],
  ['Reggae SKA','Reggae ska, 130 BPM, upbeat skank guitar, bright horn section, fast walking bass, danceable and joyful','Reggae'],
  ['Dancehall','Modern dancehall, 100 BPM, dembow-style riddim, heavy sub bass, vocal chants, sparkling synth stabs, party energy','Reggae'],
  ['Reggaeton','Reggaeton, 95 BPM, dembow beat, latin guitar, catchy hook, warm bass, sensual summer vibe','Reggae'],
  ['Dub Reggae','Dub reggae, 70 BPM, heavy echo and reverb, deep sub bass, sparse skank, hypnotic spacey effects','Reggae'],
  ['Lovers Rock','Lovers rock reggae, 78 BPM, smooth romantic vocal, soft organ, gentle bass, tender groove','Reggae'],
  ['Tropical Reggae','Tropical reggae, 88 BPM, steel drum, ukulele, warm bass, sunset beach, breezy vocal','Reggae'],
  ['Reggae Rock','Reggae rock, 100 BPM, crunchy guitar riffs with offbeat skank, driving drums, energetic vocal','Reggae'],

  ['Synth-pop','Synth-pop, 118 BPM, shimmering analog synths, punchy drum machine, pulsing bass, catchy chorus, bright vocal','Pop'],
  ['Dream Pop','Dream pop, 90 BPM, reverb-drenched guitars, floating airy vocal, soft pads, hazy romantic atmosphere','Pop'],
  ['K-pop Dance','K-pop dance, 122 BPM, tight rhythmic hooks, dynamic beat switch, polished layered vocals, bright synths, sharp drops','Pop'],
  ['Acoustic Pop','Acoustic pop, 92 BPM, strummed guitar, warm vocal, gentle percussion, heartfelt singalong chorus','Pop'],
  ['Power Ballad','Power ballad, 68 BPM, piano and strings, big emotional vocal, soaring chorus, climactic key change','Pop'],
  ['Pop Punk','Pop punk, 170 BPM, fast power chords, driving drums, shout-along chorus, youthful energy','Pop'],
  ['Electropop','Electropop, 120 BPM, glossy synths, pulsing bass, sleek female vocal, club-ready chorus','Pop'],
  ['Disco Pop','Disco pop, 118 BPM, groovy bassline, string stabs, funky guitar, glittering dancefloor','Pop'],
  ['Retro 80s Pop','80s pop, 110 BPM, gated reverb drums, analog synths, bright chorus, nostalgic','Pop'],
  ['Bubblegum Pop','Bubblegum pop, 125 BPM, sweet playful melody, bouncy synths, cheerful catchy hook','Pop'],

  ['Trap','Modern trap, 140 BPM, rolling hi-hats, booming 808, dark melodic loop, confident flow','Hip-hop & R&B'],
  ['Boom Bap','Boom bap hip-hop, 90 BPM, dusty drum break, jazzy chord loop, gritty bass, sharp lyrical flow','Hip-hop & R&B'],
  ['Lo-fi Hip-hop','Lo-fi hip-hop, 78 BPM, mellow keys, vinyl crackle, laid-back drums, chill study beat','Hip-hop & R&B'],
  ['Drill','Drill, 142 BPM, sliding 808s, sharp hi-hat triplets, dark piano, menacing atmosphere','Hip-hop & R&B'],
  ['Contemporary R&B','Contemporary R&B, 85 BPM, silky vocal, smooth 808s, airy pads, sensual groove','Hip-hop & R&B'],
  ['Neo Soul','Neo soul, 88 BPM, warm Rhodes, live drums, soulful layered vocal, organic groove','Hip-hop & R&B'],
  ['Old School Funk','Funk, 108 BPM, slap bass, wah guitar, tight horns, danceable groove','Hip-hop & R&B'],

  ['House','House, 124 BPM, four-on-the-floor kick, groovy bassline, piano stabs, filtered vocal chops, club energy','EDM'],
  ['Deep House','Deep house, 120 BPM, warm sub bass, soft pads, hypnotic groove, sunset lounge','EDM'],
  ['Tropical House','Tropical house, 100 BPM, marimba plucks, airy vocal chops, sunny chill drop','EDM'],
  ['Future Bass','Future bass, 150 BPM, supersaw chords, vocal chops, emotional wobbling drop','EDM'],
  ['Techno','Driving techno, 135 BPM, pounding kick, hypnotic synth loop, dark warehouse','EDM'],
  ['Trance','Uplifting trance, 138 BPM, soaring lead, rolling arpeggios, euphoric breakdown','EDM'],
  ['Drum and Bass','Drum and bass, 174 BPM, fast breakbeats, rolling bassline, energetic atmospheric pads','EDM'],
  ['Eurodance 90s','90s eurodance, 140 BPM, catchy synth hook, pumping beat, rap and sung chorus','EDM'],
  ['Synthwave','Synthwave, 100 BPM, retro analog arps, gated drums, neon night drive','EDM'],
  ['Hardstyle','Hardstyle, 150 BPM, distorted reverse-bass kick, euphoric lead, festival power','EDM'],
  ['Funkot','Funkot Indonesian hard house, 160 BPM, fast kick, pitched synth riff, party chants','EDM'],

  ['Pop Rock','Pop rock, 118 BPM, bright guitars, steady drums, singalong chorus','Rock'],
  ['Rock Anthem','Anthemic rock, 120 BPM, driving drums, crunchy guitars, stadium chorus','Rock'],
  ['Indie Rock','Indie rock, 112 BPM, jangly guitars, laid-back drums, earnest vocal','Rock'],
  ['Alternative Rock','Alternative rock, 125 BPM, heavy riffs, quiet-loud dynamic shifts, intense vocal','Rock'],
  ['Punk Rock','Punk rock, 180 BPM, fast power chords, raw drums, shouted vocals','Rock'],
  ['Hard Rock','Hard rock, 130 BPM, big riffs, gritty vocal, thunderous drums, guitar solo','Rock'],
  ['Emo Rock','Emo rock, 140 BPM, emotional vocal, melodic guitars, cathartic build','Rock'],
  ['Shoegaze','Shoegaze, 100 BPM, wall of fuzzy guitars, buried dreamy vocal','Rock'],
  ['Country Pop','Country pop, 105 BPM, twangy guitar, banjo, warm vocal, singalong hook','Rock'],
  ['Blues Rock','Blues rock, 95 BPM, soulful guitar bends, shuffle groove, gritty vocal','Rock'],

  ['Koplo Jawa','Dangdut koplo, 140 BPM, kendang ketipung groove, suling hook, groovy bass, energetic Javanese vocal','Nusantara'],
  ['Dangdut Remix DJ','Dangdut remix DJ, 135 BPM, koplo kendang, EDM drop, bass heavy, joget energy','Nusantara'],
  ['Koplo Reggae','Koplo reggae fusion, 100 BPM, kendang with offbeat skank, suling, relaxed joget','Nusantara'],
  ['Campursari','Campursari, 85 BPM, gamelan, keyboard, kendang, soft emotional Javanese vocal','Nusantara'],
  ['Dangdut Klasik','Classic Indonesian dangdut, 100 BPM, tabla, mandolin, flute, nostalgic vocal','Nusantara'],
  ['Pop Jawa Galau','Sad Javanese pop ballad, 72 BPM, acoustic guitar, strings, heartbroken vocal','Nusantara'],
  ['Keroncong','Keroncong, 80 BPM, ukulele cak and cuk, flute, cello, vintage warm vocal','Nusantara'],
  ['Gamelan Fusion','Gamelan fusion, 95 BPM, bonang, gender, modern electronic beat, cinematic','Nusantara'],
  ['Pop Sunda','Pop Sunda, 90 BPM, kacapi suling, gentle kendang, sweet vocal, serene highland mood','Nusantara'],
  ['Jaipong','Jaipong, 120 BPM, energetic kendang Sunda, rebab, lively dance rhythm','Nusantara'],
  ['Pop Melayu','Pop Melayu, 88 BPM, accordion, gambus, soft drums, romantic nostalgic vocal','Nusantara'],
  ['Pop Indonesia Galau','Indonesian pop ballad, 70 BPM, piano, strings, emotional heartbreak vocal','Nusantara'],
  ['Akustik Senja','Acoustic indie folk, 78 BPM, fingerpicked guitar, soft vocal, golden hour mood','Nusantara'],
  ['Hip-hop Jawa','Boom bap hip-hop, 90 BPM, Javanese rap flow, kendang samples, gritty bass','Nusantara'],

  ['Worship Ballad','Emotional uplifting contemporary Christian worship ballad, 70 BPM, 4/4, powerful mature male tenor vocal, warm soulful expressive delivery, heartfelt devotional atmosphere, beautiful grand piano introduction, gentle acoustic guitar arpeggios, lush atmospheric pads, warm melodic bass, emotional electric guitar swells, rich cinematic orchestral strings, organic live worship drums, intimate melodic verses, powerful unforgettable anthemic chorus, beautiful layered backing vocals, gradual dynamic crescendo, passionate soaring worship bridge, majestic final chorus with full band and rich harmonies, joyful hopeful heavenly atmosphere, polished modern Christian worship production, clear natural English pronunciation, completely original melody and composition.','Religi & Chill'],
  ['Gospel Choir','Joyful uplifting traditional gospel choir celebration, 104 BPM, 4/4, powerful soulful lead vocal with a large mixed gospel choir, energetic call-and-response, warm Hammond B3 organ swells, bright acoustic piano, tight handclaps and foot stomps, warm walking bass, live drum kit with crisp snare, subtle brass stabs, rich layered backing vocals, soulful ad-libs and vocal runs, building energy verse by verse, explosive singalong chorus, key change before the final chorus, joyful victorious heavenly atmosphere, polished live church recording production, clear natural English pronunciation, completely original melody and composition.','Religi & Chill'],
  ['Worship Anthem','Worship anthem, 76 BPM, big drums, soaring guitars, congregation singalong','Religi & Chill'],
  ['Qasidah Modern','Modern qasidah pop, 90 BPM, rebana frame drum, oud, warm choir, devotional','Religi & Chill'],
  ['Sholawat Modern','Modern sholawat, 80 BPM, soft rebana, warm strings, gentle choir, peaceful devotion','Religi & Chill'],
  ['Nasyid','Nasyid, 95 BPM, layered harmonies, light hand percussion, uplifting','Religi & Chill'],
  ['Lo-fi Hujan','Lo-fi chill, 70 BPM, rain ambience, mellow keys, vinyl crackle, dreamy','Religi & Chill'],
  ['Ambient Relax','Ambient, 60 BPM, soft evolving pads, gentle piano, calm and spacious, meditation','Religi & Chill'],
  ['Piano Instrumental','Solo piano instrumental, 70 BPM, emotional, gentle dynamics, cinematic and intimate','Religi & Chill']
];

export type StylePreset = [name: string, text: string, category: string];
/** Preset yang sudah lengkap (sudah memuat produksi, struktur & "original melody") — dipakai apa adanya tanpa akhiran kategori. */
const FULL_PRESETS = new Set(['Worship Ballad', 'Gospel Choir']);

export const PRESETS: StylePreset[] = CORE.map(([n, c, k]): StylePreset => [n, FULL_PRESETS.has(n) ? c : `${c}, ${SUF[k]}`, k]);

export const BOOST: Array<[string, string]> = [
  ['Hook 15 detik', 'instantly memorable hook within the first 15 seconds'],
  ['Melodi orisinal', 'completely original melody and chord progression, unique signature sound'],
  ['Vokal ekspresif', 'clear expressive lead vocal with natural emotion and tasteful harmonies'],
  ['Build → Drop', 'dynamic arrangement with tension build and a satisfying drop'],
  ['Mix premium', 'studio-grade polished mix, wide stereo, punchy low end, crisp clean highs'],
  ['Aransemen berlapis', 'layered arrangement with evolving textures and surprising transitions'],
  ['Intro unik', 'distinctive attention-grabbing intro'],
  ['Bridge emosional', 'emotional bridge that lifts into a powerful final chorus']
];

export const NEG_FRESH = 'generic, cliche melody, stock loop, copied melody, muddy mix, off-key, harsh distortion, robotic vocal, thin sound';

export const PRESET_CATS: string[] = ['Semua', ...new Set(PRESETS.map((p) => p[2]))];

export const ROLL = {
  genre: ['Dangdut koplo', 'Campursari', 'Javanese pop ballad', 'Keroncong', 'Gamelan fusion', 'Acoustic folk', 'Lo-fi chill', 'Reggae', 'Synthwave', 'Pop rock', 'Modern R&B', 'Country', 'Festival EDM', 'Jazz ballad'],
  mood: ['nostalgic', 'euphoric', 'melancholic', 'dreamy', 'energetic', 'romantic', 'epic', 'mysterious', 'warm', 'rebellious'],
  inst: ['kendang', 'suling', 'gamelan bonang', 'piano', 'acoustic guitar', 'string section', 'synth pads', 'electric bass', 'ukulele', 'saxophone', 'mandolin', 'brass section'],
  tempo: [68, 74, 82, 90, 100, 110, 120, 128, 140],
  voc: ['warm male vocal', 'soft female vocal', 'powerful female vocal', 'raspy male vocal', 'airy vocal', 'duet vocals', 'choir backing vocals']
};
