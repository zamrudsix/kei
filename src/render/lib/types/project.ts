export type BackgroundType = 'single-image' | 'multi-image' | 'single-video' | 'multi-video';
export type ScaleMode = 'cover' | 'contain' | 'stretch';
export type TransitionType = 'cut' | 'crossfade' | 'fade' | 'zoom' | 'slide-left' | 'slide-right';

export type BackgroundMotionEffect = 
  | 'none' 
  | 'random' 
  | 'ken-burns' 
  | 'zoom-in' 
  | 'zoom-out' 
  | 'pan-left' 
  | 'pan-right' 
  | 'pan-up' 
  | 'pan-down' 
  | 'wobble';

export interface CropRect {
  x: number;      // normalized 0.0 - 1.0 (relative to natural media width)
  y: number;      // normalized 0.0 - 1.0 (relative to natural media height)
  width: number;  // normalized 0.0 - 1.0
  height: number; // normalized 0.0 - 1.0
}

export interface BackgroundItem {
  id: string;
  name: string;
  type: 'image' | 'video';
  url: string;
  file?: File;
  filePath?: string;
  fileModifiedAt?: number;
  duration?: number;
  trimStart?: number;
  trimEnd?: number;
  crop?: CropRect;
  motionEffect?: BackgroundMotionEffect;
}

export interface BackgroundConfig {
  type: BackgroundType;
  items: BackgroundItem[];
  transition: TransitionType;
  transitionDuration: number;
  scaleMode: ScaleMode;
  brightness: number; // 0.0 to 2.0, default 1.0
  followBeat: boolean;
  beatSensitivity: number;
  motionEffect?: BackgroundMotionEffect;
  motionIntensity?: number;
}

export type ParticlePreset = 
  | 'Classic Particle Visualizer'
  | 'Floating Particles'
  | 'Galaxy Particles'
  | 'Starfield Particles'
  | 'Firefly Particles'
  | 'Neon Particle Explosion'
  | 'Audio Reactive Particles'
  | 'Circular Particle Ring'
  | 'Particle Waveform'
  | 'Particle Spectrum'
  | '3D Particle Sphere'
  | 'Particle Tunnel'
  | 'Cosmic Dust Particles'
  | 'Sparkle Particles'
  | 'Snowfall Particles'
  | 'Rain Particles'
  | 'Fire Particles'
  | 'Smoke Particles'
  | 'Water Bubble Particles'
  | 'Magic Dust Particles'
  | 'Glowing Orb Particles'
  | 'DNA Particle Animation'
  | 'Digital Matrix Particles'
  | 'Electric Spark Particles'
  | 'Rainbow Particle Flow'
  | 'Liquid Particle Flow'
  | 'Particle Vortex'
  | 'Particle Swarm'
  | 'Meteor Shower Particles'
  | 'Holographic Particle Field'
  | 'Aurora Particle Flow'
  | 'Plasma Particle Storm'
  | 'Golden Dust Particles'
  | 'Cyberpunk Particle Grid'
  | '3D Galaxy Spiral'
  | 'Magnetic Particle Field'
  | 'Particle Heartbeat'
  | 'Neon DNA Helix'
  | 'Quantum Particle Cloud'
  | 'Infinity Particle Loop'
  | 'Orbit Pulse'
  | 'Ring Burst'
  | 'Center Bloom'

  | 'floating-dust' 
  | 'confetti' 
  | 'bokeh' 
  | 'snow' 
  | 'sparks'
  | 'Bintik (Dust)'
  | 'Sparkles'
  | 'Stars'
  | 'Gentle Snow'
  | 'Salju'
  | 'Asap'
  | 'Percikan Api'
  | 'Kabut'
  | 'Hujan Neon'
  | 'Confetti'
  | 'NCS Particles'
  | 'Particles Rise'
  | 'Ponco Triangles'
  | 'Ponco Squares'
  | 'Ponco Diamonds'
  | 'Ponco Neon Dust'
  | 'Ponco Fireflies'
  | 'Ponco Galaxy Dust'
  | 'Ponco Rain Glow'
  | 'Ponco Spark Burst'
  | 'Ponco Lightning'
  | 'Ponco Snow'
  | 'Ponco Fire'
  | 'Particle Burst'
  | 'Vortex Particles'
  | 'Meteor Shower'
  | 'Orbit Dust'
  | 'Galaxy Dust'
  | 'Beat Spark'
  | 'Audio Sphere'
  | 'Frequency Swarm'
  | 'Beat Explosion'
  | 'Rising Bubbles'
  | 'Neon Fireflies'
  | 'Galaxy Spiral'
  | 'Shockwave Rings'
  | 'Magnetic Flow'
  | 'Bass Pulse'
  | 'Treble Sparkles'
  | 'Midrange Drift'
  | 'Particle Fountain'
  | 'Audio Cloud'
  | 'Waveform Dust'
  | 'Circular Burst'
  | 'Gravity Well'
  | 'Trail Comets'
  | 'Color Shift Swarm'
  | 'Interactive Orbit'
  | 'Music Note Rain'
  | 'EDM Laser Sparks'
  | 'EDM Bass Drop Burst'
  | 'EDM Neon Rain'
  | 'EDM Confetti Cannon'
  | 'EDM Strobe Dots'
  | 'EDM Rising Orbs'
  | 'EDM Light Streaks'
  | 'EDM Pixel Grid'
  | 'Reggae Rasta Orbs'
  | 'Reggae Floating Leaves'
  | 'Reggae Sun Dust'
  | 'Reggae Smoke Rise'
  | 'Reggae Bass Bubbles'
  | 'Reggae Gold Fireflies'
  | 'Reggae Island Sparks'
  | 'Reggae Wave Dots'
  | 'Jazz Bokeh Lights'
  | 'Jazz Smoke Wisps'
  | 'Jazz Gold Dust'
  | 'Jazz Music Notes'
  | 'Jazz Warm Embers'
  | 'Jazz Falling Petals'
  | 'Jazz Starlit Night'
  | 'Jazz Soft Rain'
  | 'Fireflies Blink'
  | 'Snow Crystals'
  | 'Sakura Storm'
  | 'Rain Ripples'
  | 'Meteor Shower'
  | 'Tornado Funnel'
  | 'Orbit Satellites'
  | 'Heart Balloons'
  | 'Bubble Pop'
  | 'Warp Starfield'
  | 'Sunbeam Motes'
  | 'Pulse Rings'
  | 'Matrix Digits'
  | 'Paper Ribbons'
  | 'Autumn Gust'
  | 'Pixel Drift'
  | 'Spark Fountain'
  | 'Magnet Swarm'
  | 'Sky Lanterns'
  | 'Glitch Squares'
  | 'Smoke Rings'
  | 'Aurora Wisps'
  | 'DNA Helix'
  | 'Dot Grid Shockwave'
  | 'Kaleido Shards';

export interface ParticleConfig {
  enabled: boolean;
  preset: ParticlePreset;
  count: number;
  size: number;
  speed: number;
  color: string;
  opacity: number;
  gravity: 'up' | 'down' | 'float' | 'radial';
  followBeat: boolean;
  beatSensitivity: number;
  bassSensitivity?: number;
  trebleSensitivity?: number;
  glow?: boolean;
  rainbow?: boolean;
  area?: { x: number; y: number; w: number };
}

export type SpectrumStyle = 
  | 'Classic Spectrum Visualizer'
  | 'Rainbow Equalizer Visualizer'
  | 'Circular Spectrum Visualizer'
  | 'Radial Spectrum Visualizer'
  | 'Neon Waveform Visualizer'
  | '3D Spectrum Visualizer'
  | 'Particle Visualizer'
  | 'Neon Tunnel Visualizer'
  | 'Line Waveform Visualizer'
  | 'Dot Matrix Visualizer'
  | 'Minimal Bars Visualizer'
  | 'Oscilloscope Visualizer'
  | 'Pulse Rings Visualizer'
  | 'Liquid Wave Visualizer'
  | 'Geometric Visualizer'
  | 'Fire Spectrum Visualizer'
  | 'Aurora Visualizer'
  | 'Orbit Visualizer'
  | '3D Wave Mesh Visualizer'
  | 'Laser Visualizer'
  | 'Plasma Wave Visualizer'
  | 'Galaxy Spectrum Visualizer'
  | 'Digital Glitch Visualizer'
  | 'DNA Audio Visualizer'
  | 'Infinity Loop Visualizer'
  | 'LED Wall Equalizer'
  | 'VU Meter Visualizer'
  | 'Holographic Spectrum Visualizer'
  | 'Electric Lightning Visualizer'
  | 'Water Ripple Visualizer'
  | 'Orbit Rings'
  | 'Pulse Spikes'
  | 'Frequency Ribbons'
  | 'Beat Orbs'
  | 'Sonic Ripple'

  // Legacy styles
  | 'bars' 
  | 'waveform' 
  | 'circular' 
  | 'radial-bars' 
  | 'center-bars' 
  | 'neon-wave' 
  | 'double-circular' 
  | 'digital-eq' 
  | 'dots-ring' 
  | 'pulse-rings'
  // Extended Styles List (96 styles)
  | 'Bars Round'
  | 'Bars Dense'
  | 'Octave Bars'
  | 'LED Classic'
  | 'LED Prism'
  | 'LED Mirror'
  | 'Lumi Bars'
  | 'Outline'
  | 'Alpha Bars'
  | 'Radial'
  | 'Radial Spin'
  | 'Radial Invert'
  | 'Radial Still'
  | 'Graph'
  | 'Graph Thin'
  | 'Mirror Center'
  | 'Mirror Outer'
  | 'Dual Vertical'
  | 'Dual Horizontal'
  | 'Dual Overlay'
  | 'Bar Level Color'
  | 'Bar Index Color'
  | 'Mel Scale'
  | 'Bark Scale'
  | 'Discrete FFT'
  | 'Reflex Floor'
  | 'Fade Peaks'
  | 'A-Weight'
  | 'NCS Style'
  | 'NCS Radial'
  | 'NCS Pulse'
  | 'NCS Classic'
  | 'NCS Mirror'
  | 'Spiral'
  | 'Galaxy Spiral'
  | 'Spiral Tunnel'
  | 'DNA Helix'
  | 'Vortex'
  | 'Orbit Rings'
  | 'Jonten NFC'
  | 'Jonten Ring'
  | 'Jonten Spark'
  | 'Neon Pulse'
  | 'Api Bars'
  | 'Api Radial'
  | 'Asap Wave'
  | 'Plasma Ring'
  | 'Starburst'
  | 'Ripple Waves'
  | 'Aurora'
  | 'Radar Sweep'
  | 'Kaleidoscope'
  | 'Wave Mirror'
  | 'Deep Tunnel'
  | 'Hex Pulse'
  | 'Lissajous'
  | 'Spectrum Arc'
  | 'Neon Flower'
  | 'Warp Speed'
  | 'Diamond Lattice'
  | 'Cyber Grid'
  | 'Bars Rainbow'
  | 'Bars Prism'
  | 'Bars Neon'
  | 'Bars NCS'
  | 'Bars Galaxy'
  | 'Bars Thin'
  | 'Bars Fat'
  | 'Bars Peak Neon'
  | 'LED Rainbow'
  | 'LED Neon'
  | 'LED Fire'
  | 'LED NCS'
  | 'LED Galaxy'
  | 'Radial NCS'
  | 'Radial Prism'
  | 'Radial Galaxy'
  | 'Radial Fire'
  | 'Radial Magenta'
  | 'Radial Dual'
  | 'Radial LED'
  | 'Radial Outline'
  | 'Graph Neon'
  | 'Graph NCS'
  | 'Graph Fire'
  | 'Graph Mirror'
  | 'Dual Neon'
  | 'Dual NCS'
  | 'Mirror Neon'
  | 'Mirror Galaxy'
  | 'Lumi Neon'
  | 'Lumi Galaxy'
  | 'Outline Neon'
  | 'Outline NCS'
  | 'Alpha Neon'
  | 'Alpha Galaxy'
  | 'Reflex Neon'
  | 'Reflex Fire'
  | 'Octave Neon'
  | 'Octave NCS'
  // 19 New Unique Mathematical Spectrum Styles
  | 'Cardioid Heart'
  | 'Astroid Star'
  | 'Hyperbolic Wings'
  | 'Superformula'
  | 'Infinity Loop'
  | 'Harmonograph'
  | 'Phyllotaxis'
  | 'Matrix Rain'
  | 'Sine Sphere'
  | 'Hex Lattice'
  | 'Spirograph'
  | 'Pendulum Wave'
  | 'Chladni Plate'
  | 'Quantum Orbit'
  | 'Maurer Rose'
  | 'Tesseract 4D'
  | 'Butterfly Curve'
  | 'Epicycloid Gear'
  | 'Lorenz Chaos'
  // Final 9 Unique Mathematical Spectrum Styles (Exact 100 Styles)
  | 'Hypotrochoid'
  | 'Involute Spiral'
  | 'Torus Knot'
  | 'Clifford Attractor'
  | 'Superellipse'
  | 'Black Hole Accretion'
  | 'Catenary Arch'
  | 'Fourier Epicycles'
  | 'Plasma Orb'
  // Avant-Garde & Quantum Physics Styles
  | 'Wormhole Lensing'
  | 'Magnetic Pulsar'
  | 'Julia Morph'
  | 'Barnsley Fern'
  | 'Double Pendulum'
  | 'Klein Bottle 4D'
  | 'Hopf Fibration'
  | 'Mobius Ribbon'
  | 'Sonoluminescence'
  | 'Lichtenberg Tree'
  | 'Rubens Soundtube'
  | '3D Spike Sphere'
  | '3D Particle Globe'
  | '3D Liquid Orb'
  | '3D Synthwave Terrain'
  | '3D Ridgeline Pulse'
  | '3D Bar City'
  | '3D Cylinder Bars'
  | '3D Tunnel Rings'
  | '3D Crystal Core'
  | '3D Galaxy Vortex'
  | '3D Torus Pulse'
  | 'EDM Neon Pillars'
  | 'EDM Drop Rings'
  | 'EDM Laser Fan'
  | 'EDM Festival Strobe'
  | 'EDM Bass Cannon'
  | 'EDM Synth Lines'
  | 'EDM Hex Reactor'
  | 'EDM LED Wall'
  | 'Reggae Rasta Bars'
  | 'Reggae Sunset Waves'
  | 'Reggae Dub Echo'
  | 'Reggae Roots Circle'
  | 'Reggae Sun Rays'
  | 'Reggae One Drop'
  | 'Reggae Skank Dots'
  | 'Reggae Smoke Ripple'
  | 'Jazz Smooth Waves'
  | 'Jazz Piano Keys'
  | 'Jazz Brass Bloom'
  | 'Jazz Smoky Club'
  | 'Jazz Vinyl Record'
  | 'Jazz Sax Ribbons'
  | 'Jazz Midnight Skyline'
  | 'Jazz Lounge Lights'
  | 'Pro Capsule Bars'
  | 'Pro Mirror Capsules'
  | 'Pro Smooth Area'
  | 'Pro Dual Wave'
  | 'Pro Radial Ticks'
  | 'Pro Ring Wave'
  | 'Pro Dot Matrix'
  | 'Pro Peak Meter'
  | 'Pro Pulse Line'
  | 'Pro Orbit Dots'
  | 'Pro Layered Hills'
  | 'Pro Voice Pills'
  | 'Aurora Curtain'
  | 'Sonic Jellyfish'
  | 'Firework Bloom'
  | 'Mountain Parallax'
  | 'Heartbeat Monitor'
  | 'Spiral Galaxy Arms'
  | 'Waterfall Curtain'
  | 'Pixel Critters'
  | 'Dandelion Drift'
  | 'Harp Strings'
  | 'Elastic Net'
  | 'Sonar Radar'
  | 'Planetary Orbits'
  | 'Liquid Ink Bloom'
  | 'Lava Lamp'
  | 'Cassette Deck'
  | 'Prism Dispersion'
  | 'Spectrum Tree'
  | 'Fiber Optic Fountain'
  | 'Bubble Choir'
  | 'Constellation Net'
  | 'Domino Wave'
  | 'Arc Reactor HUD'
  | 'Silk Flag';

export interface SpectrumConfig {
  id?: string;
  name?: string;
  enabled: boolean;
  style: SpectrumStyle;
  barCount: number;
  color: string;
  secondaryColor: string;
  height: number;
  radius: number;
  opacity: number;
  mirror: boolean;
  followBeat: boolean;
  beatSensitivity: number;
  x: number;
  y: number;
  scale: number;
}

export type LyricStyle = 
  | 'karaoke' 
  | 'fade-line' 
  | 'typewriter' 
  | 'bounce-word' 
  | 'bottom-bar'
  | 'neon-glow'
  | 'outline-bold'
  | 'gradient-fill'
  | 'shadow-heavy'
  | 'wave-bounce'
  | 'slide-in'
  | 'scale-pop'
  | 'rainbow-word'
  | 'minimal-clean'
  | 'karaoke-classic'
  | 'center-focus'
  | 'bar-progress'
  | 'floating-words'
  | 'glitch-text'
  | 'soft-fade'
  | 'karaoke-wipe'
  | 'word-pop'
  | 'pill-highlight'
  | 'cinematic-fade'
  | 'neon-sign'
  | 'vhs-rgb'
  | 'gold-luxury'
  | 'ice-chrome'
  | 'comic-3d'
  | 'lower-third'
  | 'letter-cascade'
  | 'wave-letters'
  | 'shake-beat'
  | 'prev-next-focus'
  | 'blur-reveal'
  | 'underline-sweep';

export interface LyricSegment {
  id: string;
  text: string;
  start: number;
  end: number;
  words?: Array<{
    word: string;
    start: number;
    end: number;
  }>;
}

export type OverlayAnimationType = 'none' | 'pulse-beat' | 'floating' | 'shimmer' | 'typewriter' | 'glow-pulse';
export type OverlayTransitionType = 'none' | 'fade' | 'zoom' | 'slide-up' | 'slide-down';

export interface CustomFontItem {
  name: string;
  url?: string;
  dataBase64?: string;
}

export interface LyricConfig {
  enabled: boolean;
  style: LyricStyle;
  fontFamily: string;
  fontSize: number;
  color: string;
  highlightColor: string;
  position: 'custom' | 'top' | 'center' | 'bottom';
  alignment?: 'left' | 'center' | 'right';
  x: number;
  y: number;
  animation?: OverlayAnimationType;
  followBeat: boolean;
  beatSensitivity: number;
  language?: string;
  glow?: boolean;
  glowColor?: string;
  stroke?: boolean;
  strokeColor?: string;
  strokeWidth?: number;
  lineSpacing?: number; // extra spacing between lines, default 1.2
}

export type OverlayFitMode = 'cover' | 'fill' | 'fit';

export interface ImageOverlayItem {
  id: string;
  name: string;
  url: string;
  file?: File;
  filePath?: string;
  fileModifiedAt?: number;
  x: number;
  y: number;
  scale: number;
  opacity: number;
  rotation: number;
  isFullScreen?: boolean;
  fitMode?: OverlayFitMode;
  blendMode?: VideoBlendMode;
  animation?: OverlayAnimationType;
  followBeat: boolean;
  beatSensitivity: number;
  startTime?: number;
  endTime?: number;
  transition?: OverlayTransitionType;
  transitionDuration?: number; // default 0.5s
}

export type VideoBlendMode = 'source-over' | 'screen' | 'lighten' | 'multiply' | 'overlay' | 'color-dodge';

export interface VideoOverlayItem {
  id: string;
  name: string;
  url: string;
  file?: File;
  filePath?: string;
  fileModifiedAt?: number;
  x: number;
  y: number;
  scale: number;
  opacity: number;
  isFullScreen?: boolean;
  fitMode?: OverlayFitMode;
  blendMode: VideoBlendMode;
  chromaKey: {
    enabled: boolean;
    color: string;
    similarity: number;
    smoothness: number;
  };
  animation?: OverlayAnimationType;
  followBeat: boolean;
  beatSensitivity: number;
  startTime?: number;
  endTime?: number;
  transition?: OverlayTransitionType;
  transitionDuration?: number;
  /** Crop sumber (normal 0..1) — mis. satu bagian grid 2x2 */
  crop?: CropRect;
  /** Playback speed for video overlays. 1.0 = normal, 0.5 = half speed (slow-mo), 2.0 = double speed. Default 1.0 */
  playbackRate?: number;
  /** Enable mirror effect */
  mirrorEnabled?: boolean;
  /** Mirror mode: 'off' | 'immediate' (always flipped) | 'after-minutes' (flip after delay) | 'alternating' (bolak-balik) */
  mirrorMode?: 'off' | 'immediate' | 'after-minutes' | 'alternating';
  /** Minutes to wait before mirroring (for after-minutes mode). Default 1 */
  mirrorAfterMinutes?: number;
  /** Duration of each normal / mirror segment in seconds (for alternating mode). Default 60 */
  mirrorInterval?: number;
}

export type TextAnimationType = 'none' | 'pulse-beat' | 'floating' | 'shimmer' | 'typewriter' | 'glow-pulse' | 'marquee-left';

export interface TextOverlayItem {
  id: string;
  text: string;
  fontFamily: string;
  fontSize: number;
  color: string;
  accentColor: string;
  x: number;
  y: number;
  alignment: 'left' | 'center' | 'right';
  opacity: number;
  rotation: number;
  shadow: boolean;
  shadowColor: string;
  animation: TextAnimationType;
  crawlSpeed?: number;   // Speed in px/s at 1080p scale, default 160
  crawlSpacing?: number; // Gap between repetitions in px, default 100
  followBeat: boolean;
  beatSensitivity: number;
  startTime?: number;
  endTime?: number;
  stroke?: boolean;
  strokeColor?: string;
  strokeWidth?: number;
  transition?: OverlayTransitionType;
  transitionDuration?: number;
}

export type NowPlayingAnimationType = 'glow-badge' | 'bounce-pulse' | 'karaoke-gradient' | 'equalizer-indicator' | 'sliding-accent';

export interface TracklistOverlayConfig {
  enabled: boolean;
  title: string;
  showTitle: boolean;
  fontFamily: string;
  fontSize: number;
  titleFontSize: number;
  color: string;
  activeColor: string;
  accentColor: string;
  x: number;
  y: number;
  alignment: 'left' | 'center' | 'right';
  lineSpacing: number;
  opacity: number;
  shadow: boolean;
  shadowColor: string;
  stroke?: boolean;
  strokeColor?: string;
  strokeWidth?: number;
  nowPlayingAnimation: NowPlayingAnimationType;
  followBeat: boolean;
  beatSensitivity: number;
  showNumbers: boolean;
  showDuration: boolean;
}

export interface AudioTrackItem {
  id: string;
  name: string;
  fileSize: number;
  duration: number;
  url?: string;
  file?: File;
  filePath?: string;
  fileModifiedAt?: number;
  audioBuffer?: AudioBuffer;
}

export interface BeatMap {
  duration: number;
  sampleRate: number;
  bpm?: number;
  beats: number[];
  spectralFlux: Float32Array | number[];
}

export interface ExportRange {
  enabled: boolean;
  startTime: number;
  endTime: number;
}

export interface ExportSettings {
  resolution: '1080x1920' | '1920x1080' | '1080x1080' | '720x1280' | '1280x720';
  width: number;
  height: number;
  fps: 24 | 30 | 60;
  format: 'mp4' | 'webm';
  videoBitrate: number;
  bitrateMode?: 'variable' | 'constant'; // VBR default, CBR for stable streaming like CBR Fix
  keyframeIntervalSeconds?: number; // 1,2,3,4 for CBR mode
  hwEncode?: boolean; // slagu: true = minta encoder hardware (prefer-hardware), default software
  audioBitrate: number;
  customExportDir?: string;
  exportRange?: ExportRange;
  /** Number of bulk/mass renders to generate. Default 1 */
  bulkCount?: number;
  /** If true, randomize overlay scale and position for each bulk render */
  randomizeOverlayScalePos?: boolean;
  /** If true, shuffle backdrop images order for each bulk render (no duplicates in sequence) */
  randomizeBackdrop?: boolean;
  /** If true, shuffle playlist/songs order for each bulk render */
  randomizePlaylist?: boolean;
  /** Volume boost multiplier for export (1.0 = original, 1.5 = 50% louder, etc.) */
  volumeBoost?: number;
}

export interface ProjectConfig {
  id: string;
  title: string;
  createdAt: number;
  updatedAt: number;
  audio: {
    fileName: string;
    fileSize: number;
    duration: number;
    url?: string;
    beatSensitivity: number;
    tracks: AudioTrackItem[];
  };
  background: BackgroundConfig;
  overlays: {
    particle: ParticleConfig;
    /** Banyak layer particles (tiap layer punya sistem sendiri) */
    particles?: ParticleConfig[];
    spectrum: SpectrumConfig;
    spectrums?: SpectrumConfig[];
    images: ImageOverlayItem[];
    videos: VideoOverlayItem[];
    texts: TextOverlayItem[];
    tracklist?: TracklistOverlayConfig;
    layerOrder: Array<'background' | 'videos' | 'images' | 'texts' | 'spectrum' | 'particle' | 'lyrics'>;
  };
  lyrics: {
    segments: LyricSegment[];
    config: LyricConfig;
  };
  customFonts?: CustomFontItem[];
  exportSettings: ExportSettings;
}
