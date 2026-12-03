import { useCallback, useEffect, useRef, useState } from "react";
import MenuBar from "./components/chrome/MenuBar";
import ModuleToolbar from "./components/chrome/ModuleToolbar";
import RightSidebar from "./components/chrome/RightSidebar";
import StatusBar from "./components/chrome/StatusBar";
import NalogZaOtpremuScreen from "./screens/NalogZaOtpremuScreen";
import NajaveListModal from "./components/najave/NajaveListModal";
import NajavaConfirmModal from "./components/najave/NajavaConfirmModal";
import QrScannerModal from "./components/najave/QrScannerModal";
import NajavaDetaljiModal from "./components/najave/NajavaDetaljiModal";
import Toast from "./components/ui/Toast";
import { bootstrapSession } from "./lib/auth";
import { getNalog } from "./data/nalogRepository";
import {
  fetchNajavaPoTokenu,
  ispravkeVozaca,
  izdajNalogZaNajavu,
  mapNajavaToNalog,
  skenirajQrNajave,
  zavrsiNajavu,
} from "./data/najaveRepository";
import { useNajaveByStatus, usePendingNajave } from "./data/usePendingNajave";
import { mapKupacToNalog } from "./data/kupciRepository";
import { useKupciBezNajave } from "./data/useKupciBezNajave";
import { formatDatumDanas } from "./lib/date";
import { scanResultMessage } from "./lib/qrNajava";

const REQUIRED_FIELD_LABELS = {
  vozac: "Vozač",
  registarski_broj: "Registarski broj",
  isporuka_na_osnovu: "Isporuka na osnovu",
};

// Ekran za vozača (drugi prozor) - poruke idu preko glavnog procesa.
function posaljiVozacu(msg) {
  window.api?.posaljiVozacu?.(msg);
}

// Vozaču se šalju samo podaci bitni za njega.
function najavaZaVozaca(najava) {
  return {
    id: najava.id,
    status: najava.status,
    firma: najava.firma,
    ime_vozaca: najava.ime_vozaca,
    prezime_vozaca: najava.prezime_vozaca,
    registarske_oznake: najava.registarske_oznake,
    vrsta_cementa: najava.vrsta_cementa,
    datum_planiranja_odpreme: najava.datum_planiranja_odpreme,
  };
}

function loadNalogSaDanasnjimDatumom() {
  return getNalog().then((data) => ({
    ...data,
    datum_naloga: formatDatumDanas(),
    isporuka_na_osnovu: formatDatumDanas(),
  }));
}

export default function App() {
  const [nalog, setNalog] = useState(null);
  const [authStatus, setAuthStatus] = useState("connecting");
  const [authError, setAuthError] = useState(null);
  const [currentUser, setCurrentUser] = useState(null);

  const [selectedNajava, setSelectedNajava] = useState(null);
  const [selectedKupac, setSelectedKupac] = useState(null);
  const [najaveModalOpen, setNajaveModalOpen] = useState(false);
  const [confirmTarget, setConfirmTarget] = useState(null);
  const [hoverPreviewItem, setHoverPreviewItem] = useState(null);
  const [saving, setSaving] = useState(false);
  const [toast, setToast] = useState(null);
  const [stampaModalOpen, setStampaModalOpen] = useState(false);
  const [stampaTarget, setStampaTarget] = useState(null);
  const [qrScannerOpen, setQrScannerOpen] = useState(false);
  // Najava koju je vozač upravo skenirao na svom ekranu (pop-up operateru).
  const [vozacSkenirao, setVozacSkenirao] = useState(null);
  // Skeniran kod završenog / već otvorenog naloga: { najava, message }.
  const [odbijenaNajava, setOdbijenaNajava] = useState(null);
  // Najava učitana skeniranjem QR koda: firma i vrsta cementa su zaključane
  // (radnik na vagi smije ispraviti samo vozača i registraciju).
  const [najavaIzQr, setNajavaIzQr] = useState(false);

  // Id najave koju vozač trenutno vidi na svom ekranu (null = ekran čeka QR).
  const vozacNajavaIdRef = useRef(null);
  const vozacPorukaRef = useRef(null);
  useEffect(() => {
    if (!window.api?.naPorukuVozaca) return undefined;
    return window.api.naPorukuVozaca((msg) => vozacPorukaRef.current?.(msg));
  }, []);

  const { najave: pendingNajave, loaded: najaveLoaded } = usePendingNajave(
    authStatus === "ready",
  );
  const { najave: najaveUToku, loaded: najaveUTokuLoaded } = useNajaveByStatus(
    "in_progress",
    authStatus === "ready",
  );
  const { kupci, loaded: kupciLoaded } = useKupciBezNajave(
    authStatus === "ready",
  );

  // selectedKupac je snimak u trenutku izbora -- uzeti svježu verziju iz liste
  // da se izmjene dozvoljenih artikala odmah vide.
  const currentKupac =
    selectedKupac && (kupci.find((k) => k.id === selectedKupac.id) ?? selectedKupac);
  const allowedArtikli =
    currentKupac?.dozvoljeni_artikli?.length > 1
      ? currentKupac.dozvoljeni_artikli
      : null;

  const showToast = (type, message) => {
    setToast({ type, message });
    window.setTimeout(() => setToast(null), 3000);
  };

  const connect = useCallback(async () => {
    setAuthStatus("connecting");
    setAuthError(null);
    try {
      const user = await bootstrapSession();
      setCurrentUser(user);
      setAuthStatus("ready");
    } catch (err) {
      setAuthError(err.message);
      setAuthStatus("error");
    }
  }, []);

  useEffect(() => {
    loadNalogSaDanasnjimDatumom().then(setNalog);
    connect();
  }, [connect]);

  if (!nalog) return null;

  const displayNalog = hoverPreviewItem
    ? hoverPreviewItem._source === "najava"
      ? mapNajavaToNalog(nalog, hoverPreviewItem)
      : mapKupacToNalog(nalog, hoverPreviewItem)
    : nalog;

  const handleSelectNajava = (najava) => {
    setNajaveModalOpen(false);
    setConfirmTarget(najava);
  };

  // Vozačev ekran se vraća na "skenirajte" ako operater pređe na nešto drugo.
  const resetVozaca = (osimNajaveId) => {
    const id = vozacNajavaIdRef.current;
    if (!id || id === osimNajaveId) return;
    vozacNajavaIdRef.current = null;
    posaljiVozacu({ type: "reset" });
  };

  const handleConfirmNajava = (najava) => {
    resetVozaca(najava.id);
    setNalog((prev) => mapNajavaToNalog(prev, najava));
    setSelectedNajava(najava);
    setSelectedKupac(null);
    setConfirmTarget(null);
    setNajavaIzQr(false);
  };

  // Skeniran važeći QR kod: najava koja čeka utovar popunjava nalog (radnik
  // provjeri i klikne Snimi). Završene, neodobrene i već otvorene najave
  // odbija scanResultMessage.
  const handleQrFound = (najava) => {
    setQrScannerOpen(false);
    handleConfirmNajava(najava);
    setNajavaIzQr(true);
    setHoverPreviewItem(null);
    showToast("success", "Najava učitana - provjerite podatke i kliknite Snimi");
  };

  // Skeniran kod završenog ili već otvorenog naloga: operateru pop-up s
  // porukom, svim podacima i punom historijom naloga.
  const prikaziOdbijenuNajavu = async (token, result, message) => {
    const otvoren = result?.announcement?.status === "in_progress";
    if (result?.result !== "completed" && !otvoren) return;
    try {
      const najava = result.announcement ?? (await fetchNajavaPoTokenu(token));
      if (najava) setOdbijenaNajava({ najava, message });
    } catch (err) {
      showToast("error", "Greška pri učitavanju naloga: " + err.message);
    }
  };

  // Vozač je skenirao QR na svom ekranu: provjera u bazi, pa nalog kod
  // operatera i podaci na ekranu vozača.
  vozacPorukaRef.current = async (msg) => {
    if (msg?.type !== "qr") return;
    if (authStatus !== "ready") {
      posaljiVozacu({
        type: "odbijeno",
        message: "Sistem trenutno nije spreman. Javite se operateru.",
      });
      return;
    }
    try {
      const result = await skenirajQrNajave(msg.token);
      const message = scanResultMessage(result);
      if (message) {
        // Vozaču samo poruka - bez podataka o firmi; detalji idu operateru.
        posaljiVozacu({ type: "odbijeno", message });
        prikaziOdbijenuNajavu(msg.token, result, message);
        return;
      }
      const najava = result.announcement;
      resetVozaca(najava.id);
      vozacNajavaIdRef.current = najava.id;
      setQrScannerOpen(false);
      handleConfirmNajava(najava);
      setNajavaIzQr(true);
      setHoverPreviewItem(null);
      setVozacSkenirao(najava);
      posaljiVozacu({ type: "najava", najava: najavaZaVozaca(najava) });
    } catch (err) {
      posaljiVozacu({
        type: "odbijeno",
        message: "Greška pri provjeri koda. Javite se operateru.",
      });
      showToast("error", "Greška pri provjeri QR koda: " + err.message);
    }
  };

  const handleOpenQrScanner = () => {
    if (window.api?.otvoriVozaca) {
      window.api.otvoriVozaca();
    } else {
      setQrScannerOpen(true);
    }
  };

  const handleSelectFirmaMatch = (item) => {
    if (najavaIzQr) return;
    setNajavaIzQr(false);
    resetVozaca(item._source === "najava" ? item.id : null);
    if (item._source === "najava") {
      setNalog((prev) => mapNajavaToNalog(prev, item));
      setSelectedNajava(item);
      setSelectedKupac(null);
    } else {
      setNalog((prev) => mapKupacToNalog(prev, item));
      setSelectedKupac(item);
      setSelectedNajava(null);
    }
    setHoverPreviewItem(null);
  };

  const handleHoverFirmaMatch = (item) => {
    setHoverPreviewItem(item);
  };

  const handleRobaChange = (index, value) => {
    setNalog((prev) => ({
      ...prev,
      stavke: prev.stavke.map((s, i) => (i === index ? { ...s, roba: value } : s)),
    }));
  };

  const handleFieldChange = (field, value) => {
    setNalog((prev) => ({ ...prev, [field]: value }));
  };

  const handleSnimi = async () => {
    if (saving || (!selectedNajava && !selectedKupac)) return;

    const missingFields = Object.keys(REQUIRED_FIELD_LABELS).filter(
      (field) => !nalog[field]?.trim(),
    );
    if (missingFields.length > 0) {
      showToast(
        "error",
        "Popunite polja: " +
          missingFields.map((field) => REQUIRED_FIELD_LABELS[field]).join(", "),
      );
      return;
    }

    setSaving(true);
    try {
      if (selectedNajava) {
        // Ispravke vozača / registracije idu u najavu (i u njenu historiju),
        // pa se dalje kroz proces vodi ispravljeno.
        await izdajNalogZaNajavu(
          selectedNajava,
          currentUser.id,
          ispravkeVozaca(selectedNajava, nalog),
        );
        if (selectedNajava.id === vozacNajavaIdRef.current) {
          vozacNajavaIdRef.current = null;
          posaljiVozacu({ type: "izdan" });
        }
      }
      showToast("success", "Nalog uspješno kreiran");
      setSelectedNajava(null);
      setNajavaIzQr(false);
      setSelectedKupac(null);
      loadNalogSaDanasnjimDatumom().then(setNalog);
    } catch (err) {
      showToast("error", "Greška: " + err.message);
    } finally {
      setSaving(false);
    }
  };

  const handleSelectStampa = (najava) => {
    setStampaModalOpen(false);
    setStampaTarget(najava);
  };

  // Štampa: samo najava u toku utovara (in_progress) postaje završena.
  const handleConfirmStampa = async (najava) => {
    if (saving) return;
    setSaving(true);
    try {
      await zavrsiNajavu(najava, currentUser.id);
      if (najava.id === vozacNajavaIdRef.current) {
        vozacNajavaIdRef.current = null;
        posaljiVozacu({ type: "reset" });
      }
      showToast("success", "Najava završena");
      setStampaTarget(null);
    } catch (err) {
      showToast("error", "Greška: " + err.message);
    } finally {
      setSaving(false);
    }
  };

  // Pop-up "QR kod je skeniran!": OK = operater nastavlja (provjera pa Snimi),
  // Poništi = nalog se ne kreira, vozaču se vraća početni ekran.
  const handlePonistiSkeniranje = () => {
    setVozacSkenirao(null);
    handleRefreshNalog();
  };

  const handleRefreshNalog = () => {
    resetVozaca();
    setSelectedNajava(null);
    setSelectedKupac(null);
    setNajavaIzQr(false);
    loadNalogSaDanasnjimDatumom().then(setNalog);
  };

  return (
    <div className="flex h-screen flex-col overflow-hidden bg-win-face text-win-text">
      {authStatus === "error" && (
        <div className="flex items-center justify-between border-b border-red-900 bg-win-red px-3 py-1 text-[11px] font-bold text-win-white">
          <span>
            Nije moguće povezati se na server{authError ? ` (${authError})` : ""}
          </span>
          <button
            type="button"
            onClick={connect}
            className="border border-win-white/60 px-2 py-0.5 hover:bg-win-white/20"
          >
            Ponovi
          </button>
        </div>
      )}

      <MenuBar />
      <ModuleToolbar onRefreshNalog={handleRefreshNalog} />
      <div className="flex min-h-0 flex-1">
        <main className="flex-1 overflow-auto p-2">
          <NalogZaOtpremuScreen
            nalog={displayNalog}
            onOpenNajave={() => setNajaveModalOpen(true)}
            onOpenQrScanner={handleOpenQrScanner}
            onSelectFirmaMatch={handleSelectFirmaMatch}
            onHoverFirmaMatch={handleHoverFirmaMatch}
            najaveEnabled={authStatus === "ready"}
            pendingNajave={pendingNajave}
            najaveLoaded={najaveLoaded}
            kupci={kupci}
            kupciLoaded={kupciLoaded}
            onRobaChange={handleRobaChange}
            allowedArtikli={allowedArtikli}
            onFieldChange={handleFieldChange}
            firmaZakljucana={najavaIzQr}
          />
        </main>
        <RightSidebar
          onSnimi={handleSnimi}
          snimiEnabled={
            authStatus === "ready" &&
            (!!selectedNajava || !!selectedKupac) &&
            !saving
          }
          saving={saving}
          onStampa={() => setStampaModalOpen(true)}
          stampaEnabled={authStatus === "ready" && !saving}
        />
      </div>
      <StatusBar />

      {najaveModalOpen && (
        <NajaveListModal
          najave={pendingNajave}
          loaded={najaveLoaded}
          onSelect={handleSelectNajava}
          onClose={() => setNajaveModalOpen(false)}
        />
      )}

      {qrScannerOpen && (
        <QrScannerModal
          onFound={handleQrFound}
          onRejected={prikaziOdbijenuNajavu}
          onClose={() => setQrScannerOpen(false)}
        />
      )}

      {confirmTarget && (
        <NajavaConfirmModal
          najava={confirmTarget}
          onConfirm={handleConfirmNajava}
          onCancel={() => setConfirmTarget(null)}
        />
      )}

      {stampaModalOpen && (
        <NajaveListModal
          najave={najaveUToku}
          loaded={najaveUTokuLoaded}
          onSelect={handleSelectStampa}
          onClose={() => setStampaModalOpen(false)}
          title="Najave u toku utovara"
          emptyText="Nema najava u toku utovara."
        />
      )}

      {stampaTarget && (
        <NajavaConfirmModal
          najava={stampaTarget}
          onConfirm={handleConfirmStampa}
          onCancel={() => {
            if (stampaTarget.id === vozacNajavaIdRef.current) resetVozaca();
            setStampaTarget(null);
          }}
          title="Štampa naloga"
          question="Štampati nalog i označiti najavu kao završenu?"
          confirmLabel="Štampaj"
          busy={saving}
        />
      )}

      {vozacSkenirao && (
        <NajavaConfirmModal
          najava={vozacSkenirao}
          onConfirm={() => setVozacSkenirao(null)}
          onCancel={handlePonistiSkeniranje}
          title="QR kod je skeniran!"
          question="Provjerite podatke. OK - nastavite i kliknite Snimi. Poništi - nalog se neće kreirati."
          confirmLabel="OK"
          cancelLabel="Poništi"
        />
      )}

      {odbijenaNajava && (
        <NajavaDetaljiModal
          najava={odbijenaNajava.najava}
          message={odbijenaNajava.message}
          onClose={() => setOdbijenaNajava(null)}
        />
      )}

      <Toast toast={toast} />
    </div>
  );
}
