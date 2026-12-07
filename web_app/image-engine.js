function createEngine(makeCanvas, decode) {
  let source;
  let sourceFile;
  const scaleTo = (w, h, limit) => Math.min(1, limit / Math.max(w, h));
  const encode = (canvas, format, quality) => canvas.convertToBlob
    ? canvas.convertToBlob({ type: 'image/' + format, quality })
    : new Promise((resolve, reject) => canvas.toBlob(
      blob => blob ? resolve(blob) : reject(new Error('Не удалось закодировать изображение. Уменьшите масштаб.')),
      'image/' + format, quality
    ));
  const close = image => image?.close?.();
  const free = canvas => { canvas.width = canvas.height = 1; };

  async function getSource(file) {
    if (sourceFile !== file) {
      close(source);
      source = null;
      sourceFile = null;
      source = await decode(file);
      sourceFile = file;
    }
    return source;
  }

  function paintEffects(ctx, w, h, settings, scale) {
    const { chroma, grain, lines, jitter } = settings;
    if (!(chroma || grain || lines || jitter)) return;
    const pixels = ctx.getImageData(0, 0, w, h);
    const data = pixels.data;
    const copy = chroma || jitter ? data.slice() : data;
    const clip = x => Math.max(0, Math.min(w - 1, x));
    const offset = Math.sign(chroma) * Math.max(chroma ? 1 : 0, Math.round(Math.abs(chroma) * scale));
    const maxShift = Math.round(jitter * scale);
    const stripe = Math.max(1, Math.round(2 * scale));
    let random = 123456789;
    function noise() {
      random = (Math.imul(random, 1664525) + 1013904223) >>> 0;
      return random / 4294967296 - .5;
    }
    for (let y = 0; y < h; y++) {
      const row = y * w * 4;
      const shift = maxShift ? Math.round(noise() * 2 * maxShift) : 0;
      const shade = Math.floor(y / stripe) % 2 ? 1 - lines / 150 : 1;
      for (let x = 0; x < w; x++) {
        const index = row + x * 4;
        const center = x + shift;
        const n = grain ? noise() * grain * 2 : 0;
        data[index] = copy[row + clip(center - offset) * 4] * shade + n;
        data[index + 1] = copy[row + clip(center) * 4 + 1] * shade + n;
        data[index + 2] = copy[row + clip(center + offset) * 4 + 2] * shade + n;
        data[index + 3] = copy[row + clip(center) * 4 + 3];
      }
    }
    ctx.putImageData(pixels, 0, 0);
  }

  function prepare(image, settings, full) {
    const scale = settings.scale / 100;
    const width = Math.max(1, Math.round(image.width * scale));
    const height = Math.max(1, Math.round(image.height * scale));
    const restore = settings.restore && scale !== 1;
    const factor = full ? 1 : scaleTo(restore ? image.width : width, restore ? image.height : height, 1152);
    const w = Math.max(1, Math.round(width * factor));
    const h = Math.max(1, Math.round(height * factor));
    const canvas = makeCanvas(w, h);
    const pixels = settings.chroma || settings.grain || settings.lines || settings.jitter;
    const ctx = canvas.getContext('2d', { willReadFrequently: Boolean(pixels) });
    const blockSize = settings.block > 1 ? Math.max(2, Math.round(settings.block * factor)) : 1;
    const reduced = blockSize > 1 && makeCanvas(Math.max(1, Math.ceil(w / blockSize)), Math.max(1, Math.ceil(h / blockSize)));
    try {
      const drawCtx = reduced ? reduced.getContext('2d') : ctx;
      const dest = reduced || canvas;
      if (settings.format === 'jpeg') {
        drawCtx.fillStyle = '#fff';
        drawCtx.fillRect(0, 0, dest.width, dest.height);
      }
      drawCtx.imageSmoothingQuality = 'high';
      const filtered = settings.saturation !== 100 || settings.contrast !== 100;
      if (filtered && 'filter' in drawCtx) {
        drawCtx.filter = 'contrast(' + settings.contrast + '%) saturate(' + settings.saturation + '%)';
      }
      drawCtx.drawImage(image, 0, 0, dest.width, dest.height);
      if (filtered && !('filter' in drawCtx)) {
        const colors = drawCtx.getImageData(0, 0, dest.width, dest.height);
        const channels = colors.data;
        const saturation = settings.saturation / 100;
        const contrast = settings.contrast / 100;
        for (let i = 0; i < channels.length; i += 4) {
          const gray = channels[i] * .213 + channels[i + 1] * .715 + channels[i + 2] * .072;
          for (let c = 0; c < 3; c++) {
            channels[i + c] = (gray + (channels[i + c] - gray) * saturation - 128) * contrast + 128;
          }
        }
        drawCtx.putImageData(colors, 0, 0);
      }
      if (reduced) {
        ctx.imageSmoothingEnabled = false;
        ctx.drawImage(reduced, 0, 0, w, h);
      }
      paintEffects(ctx, w, h, settings, factor);
    } finally {
      if (reduced) free(reduced);
    }
    return {
      canvas, width: restore ? image.width : width, height: restore ? image.height : height, factor, restore
    };
  }

  async function render(prepared, settings, quality, check) {
    let canvas = prepared.canvas;
    const { width, height, restore, factor } = prepared;
    const w = canvas.width;
    const h = canvas.height;
    let passesCanvas;
    let outputCanvas;
    try {
      if (settings.passes > 1) {
        passesCanvas = makeCanvas(w, h);
        const ctx = passesCanvas.getContext('2d');
        for (let pass = 1; pass < settings.passes; pass++) {
          check();
          const jpeg = await encode(canvas, 'jpeg', quality);
          const decoded = await decode(jpeg);
          const shift = Math.min(w - 1, h - 1, Math.round(2 * factor));
          try {
            ctx.fillStyle = '#fff';
            ctx.fillRect(0, 0, w, h);
            ctx.drawImage(decoded, shift, shift, w - shift, h - shift);
          } finally {
            close(decoded);
          }
          canvas = passesCanvas;
        }
      }
      if (restore) {
        outputCanvas = makeCanvas(Math.max(1, Math.round(width * factor)), Math.max(1, Math.round(height * factor)));
        const ctx = outputCanvas.getContext('2d');
        ctx.imageSmoothingEnabled = false;
        ctx.drawImage(canvas, 0, 0, outputCanvas.width, outputCanvas.height);
        canvas = outputCanvas;
      }
      check();
      const blob = await encode(canvas, settings.format, quality);
      if (blob.type !== 'image/' + settings.format) {
        throw new Error('Этот браузер не поддерживает экспорт в выбранный формат.');
      }
      return { blob, width, height, sampleWidth: canvas.width, sampleHeight: canvas.height, exact: factor === 1 };
    } finally {
      if (passesCanvas) free(passesCanvas);
      if (outputCanvas) free(outputCanvas);
    }
  }

  async function analyze(image, blob, check) {
    const processed = await decode(blob);
    const factor = scaleTo(processed.width, processed.height, 1024);
    const w = Math.max(1, Math.round(processed.width * factor));
    const h = Math.max(1, Math.round(processed.height * factor));
    const canvas = makeCanvas(w, h);
    try {
      check();
      const ctx = canvas.getContext('2d', { willReadFrequently: true });
      const read = bitmap => {
        ctx.fillStyle = '#fff';
        ctx.fillRect(0, 0, w, h);
        ctx.drawImage(bitmap, 0, 0, w, h);
        return ctx.getImageData(0, 0, w, h);
      };
      const a = read(image).data;
      const heat = read(processed);
      const b = heat.data;
      const palette = [[21, 27, 40], [66, 94, 161], [103, 173, 137], [235, 193, 95], [238, 113, 86]];
      const ramp = Array.from({ length: 256 }, (_, i) => {
        const t = Math.min(3.9999, i / 13);
        const from = Math.floor(t);
        return palette[from].map((value, c) => value + (palette[from + 1][c] - value) * (t - from));
      });
      let total = 0;
      for (let i = 0; i < b.length; i += 4) {
        const r = a[i] - b[i];
        const g = a[i + 1] - b[i + 1];
        const blue = a[i + 2] - b[i + 2];
        const error = (r * r + g * g + blue * blue) / 3;
        total += error;
        const rgb = ramp[Math.round(Math.sqrt(error))];
        b[i] = rgb[0];
        b[i + 1] = rgb[1];
        b[i + 2] = rgb[2];
      }
      ctx.putImageData(heat, 0, 0);
      const rmse = Math.sqrt(total / (w * h));
      return { blob: await encode(canvas, 'png'), rmse, psnr: rmse ? 20 * Math.log10(255 / rmse) : Infinity, w, h };
    } finally {
      close(processed);
      free(canvas);
    }
  }

  return async function run(job, check) {
    const started = performance.now();
    const image = await getSource(job.file);
    check();
    let result;
    if (job.kind === 'analyze') {
      result = await analyze(image, job.blob, check);
    } else {
      const prepared = prepare(image, job.settings, job.full);
      try {
        const renderQuality = quality => render(prepared, job.settings, quality / 100, check);
        if (job.kind === 'fit') {
          let low = 0;
          let high = 100;
          let best;
          let minimum;
          while (low <= high) {
            check();
            const quality = (low + high) >> 1;
            const candidate = { ...await renderQuality(quality), quality };
            if (!minimum || candidate.blob.size < minimum.blob.size) minimum = candidate;
            if (candidate.blob.size <= job.target) {
              best = candidate;
              low = quality + 1;
            } else {
              high = quality - 1;
            }
          }
          result = { ...(best || minimum), hit: Boolean(best) };
        } else {
          result = await renderQuality(job.settings.quality);
        }
      } finally {
        free(prepared.canvas);
      }
    }
    check();
    return { ...result, elapsed: Math.round(performance.now() - started) };
  };
}

function workerMain() {
  let cancelledThrough = 0;
  let file;
  const engine = createEngine((w, h) => new OffscreenCanvas(w, h), blob => createImageBitmap(blob));
  self.onmessage = async ({ data }) => {
    if (data.cancel) {
      cancelledThrough = Math.max(cancelledThrough, data.cancel);
      return;
    }
    const { id, job } = data;
    if (job.file) file = job.file;
    try {
      const result = await engine({ ...job, file }, () => {
        if (id <= cancelledThrough) throw new Error('cancelled');
      });
      self.postMessage({ result });
    } catch (error) {
      self.postMessage({ error: error.message || 'Ошибка обработки изображения.' });
    }
  };
}
