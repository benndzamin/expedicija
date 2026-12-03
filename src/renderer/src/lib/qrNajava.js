// QR kod najave iz Dispocema. Sadržaj koda je "DISPOCEM:<qr_token>" - ista
// pravila kao dispocem/src/components/qr/qrLogic.js (držati ih usklađenim).

export const QR_PREFIX = "DISPOCEM:";

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// Vraća token iz skeniranog teksta ili null ako to nije kod najave.
export function parseQrPayload(text) {
  if (typeof text !== "string") return null;
  const trimmed = text.trim();
  if (!trimmed.toUpperCase().startsWith(QR_PREFIX)) return null;
  const token = trimmed.slice(QR_PREFIX.length).trim();
  return UUID_RE.test(token) ? token.toLowerCase() : null;
}

// Poruka nakon skeniranja (rezultat RPC-a scan_announcement_qr); null = važeći
// kod. Važeći je samo kod najave koja čeka utovar - nalog koji je već na
// utovaru (in_progress) se ne otvara ponovo.
export function scanResultMessage(result) {
  switch (result?.result) {
    case "not_approved":
      return "Nalog još nije odobren!";
    case "completed":
      return "Ovaj nalog je završen!";
    case "ok":
      if (result.announcement?.status === "in_progress") {
        return "Ovaj nalog je već otvoren!";
      }
      return null;
    default:
      return "Kod je nevažeći.";
  }
}
