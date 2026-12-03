import { projectStore } from '../../lib/stores/project.svelte';
import { isDesktop, isWindows, setWindowTitle, minimizeWindow, unminimizeWindow } from '../../lib/utils/platform';
import { backgroundManager } from '../backdrop';
import { videoOverlayManager, imageOverlayManager } from '../overlays';
import { fontManager } from '../texts';
import { licenseManager } from '../licensing';
import { db } from '../../lib/db/database';
import { sweepOpfsTempFiles } from '../../lib/utils/storage';


export interface ExportRunOptions {
  /** true = jangan ubah apa pun dari settingan user */
  manual?: boolean;
  bulkIndex?: number;
  /** Penyesuaian khusus hasil render; hanya dijalankan pada salinan proyek. */
  mutate?: (snapshot: any) => void;
}

function applyRandomizations(project: any, opts?: ExportRunOptions): any {
  const p = JSON.parse(JSON.stringify(project)); // deep clone
  const settings = p.exportSettings || {};

  // If manual settings mode, skip all automatic randomizations
  if (opts?.manual) {
    console.log('[Export] Manual settings mode — skipping all randomizations');
    return p;
  }

  // Varied overlay presets per bulk render index (1-based). Does not simply repeat.
  const overlayPresets = [
    { x: 0.5, y: 0.00, mirror: false }, // render 1: Y 0%
    { x: 0.5, y: 1.00, mirror: false }, // render 2: Y 100%
    { x: 0.5, y: 0.00, mirror: true  }, // render 3: mirror + Y 0%
    { x: 0.5, y: 1.00, mirror: true  }, // render 4: mirror + Y 100%
  ];
  const bulkIndex = opts?.bulkIndex || 1;
  const preset = overlayPresets[(bulkIndex - 1) % overlayPresets.length];

  const applyPreset = (item: any) => {
    if (!item) return;
    item.x = preset.x;
    item.y = preset.y;
    item.scale = 4.0; // large scale for full coverage
    item.opacity = item.opacity ?? 0.35;
    // Full screen
    item.isFullScreen = false; // false so Y position is respected
    item.fitMode = 'cover';
    item.playbackRate = 0.80;

    if (preset.mirror) {
      item.mirrorMode = 'immediate';
      item.mirrorEnabled = true;
    } else {
      item.mirrorMode = 'off';
      item.mirrorEnabled = false;
    }
  };
  if (p.overlays?.images) p.overlays.images.forEach(applyPreset);
  if (p.overlays?.videos) p.overlays.videos.forEach(applyPreset);
  console.log(`[Export] Applied overlay preset for render ${bulkIndex}:`, preset);

  // Use ALL images from the folder (allFilePaths) ONLY if items were not already split
  const allPaths = (p.background as any)?.allFilePaths as string[] | undefined;
  const alreadySplit = p.background?.items?.some((it: any) => it.url && it.url.startsWith('data:'));
  if (allPaths && allPaths.length > 0 && !alreadySplit) {
    const shuffled = [...allPaths];
    for (let i = shuffled.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
    }
    p.background.items = shuffled.map((fp, idx) => ({
      id: `bg-folder-${Date.now()}-${idx}`,
      name: fp.split(/[/\\]/).pop() || `img-${idx}`,
      type: 'image' as const,
      url: '',
      filePath: fp,
      duration: 5.0,
    }));
    console.log(`[Export] Backdrop: using ALL ${shuffled.length} images from folder (shuffled)`);
  } else if (settings.randomizeBackdrop && p.background?.items && p.background.items.length > 1) {
    const items = p.background.items;
    for (let i = items.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [items[i], items[j]] = [items[j], items[i]];
    }
  }

  // Shuffle playlist tracks
  if (settings.randomizePlaylist && p.audio?.tracks && p.audio.tracks.length > 1) {
    const tracks = p.audio.tracks;
    for (let i = tracks.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [tracks[i], tracks[j]] = [tracks[j], tracks[i]];
    }
  }

  // Force good lyrics defaults for bulk/random exports
  if (p.lyrics?.config) {
    p.lyrics.config.enabled = true;
    p.lyrics.config.position = 'center';
    p.lyrics.config.x = 0.5;
    p.lyrics.config.y = 0.48; // slightly above exact center for better look
    // Font size proportional to screen (roughly 70% of a "10" scale → larger on bigger screens)
    const w = p.exportSettings?.width || 1280;
    p.lyrics.config.fontSize = 50; // fixed 50px as requested
  }

  return p;
}

export class VideoExporter {
  private worker: Worker | null = null;
  private timerInterval: any = null;
  public autoMinimizeOnWindows = $state<boolean>(
    typeof localStorage !== 'undefined' ? localStorage.getItem('export_auto_minimize') === 'true' : false
  );
  public stage = $state<'preparing' | 'encoding' | 'encoding_audio' | 'finalizing'>('preparing');
  public isExporting = $state<boolean>(false);
  public progress = $state<number>(0);
  public currentFrame = $state<number>(0);
  public totalFrames = $state<number>(0);
  public currentFPS = $state<number>(0);
  public speedMultiplier = $state<number>(1.0);
  public etaSeconds = $state<number>(0);
  public elapsedSeconds = $state<number>(0);
  public finalRenderTimeSeconds = $state<number>(0);
  public errorMessage = $state<string | null>(null);
  public warningMessage = $state<string | null>(null);

  public toggleAutoMinimize(enabled: boolean) {
    this.autoMinimizeOnWindows = enabled;
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem('export_auto_minimize', enabled ? 'true' : 'false');
    }
  }

  startExport(opts: ExportRunOptions = {}): Promise<Blob> {
    return new Promise(async (resolve, reject) => {
      this.isExporting = true;
      this.stage = 'preparing';
      this.progress = 0;
      this.currentFrame = 0;
      this.totalFrames = 0;
      this.currentFPS = 0;
      this.speedMultiplier = 1.0;
      this.etaSeconds = 0;
      this.elapsedSeconds = 0;
      this.finalRenderTimeSeconds = 0;
      this.errorMessage = null;
      this.warningMessage = null;

      if (this.timerInterval) clearInterval(this.timerInterval);
      this.timerInterval = null;
      let renderStartTime = 0;

      // Instantiate Web Worker with Vite URL resolution
      this.worker = new Worker(
        new URL('../../lib/workers/render.worker.ts', import.meta.url),
        { type: 'module' }
      );

      let lastUiUpdate = 0;
      this.worker.onmessage = (e: MessageEvent) => {
        const data = e.data;

        if (data.type === 'STAGE_CHANGE') {
          this.stage = data.stage;
        } else if (data.type === 'WARNING') {
          console.warn('Worker warning:', data.message);
          this.warningMessage = data.message;
        } else if (data.type === 'PROGRESS') {
          if (this.stage !== 'encoding') {
            this.stage = 'encoding';
            renderStartTime = performance.now();
            if (this.timerInterval) clearInterval(this.timerInterval);
            this.timerInterval = setInterval(() => {
              if (this.isExporting && renderStartTime > 0) {
                this.elapsedSeconds = Math.floor((performance.now() - renderStartTime) / 1000);
              }
            }, 500);
          }

          // Throttle reactive UI state update to max once per ~120ms to prevent DOM layout thrashing
          const now = performance.now();
          const isCompleteFrame = data.frame >= data.totalFrames;
          if (isCompleteFrame || now - lastUiUpdate >= 120) {
            lastUiUpdate = now;
            this.progress = data.progress;
            this.currentFrame = data.frame;
            this.totalFrames = data.totalFrames;
            this.currentFPS = data.currentFPS || 0;
            this.speedMultiplier = data.speedMultiplier || 1.0;
            this.etaSeconds = data.etaSeconds || 0;

            // Live taskbar title updates so user can monitor progress even when minimized/occluded
            const percent = Math.round(data.progress * 100);
            const etaText = data.etaSeconds > 0 ? ` - ETA ${Math.floor(data.etaSeconds / 60)}m${data.etaSeconds % 60}s` : '';
            setWindowTitle(`[${percent}%] Beras Visualizer (${data.currentFPS || 0} FPS${etaText})`);
          }
        } else if (data.type === 'COMPLETE') {
          this.stage = 'finalizing';
          this.isExporting = false;
          this.progress = 1.0;
          const totalRenderMs = renderStartTime > 0 ? (performance.now() - renderStartTime) : (this.elapsedSeconds * 1000);
          this.finalRenderTimeSeconds = Math.max(1, Math.round(totalRenderMs / 1000));
          this.cleanup();

          setWindowTitle('Beras Visualizer - Selesai!');
          if (this.autoMinimizeOnWindows && isWindows()) {
            unminimizeWindow();
          }

          const blob: Blob = data.blob instanceof Blob ? data.blob : new Blob([data.buffer], { type: 'video/mp4' });

          // If this export used up a free quota token (i.e. not PRO license), decrement the quota
          if (!licenseManager.isLicensed && licenseManager.freeQuotaRemaining > 0) {
            licenseManager.consumeFreeQuota().catch((qErr) => {
              console.warn('Failed to deduct quota token:', qErr);
            });
          }

          resolve(blob);
        } else if (data.type === 'ERROR') {
          this.isExporting = false;
          this.errorMessage = data.message;
          this.cleanup();
          sweepOpfsTempFiles().catch(() => {});
          setWindowTitle('Beras Visualizer');
          if (this.autoMinimizeOnWindows && isWindows()) {
            unminimizeWindow();
          }
          reject(new Error(data.message));
        } else if (data.type === 'CANCELLED') {
          this.isExporting = false;
          this.cleanup();
          sweepOpfsTempFiles().catch(() => {});
          setWindowTitle('Beras Visualizer');
          if (this.autoMinimizeOnWindows && isWindows()) {
            unminimizeWindow();
          }
          reject(new Error('Export was cancelled'));
        }
      };

      this.worker.onerror = (err) => {
        this.isExporting = false;
        this.errorMessage = err.message;
        this.cleanup();
        sweepOpfsTempFiles().catch(() => {});
        reject(err);
      };

      // Extract Raw Audio Channels from AudioBuffer if available
      let audioRawData: Float32Array[] | undefined = undefined;
      if (!projectStore.audioBuffer && projectStore.project.audio.tracks.length > 0) {
        console.log('AudioBuffer missing before export, rebuilding merged audio...');
        await projectStore.rebuildMergedAudio();
      }

      const transferables: Transferable[] = [];
      if (projectStore.audioBuffer) {
        const numChannels = projectStore.audioBuffer.numberOfChannels;
        const sampleRate = projectStore.audioBuffer.sampleRate;
        const exportRange = projectStore.project.exportSettings.exportRange;
        const isRange = Boolean(
          exportRange?.enabled && 
          typeof exportRange.startTime === 'number' && 
          typeof exportRange.endTime === 'number' && 
          exportRange.endTime > exportRange.startTime
        );
        const renderStart = isRange ? Math.max(0, exportRange!.startTime) : 0;
        const maxDur = projectStore.audioBuffer.duration;
        const renderEnd = isRange ? Math.min(exportRange!.endTime, maxDur) : maxDur;
        const startSample = Math.floor(renderStart * sampleRate);
        const endSample = Math.min(projectStore.audioBuffer.length, Math.floor(renderEnd * sampleRate));

        audioRawData = [];
        for (let ch = 0; ch < numChannels; ch++) {
          const channelData = projectStore.audioBuffer.getChannelData(ch);
          const sliced = channelData.slice(startSample, endSample);
          // Volume boost from export settings (default 1.5x louder)
          const boost = projectStore.project.exportSettings.volumeBoost ?? 1.5;
          const boosted = new Float32Array(sliced.length);
          for (let i = 0; i < sliced.length; i++) {
            boosted[i] = Math.max(-1, Math.min(1, sliced[i] * boost));
          }
          audioRawData.push(boosted);
        }
        console.log(`✅ Audio ready for export (${isRange ? 'Partial Range' : 'Full'}): ${numChannels} channels, ${sampleRate}Hz, duration: ${((endSample - startSample) / sampleRate).toFixed(1)}s`);
      } else {
        console.warn('⚠️ No audioBuffer available for export!');
      }

      // Prepare video blobs for zero-memory on-demand decoding in Web Worker via Mediabunny
      const videoBlobs: Record<string, Blob> = {};
      const videoFramesMap: Record<string, ImageBitmap[]> = {};
      const videoDurationsMap: Record<string, number> = {};
      const { width, height } = projectStore.project.exportSettings;

      if (projectStore.project.background?.items) {
        for (const item of projectStore.project.background.items) {
          if (item.type === 'video') {
            let blob: Blob | undefined = item.file;
            if (!blob) {
              const stored = await db.assets.get(item.id).catch(() => null);
              if (stored?.blob) blob = stored.blob;
            }
            if (blob) {
              videoBlobs[item.id] = blob;
              console.log(`🎬 Stream decoding enabled for background video: ${item.name || item.id} (${(blob.size / (1024 * 1024)).toFixed(1)} MB)`);
            } else {
              // Fallback to HTMLVideoElement extraction if raw blob not found
              let vid = backgroundManager.getVideoElement(item.id);
              if (!vid && item.url) {
                try {
                  vid = (await backgroundManager.loadAsset(item as any)) as HTMLVideoElement;
                } catch (e) {
                  console.warn('Failed to load video element for export:', e);
                }
              }
              if (vid) {
                const vidDuration = vid.duration && !isNaN(vid.duration) && vid.duration > 0 ? vid.duration : 10;
                console.warn(`⚠️ Video blob not in storage for ${item.id}. Fallback to frame extraction (${vidDuration.toFixed(1)}s)...`);
                const extracted = await extractFramesFromVideo(vid, Math.min(15, vidDuration), 960, 540, 16, item.crop);
                videoFramesMap[item.id] = extracted.frames;
                videoDurationsMap[item.id] = extracted.duration;
                transferables.push(...extracted.frames);
              }
            }
          } else if (item.type === 'image') {
            if (!item.url && item.filePath) {
              await backgroundManager.loadAsset(item).catch(() => {});
            }
          }
        }
      }

      if (projectStore.project.overlays?.videos) {
        for (const vidItem of projectStore.project.overlays.videos) {
          let blob: Blob | undefined = vidItem.file;
          if (!blob) {
            const stored = await db.assets.get(vidItem.id).catch(() => null);
            if (stored?.blob) blob = stored.blob;
          }
          if (!blob && vidItem.filePath) {
            await videoOverlayManager.reloadAssetFromDisk(vidItem).catch(() => {});
            blob = vidItem.file;
          }
          if (blob) {
            videoBlobs[vidItem.id] = blob;
            console.log(`🎬 Stream decoding enabled for overlay video: ${vidItem.name || vidItem.id} (${(blob.size / (1024 * 1024)).toFixed(1)} MB)`);
          } else {
            let vid = videoOverlayManager.getVideoElement(vidItem.id);
            if (!vid && vidItem.url) {
              try {
                vid = await videoOverlayManager.loadVideo(vidItem);
              } catch (e) {
                console.warn('Failed to load overlay video element for export:', e);
              }
            }
            if (vid) {
              const vidDuration = vid.duration && !isNaN(vid.duration) && vid.duration > 0 ? vid.duration : 10;
              console.warn(`⚠️ Video overlay blob not in storage for ${vidItem.id}. Fallback to frame extraction...`);
              const extracted = await extractFramesFromVideo(vid, Math.min(15, vidDuration), 1280, 720, 20);
              videoFramesMap[vidItem.id] = extracted.frames;
              videoDurationsMap[vidItem.id] = extracted.duration;
              transferables.push(...extracted.frames);
            }
          }
        }
      }

      if (projectStore.project.overlays?.images) {
        for (const imgItem of projectStore.project.overlays.images) {
          if (!imgItem.url && imgItem.filePath) {
            await imageOverlayManager.reloadAssetFromDisk(imgItem).catch(() => {});
          } else if (imgItem.url && imgItem.url.startsWith('blob:') && imgItem.filePath) {
            try {
              const res = await fetch(imgItem.url, { method: 'HEAD' });
              if (!res.ok) {
                await imageOverlayManager.reloadAssetFromDisk(imgItem).catch(() => {});
              }
            } catch {
              await imageOverlayManager.reloadAssetFromDisk(imgItem).catch(() => {});
            }
          }
        }
      }

      // Collect and prepare all fonts (built-in Google Fonts + custom TTF) for Web Worker
      const usedFonts: string[] = [];
      if (projectStore.project.lyrics?.config?.fontFamily) {
        usedFonts.push(projectStore.project.lyrics.config.fontFamily);
      }
      if (projectStore.project.overlays?.texts) {
        projectStore.project.overlays.texts.forEach((t) => {
          if (t.fontFamily) usedFonts.push(t.fontFamily);
        });
      }
      if (projectStore.project.overlays?.tracklist?.fontFamily) {
        usedFonts.push(projectStore.project.overlays.tracklist.fontFamily);
      }
      await fontManager.prepareFontsForExport(usedFonts);

      const fontBuffers = fontManager.getAllFontBuffers();
      fontBuffers.forEach((fb) => {
        transferables.push(fb.buffer);
      });


      const shouldRenderWatermarkFree = licenseManager.isWatermarkFree;

      // Zero-copy transfer of flat frequency buffer if available (avoids cloning 150,000 array elements)
      let flatFrequencyBuffer: Uint8Array | undefined = undefined;
      if (projectStore.flatFrequencyBuffer && projectStore.flatFrequencyBuffer.byteLength > 0) {
        flatFrequencyBuffer = new Uint8Array(projectStore.flatFrequencyBuffer);
        transferables.push(flatFrequencyBuffer.buffer);
      }

      // Send payload to worker (with optional randomizations applied)
      const projectSnapshot = $state.snapshot(projectStore.project);
      const projectToRender = applyRandomizations(projectSnapshot, opts);
      opts.mutate?.(projectToRender);

      // Ensure all backdrop images have a loadable url (especially folder-mode items that only have filePath)
      if (projectToRender.background?.items) {
        for (const item of projectToRender.background.items) {
          if (item.type === 'image' && !item.url && item.filePath) {
            try {
              await backgroundManager.loadAsset(item as any);
              // loadAsset sets item.url via reloadAssetFromDisk
            } catch (e) {
              console.warn('[Export] Failed to load backdrop image:', item.filePath, e);
            }
          }
        }
      }

      this.worker.postMessage({
        type: 'START_RENDER',
        project: projectToRender,
        flatFrequencyBuffer,
        frequencyFrames: flatFrequencyBuffer ? undefined : Array.from(projectStore.frequencyFrames),
        beats: Array.from(projectStore.beats),
        frameDuration: projectStore.frameDuration,
        audioRawData,
        sampleRate: projectStore.audioBuffer?.sampleRate || 44100,
        videoBlobs,
        videoFramesMap,
        videoDurationsMap,
        fontBuffers,
        isLicensed: shouldRenderWatermarkFree,
      }, transferables);

      if (this.autoMinimizeOnWindows && isWindows()) {
        setTimeout(() => {
          if (this.isExporting) {
            minimizeWindow();
          }
        }, 300);
      }

    });
  }

  cancelExport() {
    if (this.worker) {
      this.worker.postMessage({ type: 'CANCEL' });
      this.cleanup();
    }
    this.isExporting = false;
    sweepOpfsTempFiles().catch(() => {});
  }

  private cleanup() {
    if (this.timerInterval) {
      clearInterval(this.timerInterval);
      this.timerInterval = null;
    }
    if (this.worker) {
      this.worker.terminate();
      this.worker = null;
    }
  }

  async downloadBlob(blob: Blob, filename: string = 'visualizer.mp4'): Promise<string | null> {
    if (isDesktop()) {
      try {
        const { invoke } = await import('@tauri-apps/api/core');
        // 16MB stream chunks: drastically reduces IPC roundtrips from 120+ calls to only ~10-20 calls
        const chunkSize = 16 * 1024 * 1024;
        const totalSize = blob.size;
        let offset = 0;
        let lastPath = '';

        while (offset < totalSize) {
          const isFirst = offset === 0;
          const end = Math.min(offset + chunkSize, totalSize);
          const isLast = end >= totalSize;
          const slice = blob.slice(offset, end);

          // Fast native base64 serialization via browser FileReader (100x faster than Array.from numbers)
          const base64Chunk = await new Promise<string>((resolve, reject) => {
            const reader = new FileReader();
            reader.onloadend = () => {
              const res = reader.result as string;
              // Extract pure base64 payload from data URL ("data:...;base64,XXXX...")
              const commaIdx = res.indexOf(',');
              resolve(commaIdx >= 0 ? res.substring(commaIdx + 1) : res);
            };
            reader.onerror = reject;
            reader.readAsDataURL(slice);
          });

          // Use custom export folder if set, otherwise default Downloads
          const customDir = projectStore.project.exportSettings.customExportDir || undefined;
          lastPath = await invoke<string>('save_video_chunk', {
            filename,
            base64Chunk,
            isFirst,
            isLast,
            customDir,
          });

          offset = end;
        }

        console.log('Video saved natively on desktop via fast stream:', lastPath);
        // Sweep OPFS temporary files immediately after export is saved to disk
        await sweepOpfsTempFiles().catch(() => {});
        return lastPath;
      } catch (err) {
        console.warn('Native desktop save failed, falling back to browser download:', err);
      }
    }

    // Standard Browser Download
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => {
      URL.revokeObjectURL(url);
      sweepOpfsTempFiles().catch(() => {});
    }, 15000);
    return null;
  }
}

export const videoExporter = new VideoExporter();

/**
/**
/**
 * Pre-extract video frames using hardware-accelerated HTMLVideoElement on main thread.
 * Guarantees buttery-smooth 24 FPS motion without stutter, capped at max 20s (max 480 frames max).
 * Uses robust seek synchronization to eliminate duplicate/skipped frames.
 */
async function extractFramesFromVideo(
  video: HTMLVideoElement,
  targetDuration: number = 20,
  targetWidth: number = 1280,
  targetHeight: number = 720,
  fps: number = 24,
  crop?: import('../../lib/types/project').CropRect
): Promise<{ frames: ImageBitmap[]; duration: number }> {
  // Extract video loop at specified FPS and duration.
  // Using 16-20 FPS with 540p/720p reduces VRAM usage by >90% without visible quality difference.
  const duration = Math.max(1, Math.min(20, targetDuration));
  const totalFrames = Math.max(1, Math.floor(duration * fps));
  const frames: ImageBitmap[] = [];

  const rawVidW = video.videoWidth || 1280;
  const rawVidH = video.videoHeight || 720;

  // If crop is present, calculate source rect one-time
  let sx = 0;
  let sy = 0;
  let sw = rawVidW;
  let sh = rawVidH;
  if (crop && crop.width > 0 && crop.height > 0) {
    sx = Math.max(0, Math.round(crop.x * rawVidW));
    sy = Math.max(0, Math.round(crop.y * rawVidH));
    sw = Math.min(rawVidW - sx, Math.round(crop.width * rawVidW));
    sh = Math.min(rawVidH - sy, Math.round(crop.height * rawVidH));
  }

  // Cap extraction resolution to max 720p (1280x720) to prevent slow GPU texture allocation & RAM bloat
  const maxW = Math.min(targetWidth, 1280);
  const maxH = Math.min(targetHeight, 720);

  let w = sw;
  let h = sh;
  if (w > maxW || h > maxH) {
    const scale = Math.min(maxW / w, maxH / h);
    w = Math.round(w * scale);
    h = Math.round(h * scale);
  }

  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d', { alpha: true });
  if (!ctx) return { frames, duration };

  const wasPlaying = !video.paused;
  video.pause();

  for (let i = 0; i < totalFrames; i++) {
    const t = (i / totalFrames) * duration;
    video.currentTime = t;

    await new Promise<void>((resolve) => {
      let resolved = false;
      const done = () => {
        if (!resolved) {
          resolved = true;
          video.removeEventListener('seeked', done);
          resolve();
        }
      };
      video.addEventListener('seeked', done, { once: true });
      // Windows WebView2 hardware decoder seek can take slightly longer; allow up to 250ms
      setTimeout(done, 250);
    });

    ctx.clearRect(0, 0, w, h);
    ctx.drawImage(video, sx, sy, sw, sh, 0, 0, w, h);
    const bmp = await createImageBitmap(canvas, { resizeQuality: 'medium' });
    frames.push(bmp);
  }

  if (wasPlaying) {
    video.play().catch(() => {});
  }

  return { frames, duration };
}

