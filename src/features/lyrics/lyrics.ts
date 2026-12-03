import type { LyricConfig, LyricSegment } from '../../lib/types/project';

/** Extra lyric styles. Rendered by the dedicated branch inside LyricRenderer.render(). */
export const EXTRA_LYRIC_STYLES = new Set<string>([
  'karaoke-wipe',
  'word-pop',
  'pill-highlight',
  'cinematic-fade',
  'neon-sign',
  'vhs-rgb',
  'gold-luxury',
  'ice-chrome',
  'comic-3d',
  'lower-third',
  'letter-cascade',
  'wave-letters',
  'shake-beat',
  'prev-next-focus',
  'blur-reveal',
  'underline-sweep',
]);

const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);
const easeOutCubic = (t: number) => 1 - Math.pow(1 - clamp01(t), 3);
const easeOutBack = (t: number) => {
  const x = clamp01(t);
  const c1 = 1.70158;
  const c3 = c1 + 1;
  return 1 + c3 * Math.pow(x - 1, 3) + c1 * Math.pow(x - 1, 2);
};
/** Deterministic noise in [0,1) so flicker / jitter is identical in preview and export. */
const hash1 = (n: number) => {
  const v = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return v - Math.floor(v);
};

export class LyricRenderer {
  private lastIndex: number = 0;
  private wordsWidthCache = new Map<string, { totalWidth: number; wordWidths: number[]; fontKey: string }>();

  render(
    ctx: CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D,
    width: number,
    height: number,
    config: LyricConfig,
    segments: LyricSegment[],
    currentTime: number,
    rawBeatFactor: number = 1.0
  ) {
    if (!config.enabled || !segments || segments.length === 0) return;

    const scaleFactor = Math.min(width / 1920, height / 1080);

    // Fast O(1) locality search with fallback for large tracklist subtitle sets
    let activeSeg: LyricSegment | undefined = undefined;
    const totalSegs = segments.length;

    // Check last cached index first
    if (this.lastIndex >= totalSegs) this.lastIndex = 0;
    const candidate = segments[this.lastIndex];
    if (candidate && currentTime >= (candidate.start - 0.05) && currentTime <= (candidate.end + 0.15)) {
      activeSeg = candidate;
    } else {
      let found = false;
      const scanStart = Math.max(0, this.lastIndex - 2);
      const scanEnd = Math.min(totalSegs, this.lastIndex + 10);
      for (let i = scanStart; i < scanEnd; i++) {
        const s = segments[i];
        if (currentTime >= (s.start - 0.05) && currentTime <= (s.end + 0.15)) {
          activeSeg = s;
          this.lastIndex = i;
          found = true;
          break;
        }
      }

      if (!found) {
        for (let i = 0; i < totalSegs; i++) {
          const s = segments[i];
          if (currentTime >= (s.start - 0.05) && currentTime <= (s.end + 0.15)) {
            activeSeg = s;
            this.lastIndex = i;
            break;
          }
          if (s.start > currentTime + 0.5) break;
        }
      }
    }

    if (!activeSeg) return;

    // Apply independent sensitivity multiplier
    const sensitivity = config.beatSensitivity ?? 1.0;
    const beatFactor = 1.0 + (rawBeatFactor - 1.0) * sensitivity;

    ctx.save();

    let posX = (config.x ?? 0.5) * width;
    let posY = (config.y !== undefined) ? config.y * height : (
      config.position === 'top' ? height * 0.15 :
      config.position === 'center' ? height * 0.5 :
      height * 0.85
    );

    // Proportional font: aim for ~70% of a comfortable size relative to width
    const proportionalBase = Math.min(80, Math.max(36, width / 16));
    const baseFontSize = (config.fontSize || proportionalBase) * scaleFactor;
    const lineSpacing = (config.lineSpacing ?? 1.25);
    let finalFontSize = config.followBeat 
      ? baseFontSize * (1 + (beatFactor - 1) * 0.2) 
      : baseFontSize;

    // If text is very long, reduce size a bit so it stays professional
    if (activeSeg.text && activeSeg.text.length > 60) {
      finalFontSize *= 0.85;
    }
    if (activeSeg.text && activeSeg.text.length > 100) {
      finalFontSize *= 0.9;
    }

    // Global line animation override if configured
    if (config.animation === 'pulse-beat') {
      finalFontSize = config.followBeat 
        ? finalFontSize * (1 + (beatFactor - 1) * 0.15)
        : finalFontSize * (1 + Math.sin(currentTime * 4) * 0.08);
    } else if (config.animation === 'floating') {
      posY += Math.sin(currentTime * 2.5) * 10 * scaleFactor;
    }

    // Select custom font family
    const font = config.fontFamily || 'Inter';
    ctx.font = `bold ${finalFontSize}px "${font}", -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif`;
    ctx.textBaseline = 'middle';

    const segDuration = Math.max(0.1, activeSeg.end - activeSeg.start);
    const segElapsed = Math.max(0, currentTime - activeSeg.start);
    const segProgress = Math.min(1.0, segElapsed / segDuration);

    const style = config.style || 'karaoke';
    const enableGlow = config.glow !== false; // Default true
    const hasStroke = !!config.stroke;
    const strokeColor = config.strokeColor || '#000000';
    const strokeWidth = (config.strokeWidth || 4) * scaleFactor;

    const renderTextWithEffects = (text: string, x: number, y: number, isHighlighted: boolean = false) => {
      ctx.save();
      if (enableGlow) {
        ctx.shadowColor = isHighlighted ? (config.glowColor || config.highlightColor || '#38bdf8') : (config.glowColor || 'rgba(0, 0, 0, 0.9)');
        ctx.shadowBlur = (isHighlighted ? 14 : 8) * scaleFactor;
      } else {
        ctx.shadowColor = 'transparent';
        ctx.shadowBlur = 0;
        ctx.shadowOffsetX = 0;
        ctx.shadowOffsetY = 0;
      }

      if (hasStroke) {
        ctx.strokeStyle = strokeColor;
        ctx.lineWidth = strokeWidth;
        ctx.lineJoin = 'round';
        ctx.strokeText(text, x, y);
      }

      ctx.fillText(text, x, y);
      ctx.restore();
    };

    const alignment = config.alignment || 'center';

    // 1. KARAOKE STYLE (Per-word synced highlighting)
    // Check if activeSeg.words matches activeSeg.text; if not, re-align words
    let words = activeSeg.words;
    if (words && words.length > 0) {
      const wordsJoined = words.map((w) => w.word).join(' ').trim();
      if (wordsJoined !== activeSeg.text.trim()) {
        const textParts = activeSeg.text.trim().split(/\s+/).filter(Boolean);
        const wCount = textParts.length;
        const totalDur = Math.max(0.1, activeSeg.end - activeSeg.start);
        words = textParts.map((t, idx) => ({
          word: t,
          start: activeSeg.start + (idx / wCount) * totalDur,
          end: activeSeg.start + ((idx + 1) / wCount) * totalDur,
        }));
      }
    }

    // Determine anchor X based on alignment and position
    // posX is normalized 0..1 (default 0.5 center).
    // If alignment is left, posX defines the left starting edge.
    // If alignment is right, posX defines the right bounding edge.
    // If alignment is center, posX defines the center line.
    let anchorX = posX;
    if (alignment === 'left') {
      // If user hasn't nudged posX from default center (0.45..0.55), default to clean left margin
      if (Math.abs(config.x - 0.5) < 0.05) {
        anchorX = width * 0.10;
      }
    } else if (alignment === 'right') {
      // If user hasn't nudged posX from default center (0.45..0.55), default to clean right margin
      if (Math.abs(config.x - 0.5) < 0.05) {
        anchorX = width * 0.90;
      }
    }

    if (style === 'karaoke' && words && words.length > 0) {
      const fontKey = ctx.font;
      const cacheKey = activeSeg.id;
      let cachedMetrics = this.wordsWidthCache.get(cacheKey);

      if (!cachedMetrics || cachedMetrics.fontKey !== fontKey || cachedMetrics.wordWidths.length !== words.length) {
        const wordWidths = words.map((w, idx) => {
          const wordText = w.word + (idx < words.length - 1 ? ' ' : '');
          return ctx.measureText(wordText).width;
        });
        const totalWidth = wordWidths.reduce((acc, val) => acc + val, 0);
        cachedMetrics = { totalWidth, wordWidths, fontKey };
        this.wordsWidthCache.set(cacheKey, cachedMetrics);
        if (this.wordsWidthCache.size > 100) {
          const firstKey = this.wordsWidthCache.keys().next().value;
          if (firstKey) this.wordsWidthCache.delete(firstKey);
        }
      }

      const totalWidth = cachedMetrics.totalWidth;
      let currentDrawX = alignment === 'left' ? anchorX : (alignment === 'right' ? anchorX - totalWidth : anchorX - totalWidth / 2);

      ctx.textAlign = 'left';

      for (let i = 0; i < words.length; i++) {
        const wObj = words[i];
        const isCurrentWord = currentTime >= wObj.start && currentTime <= wObj.end;
        const isPastWord = currentTime > wObj.end;
        const wordText = wObj.word + (i < words.length - 1 ? ' ' : '');
        const wordWidth = cachedMetrics.wordWidths[i];

        ctx.save();

        if (isCurrentWord) {
          const wordProgress = (currentTime - wObj.start) / Math.max(0.01, wObj.end - wObj.start);
          const bounceScale = 1 + Math.sin(wordProgress * Math.PI) * 0.15;

          ctx.fillStyle = config.highlightColor || '#38bdf8';
          ctx.translate(currentDrawX + wordWidth / 2, posY);
          ctx.scale(bounceScale, bounceScale);
          renderTextWithEffects(wordText, -wordWidth / 2, 0, true);
        } else if (isPastWord) {
          ctx.fillStyle = config.highlightColor || '#38bdf8';
          renderTextWithEffects(wordText, currentDrawX, posY, true);
        } else {
          ctx.fillStyle = config.color || '#94a3b8';
          renderTextWithEffects(wordText, currentDrawX, posY, false);
        }

        ctx.restore();
        currentDrawX += wordWidth;
      }
    } 
    // 2. FADE-LINE STYLE
    else if (style === 'fade-line') {
      let alpha = 1.0;
      const fadeInWindow = Math.min(0.35, segDuration * 0.25);
      const fadeOutWindow = Math.min(0.35, segDuration * 0.25);

      if (segElapsed < fadeInWindow) {
        alpha = segElapsed / fadeInWindow;
      } else if (currentTime > activeSeg.end - fadeOutWindow) {
        alpha = Math.max(0, (activeSeg.end - currentTime) / fadeOutWindow);
      }

      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.textAlign = alignment;
      ctx.fillStyle = config.highlightColor || config.color || '#ffffff';
      renderTextWithEffects(activeSeg.text, anchorX, posY, true);
      ctx.restore();
    }
    // 3. TYPEWRITER STYLE
    else if (style === 'typewriter') {
      const fullText = activeSeg.text;
      const charCount = Math.max(1, Math.min(fullText.length, Math.floor(segProgress * fullText.length * 1.2)));
      const visibleText = fullText.slice(0, charCount);

      ctx.save();
      ctx.textAlign = alignment;
      ctx.fillStyle = config.highlightColor || config.color || '#ffffff';
      renderTextWithEffects(visibleText, anchorX, posY, false);
      ctx.restore();
    }
    // 4. BOUNCE-WORD / BEAT BOUNCE STYLE
    else if (style === 'bounce-word') {
      const bounce = Math.sin(currentTime * 6) * 10 * (config.followBeat ? beatFactor : 1.0) * scaleFactor;
      const scale = 1.0 + (config.followBeat ? (beatFactor - 1.0) * 0.25 : Math.sin(currentTime * 5) * 0.08);

      ctx.save();
      ctx.translate(anchorX, posY + bounce);
      ctx.scale(scale, scale);
      ctx.textAlign = alignment;
      ctx.fillStyle = config.highlightColor || config.color || '#38bdf8';
      renderTextWithEffects(activeSeg.text, 0, 0, true);
      ctx.restore();
    }
    // 5. BOTTOM-BAR / CLASSIC SUBTITLE STYLE

    else if (style === 'neon-glow' || style === 'glitch-text') {
      ctx.shadowColor = config.highlightColor || '#00ffff';
      ctx.shadowBlur = 20 * scaleFactor;
      renderTextWithEffects(activeSeg.text, anchorX, posY, true);
    }
    else if (style === 'outline-bold') {
      ctx.lineWidth = 4 * scaleFactor;
      ctx.strokeStyle = '#000';
      renderTextWithEffects(activeSeg.text, anchorX, posY, false);
    }
    else if (style === 'gradient-fill' || style === 'rainbow-word') {
      const grd = ctx.createLinearGradient(0, posY - 20, 0, posY + 20);
      grd.addColorStop(0, config.highlightColor || '#ff00ff');
      grd.addColorStop(1, config.color || '#00ffff');
      ctx.fillStyle = grd;
      renderTextWithEffects(activeSeg.text, anchorX, posY, true);
    }
    else if (style === 'shadow-heavy') {
      ctx.shadowColor = 'rgba(0,0,0,0.8)';
      ctx.shadowBlur = 12;
      ctx.shadowOffsetY = 4;
      renderTextWithEffects(activeSeg.text, anchorX, posY, false);
    }
    else if (style === 'wave-bounce' || style === 'scale-pop') {
      const bounce = Math.sin(currentTime * 8) * 8 * scaleFactor;
      renderTextWithEffects(activeSeg.text, anchorX, posY + bounce, true);
    }
    else if (style === 'slide-in') {
      const progress = Math.min(1, (currentTime - activeSeg.start) / 0.3);
      const offset = (1 - progress) * 100 * scaleFactor;
      renderTextWithEffects(activeSeg.text, anchorX + offset, posY, false);
    }
    else if (style === 'minimal-clean' || style === 'soft-fade') {
      ctx.globalAlpha = 0.85;
      renderTextWithEffects(activeSeg.text, anchorX, posY, false);
    }
    else if (style === 'karaoke-classic' || style === 'center-focus' || style === 'bar-progress' || style === 'floating-words') {
      // Reuse karaoke or simple highlight
      renderTextWithEffects(activeSeg.text, anchorX, posY, true);
    }
    else if (style === 'bottom-bar') {
      ctx.save();
      const textMetrics = ctx.measureText(activeSeg.text);
      const textWidth = textMetrics.width;
      const padX = 28 * scaleFactor;
      const padY = 14 * scaleFactor;
      const barHeight = finalFontSize + padY * 2;
      const barWidth = textWidth + padX * 2;

      // Draw rounded translucent backdrop according to alignment
      ctx.fillStyle = 'rgba(10, 10, 15, 0.78)';
      ctx.strokeStyle = 'rgba(56, 189, 248, 0.4)';
      ctx.lineWidth = 1.5 * scaleFactor;
      
      let rx = anchorX - barWidth / 2;
      let textX = anchorX;
      if (alignment === 'left') {
        rx = anchorX - padX;
        textX = anchorX;
      } else if (alignment === 'right') {
        rx = anchorX - textWidth - padX;
        textX = anchorX;
      }
      const ry = posY - barHeight / 2;
      const radius = 12 * scaleFactor;

      ctx.beginPath();
      ctx.roundRect(rx, ry, barWidth, barHeight, radius);
      ctx.fill();
      ctx.stroke();

      // Text inside bar
      ctx.textAlign = alignment;
      ctx.fillStyle = config.highlightColor || config.color || '#ffffff';
      renderTextWithEffects(activeSeg.text, textX, posY, false);
      ctx.restore();
    }
    else if (EXTRA_LYRIC_STYLES.has(style)) {
      const text = activeSeg.text;
      const fs = finalFontSize;
      const base = config.color || '#e2e8f0';
      const accent = config.highlightColor || '#38bdf8';
      const textW = ctx.measureText(text).width;
      const startX = alignment === 'left' ? anchorX : alignment === 'right' ? anchorX - textW : anchorX - textW / 2;
      // words with timing (real if available, otherwise spread evenly over the line)
      const ws = words && words.length > 0
        ? words
        : text.trim().split(/\s+/).filter(Boolean).map((t, i, a) => ({
            word: t,
            start: activeSeg.start + (i / a.length) * segDuration,
            end: activeSeg.start + ((i + 1) / a.length) * segDuration,
          }));
      const fadeIn = clamp01(segElapsed / Math.min(0.3, segDuration * 0.3));
      const fadeOut = clamp01((activeSeg.end - currentTime) / Math.min(0.3, segDuration * 0.3));
      const edgeAlpha = Math.min(fadeIn, fadeOut);
      ctx.textAlign = 'left';

      if (style === 'karaoke-wipe') {
        let prog = segProgress;
        if (ws.length) {
          const wWidths = ws.map((w, i) => ctx.measureText(w.word + (i < ws.length - 1 ? ' ' : '')).width);
          const sum = wWidths.reduce((a, b) => a + b, 0) || 1;
          let acc = 0;
          for (let i = 0; i < ws.length; i++) {
            if (currentTime >= ws[i].end) acc += wWidths[i];
            else {
              if (currentTime > ws[i].start) acc += wWidths[i] * ((currentTime - ws[i].start) / Math.max(0.01, ws[i].end - ws[i].start));
              break;
            }
          }
          prog = acc / sum;
        }
        ctx.fillStyle = base;
        renderTextWithEffects(text, startX, posY, false);
        ctx.save();
        ctx.beginPath();
        ctx.rect(startX - fs, posY - fs, textW * clamp01(prog) + fs, fs * 2);
        ctx.clip();
        ctx.fillStyle = accent;
        renderTextWithEffects(text, startX, posY, true);
        ctx.restore();
      }
      else if (style === 'word-pop') {
        let x = startX;
        for (let i = 0; i < ws.length; i++) {
          const token = ws[i].word + (i < ws.length - 1 ? ' ' : '');
          const ww = ctx.measureText(token).width;
          const age = currentTime - ws[i].start;
          if (age >= 0) {
            const p = easeOutBack(age / 0.22);
            const cur = currentTime <= ws[i].end;
            ctx.save();
            ctx.translate(x + ww / 2, posY);
            ctx.scale(Math.max(0.01, p), Math.max(0.01, p));
            ctx.globalAlpha = Math.min(1, age / 0.1) * edgeAlpha;
            ctx.fillStyle = cur ? accent : base;
            renderTextWithEffects(token, -ww / 2, 0, cur);
            ctx.restore();
          }
          x += ww;
        }
      }
      else if (style === 'pill-highlight') {
        let x = startX;
        for (let i = 0; i < ws.length; i++) {
          const token = ws[i].word + (i < ws.length - 1 ? ' ' : '');
          const ww = ctx.measureText(token).width;
          const spaceW = i < ws.length - 1 ? ctx.measureText(' ').width : 0;
          const cur = currentTime >= ws[i].start && currentTime <= ws[i].end;
          if (cur) {
            const padX = fs * 0.22;
            ctx.save();
            ctx.fillStyle = accent;
            ctx.shadowColor = accent;
            ctx.shadowBlur = 18 * scaleFactor;
            ctx.beginPath();
            ctx.roundRect(x - padX, posY - fs * 0.62, ww - spaceW + padX * 2, fs * 1.24, fs * 0.5);
            ctx.fill();
            ctx.restore();
          }
          ctx.fillStyle = cur ? '#0b0b14' : base;
          if (cur) {
            ctx.save();
            ctx.shadowBlur = 0;
            ctx.fillText(token, x, posY);
            ctx.restore();
          } else {
            renderTextWithEffects(token, x, posY, false);
          }
          x += ww;
        }
      }
      else if (style === 'cinematic-fade') {
        const total = Math.max(0.4, segDuration);
        const p = clamp01(segElapsed / total);
        const spacing = fs * (0.02 + 0.14 * easeOutCubic(p));
        const hasLS = 'letterSpacing' in ctx;
        if (hasLS) (ctx as any).letterSpacing = `${spacing}px`;
        const w = ctx.measureText(text).width;
        const sx = alignment === 'left' ? anchorX : alignment === 'right' ? anchorX - w : anchorX - w / 2;
        ctx.globalAlpha = Math.min(clamp01(segElapsed / 0.6), clamp01((activeSeg.end - currentTime) / 0.45));
        ctx.fillStyle = config.highlightColor || base;
        renderTextWithEffects(text, sx, posY, true);
        if (hasLS) (ctx as any).letterSpacing = '0px';
      }
      else if (style === 'neon-sign') {
        const flick = hash1(Math.floor(currentTime * 14)) > 0.94 ? 0.55 : 1;
        ctx.globalAlpha = flick * edgeAlpha;
        ctx.fillStyle = accent;
        for (const [blur, a] of [[46, 0.5], [22, 0.7], [9, 1]] as const) {
          ctx.shadowColor = accent;
          ctx.shadowBlur = blur * scaleFactor;
          ctx.globalAlpha = flick * edgeAlpha * a;
          ctx.fillText(text, startX, posY);
        }
        ctx.shadowBlur = 0;
        ctx.globalAlpha = flick * edgeAlpha;
        ctx.fillStyle = '#ffffff';
        ctx.fillText(text, startX, posY);
        // thin tube outline
        ctx.lineWidth = 1.2 * scaleFactor;
        ctx.strokeStyle = accent;
        ctx.strokeText(text, startX, posY);
      }
      else if (style === 'vhs-rgb') {
        const off = (2.5 + (rawBeatFactor - 1) * 10 * sensitivity) * scaleFactor;
        const jy = hash1(Math.floor(currentTime * 24)) > 0.9 ? (hash1(Math.floor(currentTime * 24) + 7) - 0.5) * 6 * scaleFactor : 0;
        ctx.globalAlpha = edgeAlpha;
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        ctx.shadowBlur = 0;
        ctx.fillStyle = 'rgba(255,0,70,0.85)';
        ctx.fillText(text, startX - off, posY + jy);
        ctx.fillStyle = 'rgba(0,225,255,0.85)';
        ctx.fillText(text, startX + off, posY - jy);
        ctx.restore();
        ctx.fillStyle = config.color || '#ffffff';
        renderTextWithEffects(text, startX, posY, false);
        // scanlines
        ctx.fillStyle = 'rgba(0,0,0,0.18)';
        for (let y = posY - fs * 0.7; y < posY + fs * 0.7; y += 4 * scaleFactor) ctx.fillRect(startX - 6, y, textW + 12, 1.2 * scaleFactor);
      }
      else if (style === 'gold-luxury') {
        ctx.globalAlpha = edgeAlpha;
        const g = ctx.createLinearGradient(0, posY - fs * 0.6, 0, posY + fs * 0.6);
        g.addColorStop(0, '#fff6c7');
        g.addColorStop(0.45, '#f6c445');
        g.addColorStop(0.55, '#b8860b');
        g.addColorStop(1, '#f9dd7a');
        ctx.lineWidth = Math.max(2, fs * 0.07);
        ctx.strokeStyle = '#4a2f05';
        ctx.shadowColor = 'rgba(0,0,0,0.65)';
        ctx.shadowBlur = 10 * scaleFactor;
        ctx.shadowOffsetY = 3 * scaleFactor;
        ctx.strokeText(text, startX, posY);
        ctx.fillStyle = g;
        ctx.fillText(text, startX, posY);
        ctx.shadowColor = 'transparent';
        // moving shine band
        const p = ((currentTime * 0.35) % 1.6) - 0.3;
        const sg = ctx.createLinearGradient(startX, 0, startX + textW, 0);
        const c = clamp01(p);
        sg.addColorStop(0, 'rgba(255,255,255,0)');
        sg.addColorStop(clamp01(c - 0.08), 'rgba(255,255,255,0)');
        sg.addColorStop(c, 'rgba(255,255,255,0.85)');
        sg.addColorStop(clamp01(c + 0.08), 'rgba(255,255,255,0)');
        sg.addColorStop(1, 'rgba(255,255,255,0)');
        ctx.fillStyle = sg;
        ctx.fillText(text, startX, posY);
      }
      else if (style === 'ice-chrome') {
        ctx.globalAlpha = edgeAlpha;
        const g = ctx.createLinearGradient(0, posY - fs * 0.6, 0, posY + fs * 0.6);
        g.addColorStop(0, '#ffffff');
        g.addColorStop(0.46, '#9ccbff');
        g.addColorStop(0.5, '#274a78');
        g.addColorStop(0.58, '#7fb4ee');
        g.addColorStop(1, '#eaf4ff');
        ctx.lineWidth = Math.max(2, fs * 0.06);
        ctx.strokeStyle = '#06182d';
        ctx.shadowColor = 'rgba(80,170,255,0.85)';
        ctx.shadowBlur = 16 * scaleFactor;
        ctx.strokeText(text, startX, posY);
        ctx.shadowBlur = 0;
        ctx.fillStyle = g;
        ctx.fillText(text, startX, posY);
      }
      else if (style === 'comic-3d') {
        ctx.globalAlpha = edgeAlpha;
        const depth = Math.max(4, Math.round(fs * 0.12));
        ctx.shadowBlur = 0;
        ctx.fillStyle = '#16122b';
        ctx.lineJoin = 'round';
        ctx.lineWidth = Math.max(4, fs * 0.16);
        ctx.strokeStyle = '#16122b';
        for (let i = depth; i >= 1; i--) {
          ctx.strokeText(text, startX + i * 0.9 * scaleFactor, posY + i * 0.9 * scaleFactor);
          ctx.fillText(text, startX + i * 0.9 * scaleFactor, posY + i * 0.9 * scaleFactor);
        }
        ctx.strokeStyle = '#000000';
        ctx.strokeText(text, startX, posY);
        ctx.fillStyle = config.highlightColor || '#ffd60a';
        ctx.fillText(text, startX, posY);
      }
      else if (style === 'lower-third') {
        const p = easeOutCubic(segElapsed / 0.35);
        const padX = fs * 0.5;
        const barH = fs * 1.5;
        const left = startX - padX;
        const slide = (1 - p) * -70 * scaleFactor;
        ctx.globalAlpha = Math.min(p, fadeOut);
        ctx.save();
        ctx.translate(slide, 0);
        ctx.fillStyle = 'rgba(8,8,16,0.72)';
        ctx.beginPath();
        ctx.roundRect(left, posY - barH / 2, textW + padX * 2, barH, 8 * scaleFactor);
        ctx.fill();
        ctx.fillStyle = accent;
        ctx.beginPath();
        ctx.roundRect(left, posY - barH / 2, 7 * scaleFactor, barH, [8 * scaleFactor, 0, 0, 8 * scaleFactor]);
        ctx.fill();
        ctx.fillStyle = config.color || '#ffffff';
        renderTextWithEffects(text, startX, posY, false);
        ctx.restore();
      }
      else if (style === 'letter-cascade' || style === 'wave-letters') {
        const chars = Array.from(text);
        const stagger = Math.min(0.03, 0.7 / Math.max(1, chars.length));
        for (let i = 0; i < chars.length; i++) {
          const ch = chars[i];
          if (ch === ' ') continue;
          const x = startX + ctx.measureText(chars.slice(0, i).join('')).width;
          if (style === 'letter-cascade') {
            const p = clamp01((segElapsed - i * stagger) / 0.28);
            if (p <= 0) continue;
            ctx.save();
            ctx.globalAlpha = p * fadeOut;
            ctx.fillStyle = base;
            renderTextWithEffects(ch, x, posY - (1 - easeOutBack(p)) * fs * 0.9, p < 1);
            ctx.restore();
          } else {
            const wv = Math.sin(currentTime * 5 + i * 0.55);
            ctx.save();
            ctx.globalAlpha = edgeAlpha;
            ctx.fillStyle = wv > 0.55 ? accent : base;
            renderTextWithEffects(ch, x, posY + wv * fs * 0.12, wv > 0.55);
            ctx.restore();
          }
        }
      }
      else if (style === 'shake-beat') {
        const k = Math.max(0, beatFactor - 1);
        const n = Math.floor(currentTime * 30);
        const jx = (hash1(n) - 0.5) * 14 * k * scaleFactor;
        const jy = (hash1(n + 31) - 0.5) * 10 * k * scaleFactor;
        ctx.save();
        ctx.translate(anchorX + jx, posY + jy);
        ctx.scale(1 + k * 0.28, 1 + k * 0.28);
        ctx.globalAlpha = edgeAlpha;
        ctx.textAlign = alignment;
        ctx.fillStyle = accent;
        renderTextWithEffects(text, 0, 0, true);
        ctx.restore();
      }
      else if (style === 'prev-next-focus') {
        const idx = this.lastIndex;
        const prev = segments[idx - 1];
        const next = segments[idx + 1];
        const lh = fs * 1.55 * (config.lineSpacing ?? 1.0);
        ctx.textAlign = alignment;
        const side = (t: string, yy: number) => {
          ctx.save();
          ctx.globalAlpha = 0.38;
          ctx.translate(anchorX, yy);
          ctx.scale(0.78, 0.78);
          ctx.fillStyle = base;
          renderTextWithEffects(t, 0, 0, false);
          ctx.restore();
        };
        if (prev) side(prev.text, posY - lh);
        if (next) side(next.text, posY + lh);
        ctx.globalAlpha = edgeAlpha * 0.4 + 0.6;
        ctx.fillStyle = accent;
        renderTextWithEffects(text, anchorX, posY, true);
      }
      else if (style === 'blur-reveal') {
        const p = easeOutCubic(segElapsed / 0.5);
        const q = 1 - clamp01((activeSeg.end - currentTime) / 0.35);
        const blurPx = ((1 - p) * 16 + q * 10) * scaleFactor;
        if ('filter' in ctx && blurPx > 0.4) (ctx as any).filter = `blur(${blurPx.toFixed(1)}px)`;
        ctx.globalAlpha = p * (1 - q * 0.85);
        ctx.fillStyle = config.highlightColor || base;
        ctx.fillText(text, startX, posY);
        if ('filter' in ctx) (ctx as any).filter = 'none';
      }
      else if (style === 'underline-sweep') {
        ctx.globalAlpha = edgeAlpha;
        ctx.fillStyle = base;
        renderTextWithEffects(text, startX, posY, false);
        const p = easeOutCubic(segElapsed / Math.min(0.6, segDuration * 0.6));
        ctx.shadowColor = accent;
        ctx.shadowBlur = 10 * scaleFactor;
        ctx.fillStyle = accent;
        ctx.beginPath();
        ctx.roundRect(startX, posY + fs * 0.62, textW * p, Math.max(3, fs * 0.07), 4 * scaleFactor);
        ctx.fill();
      }
    }
    // DEFAULT FALLBACK
    else {
      ctx.textAlign = alignment;
      ctx.fillStyle = config.color || '#ffffff';
      renderTextWithEffects(activeSeg.text, anchorX, posY, false);
    }

    ctx.restore();
  }
}
