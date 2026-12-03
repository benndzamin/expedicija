import { useCallback, useEffect, useRef, useState } from "react";
import { parseQrPayload, scanResultMessage } from "../lib/qrNajava";
import { useQrCamera } from "../lib/useQrCamera";

// Koliko dugo poruke stoje na ekranu prije povratka na "skenirajte".
const IZDAN_MS = 5_000;
const ODBIJENO_MS = 5_000;
// Ako operaterov prozor ne odgovori (npr. nije povezan), ne čekati vječno.
const PROVJERA_TIMEOUT_MS = 15_000;

// Ako vozač otvori kameru a ne skenira ništa, vratiti početni ekran.
const SKENIRANJE_TIMEOUT_MS = 60_000;

// Poluprozirna bijela podloga da se tekst čita preko pozadinske slike.
const PANEL =
  "flex flex-col items-center gap-8 rounded-3xl bg-white/85 px-20 py-14 shadow-2xl backdrop-blur-sm";

const CEKA = { phase: "ceka" };
const SKENIRANJE = { phase: "skeniranje" };

// Operater je prozor otvorio dugmetom "Skeniraj QR kod" -> odmah kamera.
function pocetnoStanje() {
  if (window.location.hash === "#vozac-skeniraj") {
    window.history.replaceState(null, "", "#vozac");
    return SKENIRANJE;
  }
  return CEKA;
}

// Kratki "beep" kad se kod pročita.
let audioCtx = null;
function beep() {
  try {
    audioCtx ??= new AudioContext();
    const osc = audioCtx.createOscillator();
    const gain = audioCtx.createGain();
    osc.type = "square";
    osc.frequency.value = 1800;
    gain.gain.value = 0.15;
    osc.connect(gain).connect(audioCtx.destination);
    osc.start();
    osc.stop(audioCtx.currentTime + 0.15);
  } catch (err) {
    console.error("Beep nije uspio:", err);
  }
}

// "2026-12-03" -> "03.12.2026"; ostalo se prikazuje kako jeste.
function formatDatum(value) {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(value || "");
  return m ? `${m[3]}.${m[2]}.${m[1]}` : value || "-";
}

// Ekran za vozača (drugi monitor). Kamera čita QR kod, token ide operateru
// koji ga provjerava u bazi; operater vraća šta se prikazuje vozaču.
export default function VozacScreen() {
  const [state, setState] = useState(pocetnoStanje);

  const handleDecoded = useCallback((text) => {
    beep();
    const token = parseQrPayload(text);
    if (!token) {
      setState({ phase: "odbijeno", message: scanResultMessage(null) });
      return;
    }
    setState({ phase: "provjera" });
    window.api?.posaljiOperateru({ type: "qr", token });
  }, []);

  // Kamera je stalno otvorena (telefon kao web kamera se inače stalno
  // konektuje/diskonektuje); skenira se samo u fazi "skeniranje".
  const videoRef = useRef(null);
  const cameraError = useQrCamera(videoRef, {
    keepOpen: true,
    active: state.phase === "skeniranje",
    onDecoded: handleDecoded,
  });

  // Poruke operatera
  useEffect(() => {
    if (!window.api?.naPorukuOperatera) return undefined;
    return window.api.naPorukuOperatera((msg) => {
      switch (msg?.type) {
        case "najava":
          setState({ phase: "najava", najava: msg.najava });
          break;
        case "odbijeno":
          setState({ phase: "odbijeno", message: msg.message });
          break;
        case "izdan":
          setState({ phase: "izdan" });
          break;
        case "reset":
          setState(CEKA);
          break;
        case "skeniraj":
          setState(SKENIRANJE);
          break;
        default:
      }
    });
  }, []);

  // Automatski povratak na početni ekran
  useEffect(() => {
    const delay =
      state.phase === "izdan"
        ? IZDAN_MS
        : state.phase === "odbijeno"
          ? ODBIJENO_MS
          : state.phase === "provjera"
            ? PROVJERA_TIMEOUT_MS
            : state.phase === "skeniranje"
              ? SKENIRANJE_TIMEOUT_MS
              : null;
    if (delay == null) return undefined;
    const id = window.setTimeout(() => {
      if (state.phase === "provjera") {
        setState({
          phase: "odbijeno",
          message: "Provjera nije uspjela. Javite se operateru.",
        });
      } else {
        setState(CEKA);
      }
    }, delay);
    return () => window.clearTimeout(id);
  }, [state]);

  // Esc zatvara ekran za vozača (operater ga ponovo otvara dugmetom QR).
  useEffect(() => {
    const onKey = (e) => {
      if (e.key === "Escape") window.api?.zatvoriVozaca();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  useEffect(() => {
    document.title = "Ekspedicija - vozač";
  }, []);

  return (
    <div
      className="relative flex h-screen w-screen flex-col items-center justify-center overflow-hidden bg-white bg-cover bg-center p-10 font-sans text-slate-900"
      // Siva pozadina se razvlači (cover) na bilo koji monitor; logo i crveni
      // ukras su posebne slike koje uvijek zadržavaju svoj oblik i ugao.
      style={{ backgroundImage: 'url("pozadina.jpg")' }}
    >
      <img
        src="icon.png"
        alt="Lukavac Cement"
        className="pointer-events-none absolute right-[6vmin] top-[6vmin] aspect-square w-[20vmin]"
      />
      <img
        src="ukras.png"
        alt=""
        className="pointer-events-none absolute bottom-0 left-0 h-[28vmin] w-auto"
      />
      {/* Kamera je na stranici (da Chromium redovno daje kadrove), ali iza
          bijele pozadine - vozač je ne vidi. */}
      <video
        ref={videoRef}
        playsInline
        muted
        className="pointer-events-none fixed inset-0 -z-10 h-full w-full object-cover"
      />
      <div className="relative z-10 flex w-full flex-col items-center gap-10">
        {state.phase === "ceka" && (
          <div className={PANEL}>
            <h1 className="text-center text-7xl font-bold text-slate-900">
              Dobro došli!
            </h1>
            <p className="text-center text-5xl font-semibold text-[#e30613]">
              Molimo skenirajte Vaš QR kod!
            </p>
            <button
              type="button"
              onClick={() => setState(SKENIRANJE)}
              className="rounded-3xl bg-[#e30613] px-20 py-8 text-5xl font-bold text-white shadow-xl transition hover:brightness-110 active:scale-95"
            >
              Skeniraj QR kod
            </button>
          </div>
        )}

        {state.phase === "skeniranje" && (
          <div className={PANEL}>
            {/* Kamera radi u pozadini - na ekranu se ne prikazuje. */}
            <h1 className="animate-pulse text-center text-7xl font-bold text-[#e30613]">
              Skenirajte Vaš QR kod
            </h1>
            <p className="text-center text-3xl text-slate-600">
              Prinesite telefon kameri, na 15-25 cm.
            </p>
            {cameraError && (
              <p className="text-center text-2xl text-slate-500">{cameraError}</p>
            )}
            <button
              type="button"
              onClick={() => setState(CEKA)}
              className="rounded-3xl border-4 border-slate-300 bg-white px-16 py-6 text-4xl font-bold text-slate-700 hover:bg-slate-100 active:scale-95"
            >
              Odustani
            </button>
          </div>
        )}

        {state.phase === "provjera" && (
          <div className={PANEL}>
            <h1 className="text-6xl font-bold text-slate-700">Provjera koda...</h1>
          </div>
        )}

        {state.phase === "najava" && <NajavaPrikaz najava={state.najava} />}

        {state.phase === "odbijeno" && (
          <div className="flex flex-col items-center gap-6 rounded-3xl bg-[#e30613] px-16 py-14 text-center text-white">
            <div className="text-9xl">⛔</div>
            <div className="text-6xl font-bold">{state.message}</div>
          </div>
        )}

        {state.phase === "izdan" && (
          <div className="flex flex-col items-center gap-8 rounded-3xl bg-green-700 px-20 py-16 text-center text-white">
            <div className="text-9xl">✅</div>
            <div className="text-7xl font-bold">Preuzmite karticu za utovar</div>
            <div className="text-4xl">Nastavite na utovar.</div>
          </div>
        )}
      </div>
    </div>
  );
}

function NajavaPrikaz({ najava }) {
  const vozac =
    `${najava.ime_vozaca || ""} ${najava.prezime_vozaca || ""}`.trim() || "-";
  const rows = [
    ["Firma", najava.firma || "-"],
    ["Vozač", vozac],
    ["Registracija", najava.registarske_oznake || "-"],
    ["Vrsta cementa", najava.vrsta_cementa || "-"],
    ["Planirani datum", formatDatum(najava.datum_planiranja_odpreme)],
  ];

  return (
    <div className="flex w-full max-w-5xl flex-col gap-10 rounded-3xl bg-white/90 p-12 shadow-2xl backdrop-blur-sm">
      <dl className="grid grid-cols-[auto_1fr] gap-x-10 gap-y-5 text-4xl">
        {rows.map(([label, value]) => (
          <div key={label} className="contents">
            <dt className="text-slate-500">{label}:</dt>
            <dd className="font-bold">{value}</dd>
          </div>
        ))}
      </dl>
      <p className="text-center text-4xl font-semibold text-[#e30613]">
        Molimo pričekajte da osoblje kreira nalog...
      </p>
    </div>
  );
}
