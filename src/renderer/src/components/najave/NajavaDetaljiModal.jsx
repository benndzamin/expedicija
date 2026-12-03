import { useEffect, useState } from "react";
import { fetchHistorijaNajave } from "../../data/najaveRepository";

// Isti nazivi kao u Dispocemu (announcementLogic.js STATUS_LABELS).
const STATUS_LABELS = {
  awaiting_approval: "Čeka odobrenje",
  pending: "Najavljeno",
  in_progress: "Utovar",
  completed: "Otpremljeno",
};

function statusLabel(status) {
  return STATUS_LABELS[status] || status || "-";
}

const FIELD_LABELS = {
  ime_vozaca: "Ime vozača",
  prezime_vozaca: "Prezime vozača",
  registarske_oznake: "Registracija",
};

function opisPromjene(e) {
  if (e.type === "created") return "Najava kreirana";
  if (e.type === "field") {
    return `Ispravka - ${FIELD_LABELS[e.field] || e.field}: ${
      e.oldValue || "-"
    } → ${e.newValue || "-"}`;
  }
  return `${statusLabel(e.oldValue)} → ${statusLabel(e.newValue)}`;
}

function formatDatumVrijeme(iso) {
  if (!iso) return "-";
  const d = new Date(iso);
  return `${d.toLocaleDateString("hr-HR")} ${d.toLocaleTimeString("hr-HR", {
    hour: "2-digit",
    minute: "2-digit",
  })}`;
}

// "2026-12-03" -> "03.12.2026"
function formatDatum(value) {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(value || "");
  return m ? `${m[3]}.${m[2]}.${m[1]}` : value || "-";
}

// Pop-up kod operatera kad je skeniran kod naloga koji se ne može otvoriti
// (završen / već na utovaru): poruka, svi podaci najave i puna historija.
export default function NajavaDetaljiModal({ najava, message, onClose }) {
  const [historija, setHistorija] = useState(null);
  const [greska, setGreska] = useState(null);

  useEffect(() => {
    let active = true;
    fetchHistorijaNajave(najava)
      .then((h) => active && setHistorija(h))
      .catch((err) => active && setGreska(err.message));
    return () => {
      active = false;
    };
  }, [najava]);

  const vozac =
    `${najava.ime_vozaca || ""} ${najava.prezime_vozaca || ""}`.trim() || "-";
  const podaci = [
    ["Status", statusLabel(najava.status)],
    ["Firma", najava.firma || "-"],
    ["Vozač", vozac],
    ["Registracija", najava.registarske_oznake || "-"],
    ["Vrsta cementa", najava.vrsta_cementa || "-"],
    ["Planirani datum", formatDatum(najava.datum_planiranja_odpreme)],
    ["Najava kreirana", formatDatumVrijeme(najava.created_at)],
    ["Zadnja promjena", formatDatumVrijeme(najava.last_status_changed_at)],
  ];

  return (
    <div className="fixed inset-0 z-[96] flex items-center justify-center bg-black/40 p-4">
      <div
        role="alertdialog"
        aria-modal="true"
        className="flex max-h-full w-full max-w-xl flex-col border border-win-border-dark bg-win-panel shadow-lg"
      >
        <div className="border-b border-win-border-dark bg-win-red px-3 py-1.5">
          <span className="text-[12px] font-bold text-win-white">
            QR kod je skeniran
          </span>
        </div>

        <div className="flex min-h-0 flex-col gap-3 overflow-y-auto p-3">
          <div className="flex items-center gap-3 border border-red-900 bg-win-red p-3 text-win-white">
            <span className="text-3xl">⛔</span>
            <span className="text-[16px] font-bold">{message}</span>
          </div>

          <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 border border-win-border bg-win-white p-2 text-[11px]">
            {podaci.map(([label, value]) => (
              <div key={label} className="contents">
                <dt className="font-bold">{label}:</dt>
                <dd>{value}</dd>
              </div>
            ))}
          </dl>

          <div>
            <div className="mb-1 text-[11px] font-bold">Historija naloga</div>
            {greska ? (
              <div className="text-[11px] text-win-red">
                Greška pri učitavanju historije: {greska}
              </div>
            ) : !historija ? (
              <div className="text-[11px]">Učitavanje...</div>
            ) : (
              <table className="w-full border border-win-border bg-win-white text-[11px]">
                <thead>
                  <tr className="border-b border-win-border text-left">
                    <th className="px-2 py-1">Vrijeme</th>
                    <th className="px-2 py-1">Promjena</th>
                    <th className="px-2 py-1">Korisnik</th>
                  </tr>
                </thead>
                <tbody>
                  {historija.map((e) => (
                    <tr key={e.id} className="border-b border-win-border/50">
                      <td className="whitespace-nowrap px-2 py-1">
                        {formatDatumVrijeme(e.at)}
                      </td>
                      <td className="px-2 py-1">{opisPromjene(e)}</td>
                      <td className="px-2 py-1">{e.by}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>

          <div className="flex justify-end">
            <button type="button" onClick={onClose} className="win-btn">
              Zatvori
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
