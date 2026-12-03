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

// Provjera skeniranog QR koda u bazi (scan_announcement_qr). Vraća
// { result: "ok", announcement } ili { result: "not_approved" | "completed" | "invalid" }.
export async function skenirajQrNajave(token) {
  const { data, error } = await supabase.rpc("scan_announcement_qr", {
    p_token: token,
  });
  if (error) throw error;
  return data;
}

// Najava po QR tokenu, za detalje odbijenog skeniranja (završena / već na
// utovaru). RLS operateru ne daje najave koje čekaju odobrenje -> null.
export async function fetchNajavaPoTokenu(token) {
  const { data, error } = await supabase
    .from("announcements")
    .select("*")
    .eq("qr_token", token)
    .maybeSingle();
  if (error) throw error;
  return data;
}

// Puna historija najave: kreiranje, sve promjene statusa i ispravke podataka
// (vozač / registracija), hronološki - kao AnnouncementHistoryModal u Dispocemu.
export async function fetchHistorijaNajave(najava) {
  const [creatorResult, historyResult, fieldResult] = await Promise.all([
    najava.created_by
      ? supabase
          .from("users")
          .select("email")
          .eq("id", najava.created_by)
          .maybeSingle()
      : Promise.resolve({ data: null, error: null }),
    supabase
      .from("announcement_status_history")
      .select("id, old_status, new_status, changed_at, changed_by_user:users(email)")
      .eq("announcement_id", najava.id)
      .order("changed_at", { ascending: true }),
    supabase
      .from("announcement_field_history")
      .select("id, field, old_value, new_value, changed_at, changed_by_user:users(email)")
      .eq("announcement_id", najava.id)
      .order("changed_at", { ascending: true }),
  ]);
  if (historyResult.error) throw historyResult.error;
  if (fieldResult.error) throw fieldResult.error;

  const events = [
    ...(historyResult.data || []).map((entry) => ({
      id: entry.id,
      type: "status",
      oldValue: entry.old_status,
      newValue: entry.new_status,
      by: entry.changed_by_user?.email || "-",
      at: entry.changed_at,
    })),
    ...(fieldResult.data || []).map((entry) => ({
      id: entry.id,
      type: "field",
      field: entry.field,
      oldValue: entry.old_value,
      newValue: entry.new_value,
      by: entry.changed_by_user?.email || "-",
      at: entry.changed_at,
    })),
  ].sort((a, b) => new Date(a.at) - new Date(b.at));

  return [
    {
      id: "created",
      type: "created",
      by: creatorResult.data?.email || "-",
      at: najava.created_at,
    },
    ...events,
  ];
}

export function fetchPendingNajave() {
  return fetchNajaveByStatus("pending");
}

// Mijenja status najave samo ako je još u očekivanom (starom) statusu.
// Istoriju statusa (announcement_status_history) upisuje trigger u bazi
// (announcements_log_status_change) - klijent je ne smije i ne treba pisati.
// ispravke = ispravljeni podaci vozača (ime_vozaca, prezime_vozaca,
// registarske_oznake); historiju izmjena upisuje trigger u bazi
// (announcements_log_field_change). Firmu i vrstu cementa operater ne mijenja.
async function promijeniStatusNajave(
  najava,
  currentUserId,
  oldStatus,
  newStatus,
  ispravke = {},
) {
  const { data, error } = await supabase
    .from("announcements")
    .update({
      ...ispravke,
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

export function izdajNalogZaNajavu(najava, currentUserId, ispravke) {
  return promijeniStatusNajave(
    najava,
    currentUserId,
    "pending",
    "in_progress",
    ispravke,
  );
}

// Šta je radnik na vagi ispravio u odnosu na najavu: polje "Vozač" (ime i
// prezime u jednom polju) i "Registarski broj". Vraća samo izmijenjene kolone.
export function ispravkeVozaca(najava, nalog) {
  const ispravke = {};

  const vozacNajava = `${najava.ime_vozaca || ""} ${najava.prezime_vozaca || ""}`
    .replace(/\s+/g, " ")
    .trim();
  const vozacNalog = (nalog.vozac || "").replace(/\s+/g, " ").trim();
  if (vozacNalog !== vozacNajava) {
    // Prva riječ je ime, ostalo prezime.
    const [ime, ...prezime] = vozacNalog.split(" ");
    if (ime !== (najava.ime_vozaca || "").trim()) ispravke.ime_vozaca = ime;
    if (prezime.join(" ") !== (najava.prezime_vozaca || "").trim()) {
      ispravke.prezime_vozaca = prezime.join(" ");
    }
  }

  const registracija = (nalog.registarski_broj || "").trim();
  if (registracija !== (najava.registarske_oznake || "").trim()) {
    ispravke.registarske_oznake = registracija;
  }

  return ispravke;
}

// Štampa naloga: najava u toku utovara postaje završena.
// Poslije završetka se briše i slika QR koda poslana vozaču (Dispocem
// edge funkcija share-qr-card) - kod tada ionako više ne važi.
export async function zavrsiNajavu(najava, currentUserId) {
  await promijeniStatusNajave(najava, currentUserId, "in_progress", "completed");
  supabase.functions
    .invoke("share-qr-card", { body: { action: "cleanup" } })
    .catch((err) => console.error("Brisanje slike QR koda nije uspjelo:", err));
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
