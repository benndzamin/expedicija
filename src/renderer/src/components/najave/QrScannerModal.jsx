import { useEffect, useRef, useState } from "react";
import { skenirajQrNajave } from "../../data/najaveRepository";
import { parseQrPayload, scanResultMessage } from "../../lib/qrNajava";
import { useQrCamera } from "../../lib/useQrCamera";

// Skeniranje QR koda vozača web kamerom. Baza provjerava najavu
// (scan_announcement_qr); za važeću najavu se poziva onFound(najava), a
// inače se prikazuje razlog (nije odobrena / nevažeći kod).
export default function QrScannerModal({ onFound, onRejected, onClose }) {
  const videoRef = useRef(null);
  const [scan, setScan] = useState({ phase: "scanning", message: null });

  const onFoundRef = useRef(onFound);
  const onRejectedRef = useRef(onRejected);
  useEffect(() => {
    onFoundRef.current = onFound;
    onRejectedRef.current = onRejected;
  }, [onFound, onRejected]);

  // Rezultat provjere koji stigne nakon zatvaranja modala se ignoriše.
  const closedRef = useRef(false);
  useEffect(() => {
    closedRef.current = false;
    return () => {
      closedRef.current = true;
    };
  }, []);

  const handleDecoded = (text) => {
    const token = parseQrPayload(text);
    if (!token) {
      setScan({ phase: "rejected", message: scanResultMessage(null) });
      return;
    }
    setScan({ phase: "checking", message: null });
    skenirajQrNajave(token)
      .then((result) => {
        if (closedRef.current) return;
        const message = scanResultMessage(result);
        if (message) {
          setScan({ phase: "rejected", message, firma: result?.firma });
          onRejectedRef.current?.(token, result, message);
        } else {
          onFoundRef.current(result.announcement);
        }
      })
      .catch((err) => {
        if (closedRef.current) return;
        setScan({
          phase: "rejected",
          message: "Greška pri provjeri koda: " + err.message,
        });
      });
  };

  const cameraError = useQrCamera(videoRef, {
    active: scan.phase === "scanning",
    onDecoded: handleDecoded,
  });

  useEffect(() => {
    if (cameraError) setScan({ phase: "camera_error", message: cameraError });
  }, [cameraError]);

  const failed = scan.phase === "rejected" || scan.phase === "camera_error";

  return (
    <div className="fixed inset-0 z-[95] flex items-center justify-center bg-black/40 p-4">
      <div
        role="dialog"
        aria-modal="true"
        className="w-full max-w-md border border-win-border-dark bg-win-panel shadow-lg"
      >
        <div className="border-b border-win-border-dark bg-win-select px-3 py-1.5">
          <span className="text-[12px] font-bold text-win-white">
            Skeniranje QR koda najave
          </span>
        </div>

        <div className="p-3">
          <p className="mb-2 text-[11px] text-win-text">
            Vozač neka prinese ekran telefona s QR kodom web kameri.
          </p>

          <div className="relative aspect-[4/3] w-full overflow-hidden border border-win-border-dark bg-black">
            <video
              ref={videoRef}
              playsInline
              muted
              className={`h-full w-full object-cover ${
                scan.phase === "scanning" ? "" : "hidden"
              }`}
            />
            {scan.phase === "scanning" && (
              <div className="pointer-events-none absolute inset-[12%] border-4 border-white/80" />
            )}
            {scan.phase === "checking" && (
              <div className="absolute inset-0 flex items-center justify-center text-[12px] text-white">
                Provjera najave...
              </div>
            )}
            {failed && (
              <div
                role="alert"
                className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-win-red p-6 text-center text-win-white"
              >
                <div className="text-4xl">⛔</div>
                <div className="text-[16px] font-bold">{scan.message}</div>
                {scan.firma && <div className="text-[12px]">{scan.firma}</div>}
              </div>
            )}
          </div>

          <div className="mt-3 flex justify-end gap-2">
            <button type="button" onClick={onClose} className="win-btn">
              Zatvori
            </button>
            {failed && (
              <button
                type="button"
                onClick={() => setScan({ phase: "scanning", message: null })}
                className="border border-win-border bg-win-select px-3 py-0.5 text-[11px] font-bold text-win-white hover:opacity-90"
              >
                Skeniraj ponovo
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
