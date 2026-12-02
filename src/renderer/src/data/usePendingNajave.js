import { useEffect, useState } from "react";
import { supabase } from "../supabaseClient";
import { fetchNajaveByStatus } from "./najaveRepository";

export function useNajaveByStatus(status, enabled) {
  const [najave, setNajave] = useState([]);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    if (!enabled) return;

    let cancelled = false;
    fetchNajaveByStatus(status).then((data) => {
      if (!cancelled) {
        setNajave(data);
        setLoaded(true);
      }
    });

    const channel = supabase
      .channel(`announcements-${status}`)
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "announcements" },
        (payload) => {
          setNajave((prev) => {
            if (payload.eventType === "DELETE") {
              return prev.filter((n) => n.id !== payload.old.id);
            }
            const row = payload.new;
            if (row.status !== status) {
              return prev.filter((n) => n.id !== row.id);
            }
            const exists = prev.some((n) => n.id === row.id);
            if (exists) {
              return prev.map((n) => (n.id === row.id ? row : n));
            }
            return [row, ...prev];
          });
        },
      )
      .subscribe();

    return () => {
      cancelled = true;
      supabase.removeChannel(channel);
    };
  }, [status, enabled]);

  return { najave, loaded };
}

export function usePendingNajave(enabled) {
  return useNajaveByStatus("pending", enabled);
}
