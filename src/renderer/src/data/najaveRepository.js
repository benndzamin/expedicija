import { supabase } from "../supabaseClient";

export async function fetchNajaveByStatus(status) {
  const { data, error } = await supabase
    .from("announcements")
    .select("*")
    .eq("status", status)
    .order("created_at", { ascending: false });
  if (error) throw error;
  return data;
}

export function fetchPendingNajave() {
  return fetchNajaveByStatus("pending");
}

// Mijenja status najave samo ako je još u očekivanom (starom) statusu.
// Istoriju statusa (announcement_status_history) upisuje trigger u bazi
// (announcements_log_status_change) - klijent je ne smije i ne treba pisati.
async function promijeniStatusNajave(najava, currentUserId, oldStatus, newStatus) {
  const { data, error } = await supabase
    .from("announcements")
    .update({
      status: newStatus,
      last_status_changed_by: currentUserId,
      last_status_changed_at: new Date().toISOString(),
    })
    .eq("id", najava.id)
    .eq("status", oldStatus)
    .select("id");
  if (error) throw error;
  if (!data || data.length === 0) {
    throw new Error("Najava je u međuvremenu promijenila status");
  }

  supabase.functions
    .invoke("send-status-push-notification", {
      body: {
        userId: najava.created_by,
        vrstaCementa: najava.vrsta_cementa,
        oldStatus,
        newStatus,
      },
    })
    .catch((err) =>
      console.error("Slanje push notifikacije nije uspjelo:", err),
    );
}

export function izdajNalogZaNajavu(najava, currentUserId) {
  return promijeniStatusNajave(najava, currentUserId, "pending", "in_progress");
}

// Štampa naloga: najava u toku utovara postaje završena.
export function zavrsiNajavu(najava, currentUserId) {
  return promijeniStatusNajave(najava, currentUserId, "in_progress", "completed");
}

export function mapNajavaToNalog(nalog, najava) {
  const vozac = `${najava.ime_vozaca || ""} ${najava.prezime_vozaca || ""}`.trim();
  const stavke = nalog.stavke.map((stavka, i) =>
    i === 0 ? { ...stavka, roba: najava.vrsta_cementa || "" } : stavka,
  );

  return {
    ...nalog,
    firma_kupac: najava.firma || "",
    naziv_firme: najava.firma || "",
    vozac,
    registarski_broj: najava.registarske_oznake || "",
    stavke,
  };
}
