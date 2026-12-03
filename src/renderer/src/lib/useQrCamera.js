import { useEffect, useRef, useState } from "react";
import jsQR from "jsqr";

// Najveća strana slike koja se dekodira u cijelom kadru.
const MAX_SCAN_SIZE = 960;
// Udio kadra (po širini i visini) koji se u svakom drugom pokušaju dekodira
// u punoj rezoluciji - za mali ili udaljen QR kod.
const CENTER_CROP = 0.6;
// Razmak između pokušaja dekodiranja (~12 u sekundi). setTimeout umjesto
// requestAnimationFrame da skeniranje radi i kad prozor nije u fokusu.
const SCAN_INTERVAL_MS = 80;
// Ako se kamera izgubi (npr. telefon kao web kamera se diskonektuje), novi
// pokušaj otvaranja nakon ovoliko ms.
const RETRY_MS = 3000;

function openCamera() {
  if (!navigator.mediaDevices?.getUserMedia) {
    return Promise.reject(new Error("unsupported"));
  }
  return navigator.mediaDevices.getUserMedia({
    video: {
      facingMode: { ideal: "environment" },
      width: { ideal: 1280 },
      height: { ideal: 720 },
    },
    audio: false,
  });
}

function stopStream(stream) {
  stream?.getTracks().forEach((track) => track.stop());
}

export function cameraErrorMessage(err) {
  if (err?.name === "NotAllowedError") {
    return "Pristup kameri je odbijen. Provjerite Windows postavke privatnosti za kameru.";
  }
  if (err?.name === "NotFoundError") {
    return "Nije pronađena web kamera.";
  }
  if (err?.name === "NotReadableError") {
    return "Kameru trenutno koristi drugi program.";
  }
  return `Kamera se ne može pokrenuti: ${err?.message || err}`;
}

// Jedan kadar sa kamere -> tekst QR koda ili undefined. Naizmjenično se
// dekodira cijeli (smanjen) kadar i središnji isječak u punoj rezoluciji.
function decodeFrame(video, canvas, ctx, centerCrop) {
  const vw = video.videoWidth;
  const vh = video.videoHeight;
  let sx = 0;
  let sy = 0;
  let sw = vw;
  let sh = vh;
  if (centerCrop) {
    sw = Math.round(vw * CENTER_CROP);
    sh = Math.round(vh * CENTER_CROP);
    sx = Math.round((vw - sw) / 2);
    sy = Math.round((vh - sh) / 2);
  }
  const scale = Math.min(1, MAX_SCAN_SIZE / Math.max(sw, sh));
  const width = Math.round(sw * scale);
  const height = Math.round(sh * scale);
  canvas.width = width;
  canvas.height = height;
  ctx.drawImage(video, sx, sy, sw, sh, 0, 0, width, height);
  const image = ctx.getImageData(0, 0, width, height);
  return jsQR(image.data, width, height, { inversionAttempts: "attemptBoth" })
    ?.data;
}

// Kamera prikazuje sliku u <video ref={videoRef}> (ili u video elementu van
// stranice ako je videoRef null).
// - keepOpen=true: kamera je otvorena cijelo vrijeme dok je komponenta na
//   ekranu (telefon kao web kamera se ne diskonektuje), a active samo pali i
//   gasi dekodiranje. Izgubljena kamera se sama ponovo otvara.
// - keepOpen=false: kamera radi samo dok je active=true.
// Prvi dekodiran tekst ide u onDecoded i dekodiranje staje - pozivalac ga
// ponovo pokreće tako što active prebaci na false pa na true.
// Vraća poruku greške kamere ili null.
export function useQrCamera(videoRef, { active, onDecoded, keepOpen = false }) {
  const [cameraError, setCameraError] = useState(null);
  const [video, setVideo] = useState(null);
  const [retry, setRetry] = useState(0);

  const onDecodedRef = useRef(onDecoded);
  useEffect(() => {
    onDecodedRef.current = onDecoded;
  }, [onDecoded]);

  const cameraOn = keepOpen || active;

  // Otvaranje kamere
  useEffect(() => {
    if (!cameraOn) return undefined;

    setCameraError(null);
    const el = videoRef?.current ?? document.createElement("video");
    el.muted = true;
    el.playsInline = true;
    let cancelled = false;
    let stream = null;
    let retryId = 0;

    const scheduleRetry = () => {
      if (cancelled || !keepOpen) return;
      retryId = window.setTimeout(() => setRetry((n) => n + 1), RETRY_MS);
    };

    openCamera()
      .then((s) => {
        if (cancelled) {
          stopStream(s);
          return;
        }
        stream = s;
        s.getVideoTracks().forEach((track) =>
          track.addEventListener("ended", () => {
            if (cancelled) return;
            setVideo(null);
            setCameraError("Kamera je izgubljena - ponovno povezivanje...");
            scheduleRetry();
          }),
        );
        el.srcObject = s;
        el.play().catch(() => {});
        setVideo(el);
      })
      .catch((err) => {
        if (cancelled) return;
        setCameraError(cameraErrorMessage(err));
        scheduleRetry();
      });

    return () => {
      cancelled = true;
      window.clearTimeout(retryId);
      setVideo(null);
      stopStream(stream);
      el.srcObject = null;
    };
  }, [cameraOn, keepOpen, retry, videoRef]);

  // Dekodiranje
  useEffect(() => {
    if (!active || !video) return undefined;

    const canvas = document.createElement("canvas");
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    let cancelled = false;
    let timerId = 0;
    let centerCrop = false;

    const tick = () => {
      if (cancelled) return;
      if (video.readyState >= 2 && video.videoWidth > 0) {
        const text = decodeFrame(video, canvas, ctx, centerCrop);
        centerCrop = !centerCrop;
        if (text) {
          onDecodedRef.current(text);
          return;
        }
      }
      timerId = window.setTimeout(tick, SCAN_INTERVAL_MS);
    };
    tick();

    return () => {
      cancelled = true;
      window.clearTimeout(timerId);
    };
  }, [active, video]);

  return cameraError;
}
