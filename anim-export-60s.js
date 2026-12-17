(function(){
"use strict";
const MUXER_URL = "https://cdn.jsdelivr.net/npm/mp4-muxer@5.2.2/build/mp4-muxer.min.js";
const LOOP_MS = 10000;
const DURATION_SEC = 60;

function loadScript(src){
  return new Promise((res, rej) => {
    const s = document.createElement("script");
    s.src = src;
    s.onload = res;
    s.onerror = () => rej(new Error("Failed to load " + src));
    document.head.appendChild(s);
  });
}

function triggerDownload(blob, filename){
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.style.display = "none";
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
}

function createRenderer(sC, W, H){
  const sc = Math.max(W, H) / 1080;
  const rc = document.createElement("canvas");
  rc.width = W;
  rc.height = H;
  const x = rc.getContext("2d", { alpha: false });

  const sh = document.createElement("canvas");
  sh.width = Math.max(2, (0.44 * W) | 0);
  sh.height = H;
  const gx = sh.getContext("2d");
  const gr = gx.createLinearGradient(0, 0, sh.width, H);
  gr.addColorStop(0, "rgba(255,255,255,0)");
  gr.addColorStop(0.5, "rgba(255,255,255,0.48)");
  gr.addColorStop(1, "rgba(255,255,255,0)");
  gx.fillStyle = gr;
  gx.fillRect(0, 0, sh.width, H);

  const colors = ["#01b876", "#ffd166", "#ef476f", "#4cc9f0", "#ffffff"];
  const particles = Array.from({ length: 65 }, (_, i) => ({
    x: Math.random() * W,
    y: (-20 - 120 * Math.random()) * sc,
    vx: 4.5 * (Math.random() - 0.5) * sc,
    vy: (3 + 4.5 * Math.random()) * sc,
    sz: (6 + 6 * Math.random()) * sc,
    c: colors[i % 5],
    rt: 6.283 * Math.random()
  }));

  function draw(rawT){
    const lt = ((rawT % LOOP_MS) + LOOP_MS) % LOOP_MS;
    const fo = lt > 9600 ? (lt - 9600) / 400 : 0;
    const t = Math.min(1, lt / 950);
    const e = 1 - Math.pow(1 - t, 4);
    const al = Math.max(0, Math.min(1, fo ? 1 - fo : e));
    const sz = fo ? 1 - 0.02 * fo : 0.9 + 0.1 * e;
    const oy = fo ? -8 * sc * fo : (1 - e) * 28 * sc;

    x.fillStyle = "#eef7f2";
    x.fillRect(0, 0, W, H);
    x.save();
    x.globalAlpha = al;
    x.translate(W / 2, H / 2 + oy);
    x.scale(sz, sz);
    x.drawImage(sC, -W / 2, -H / 2, W, H);
    if (lt >= 500) {
      const p = ((lt - 500) % 3600) / 2160;
      if (p <= 1) {
        const u = 0.5 - 0.5 * Math.cos(Math.PI * p);
        x.drawImage(sh, (2.4 * u - 1.2) * W - sh.width / 2, -H / 2);
      }
    }
    x.restore();

    for (const p of particles) {
      p.x += p.vx;
      p.y += p.vy;
      p.rt += 0.08;
      if (p.y > H + 20) {
        p.y = -20 * sc;
        p.x = Math.random() * W;
      }
      x.save();
      x.translate(p.x, p.y);
      x.rotate(p.rt);
      x.fillStyle = p.c;
      x.fillRect(-p.sz / 2, -p.sz / 2, p.sz, 0.65 * p.sz);
      x.restore();
    }
  }

  function free(){
    rc.width = 0;
    rc.height = 0;
    sh.width = 0;
    sh.height = 0;
  }

  return { rc, draw, free };
}

async function encodeWebCodecs(sC, animBtn, baseName){
  if (!window.VideoEncoder || !window.VideoFrame) {
    throw new Error("WebCodecs unavailable");
  }
  if (!window.Mp4Muxer) {
    await loadScript(MUXER_URL);
  }
  const { Muxer, ArrayBufferTarget } = window.Mp4Muxer;
  const W = Math.max(2, sC.width & ~1);
  const H = Math.max(2, sC.height & ~1);
  const fps = 30;
  const totalFrames = fps * DURATION_SEC; // EXACT 60.000 seconds at 30.00 fps (6 x 10s reveal loops)
  const codecs = ["avc1.640033", "avc1.4D4033", "avc1.42E028", "avc1.42001f"];

  let cfg = null;
  for (const codec of codecs) {
    const candidate = { codec, width: W, height: H, bitrate: 6000000, framerate: fps };
    try {
      const check = await VideoEncoder.isConfigSupported(candidate);
      if (check && check.supported) {
        cfg = check.config || candidate;
        break;
      }
    } catch (_) {}
  }
  if (!cfg) {
    throw new Error("No supported H.264 VideoEncoder config");
  }

  const target = new ArrayBufferTarget();
  const muxer = new Muxer({
    target,
    video: { codec: "avc", width: W, height: H },
    fastStart: "in-memory"
  });

  const { rc, draw, free } = createRenderer(sC, W, H);
  let encErr = null;
  const encoder = new VideoEncoder({
    output: (chunk, meta) => muxer.addVideoChunk(chunk, meta),
    error: (err) => { encErr = err; }
  });
  encoder.configure(cfg);

  const frameUs = Math.round(1000000 / fps);
  try {
    for (let f = 0; f < totalFrames; f++) {
      if (encErr) throw encErr;
      draw(((f * 1000) / fps) % LOOP_MS);
      const vf = new VideoFrame(rc, { timestamp: f * frameUs, duration: frameUs });
      encoder.encode(vf, { keyFrame: f % 60 === 0 });
      vf.close();
      while (encoder.encodeQueueSize > 8) {
        await new Promise((r) => setTimeout(r, 8));
      }
      if (f % 10 === 0) {
        animBtn.textContent = Math.min(99, Math.round(((f + 1) / totalFrames) * 100)) + "%";
        await new Promise((r) => setTimeout(r, 0));
      }
    }
    await encoder.flush();
    if (encErr) throw encErr;
    encoder.close();
    muxer.finalize();
    animBtn.textContent = "100%";
    triggerDownload(new Blob([target.buffer], { type: "video/mp4" }), baseName + ".mp4");
  } finally {
    try { if (encoder.state !== "closed") encoder.close(); } catch (_) {}
    free();
  }
}

async function encodeMediaRecorderFallback(sC, animBtn, baseName){
  if (typeof MediaRecorder === "undefined" || !sC.captureStream) {
    throw new Error("MediaRecorder unavailable");
  }
  const mS = Math.min(1080 / Math.min(sC.width, sC.height), 1);
  const W = Math.max(2, (sC.width * mS) & ~1);
  const H = Math.max(2, (sC.height * mS) & ~1);
  const { rc, draw, free } = createRenderer(sC, W, H);
  const cands = [
    "video/mp4;codecs=avc1.640033",
    "video/mp4;codecs=avc1.4D4033",
    "video/mp4",
    "video/webm;codecs=vp8",
    "video/webm;codecs=vp9",
    "video/webm"
  ];
  const mime = cands.find((m) => MediaRecorder.isTypeSupported && MediaRecorder.isTypeSupported(m)) || "";
  const stream = rc.captureStream(30);
  const chunks = [];
  let mr;
  try {
    mr = new MediaRecorder(stream, mime ? { mimeType: mime, videoBitsPerSecond: 6000000 } : { videoBitsPerSecond: 6000000 });
  } catch (_) {
    mr = new MediaRecorder(stream);
  }
  const cleanup = () => {
    try { stream.getTracks().forEach((t) => t.stop()); } catch (_) {}
    free();
  };
  await new Promise((res, rej) => {
    const stopAt = DURATION_SEC * 1000 + 200;
    let stopped = false, finished = false, timer = 0, busy = false;
    const finish = () => {
      if (finished) return;
      finished = true;
      clearInterval(timer);
      cleanup();
      const type = mr.mimeType || mime || "video/webm";
      const blob = new Blob(chunks, { type });
      if (!blob.size) return rej(new Error("Empty video"));
      triggerDownload(blob, baseName + (type.includes("mp4") ? ".mp4" : ".webm"));
      res();
    };
    const stopAll = () => {
      if (stopped) return;
      stopped = true;
      clearInterval(timer);
      setTimeout(finish, 1500);
      if (mr.state !== "inactive") mr.stop();
    };
    mr.ondataavailable = (e) => { if (e.data && e.data.size > 0) chunks.push(e.data); };
    mr.onerror = (e) => { clearInterval(timer); cleanup(); rej(e.error || e); };
    mr.onstop = finish;
    try { mr.start(1000); } catch (e) { cleanup(); return rej(e); }
    const t0 = performance.now();
    const tick = () => {
      if (busy || stopped) return;
      busy = true;
      const el = performance.now() - t0;
      draw(el % LOOP_MS);
      animBtn.textContent = Math.min(99, Math.round((el / stopAt) * 100)) + "%";
      busy = false;
      if (el >= stopAt) stopAll();
    };
    tick();
    timer = setInterval(tick, 33);
  });
}

window.__wnExport2K = async function(sC, animBtn, statusEl, occ, renderFn){
  if (typeof renderFn === "function") renderFn();
  const baseName = "wishnite-" + (String(occ || "card").toLowerCase().replace(/[^a-z0-9]+/g, "-") || "card") + "-animated";
  try {
    await encodeWebCodecs(sC, animBtn, baseName);
  } catch (err) {
    await encodeMediaRecorderFallback(sC, animBtn, baseName);
  }
};
})();
