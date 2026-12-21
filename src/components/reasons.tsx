"use client";

import type { Film } from "@/lib/catalog";
import { useApp } from "@/lib/store";

export function Reasons({ film, limit = 2 }: { film: Film; limit?: number }) {
  const app = useApp();
  if (!app.model) return null;
  const rs = app.model.reasons(film.idx);
  const anchors = rs.filter((r) => r.kind === "anchor");
  const lines: string[] = [];
  if (anchors.length)
    lines.push(
      `Close to ${anchors.map((a) => (a.kind === "anchor" ? `${a.film.title} (${a.rating} from you)` : "")).join(" and ")}`,
    );
  rs.filter((r) => r.kind === "token").forEach((r) => {
    if (r.kind !== "token") return;
    const avg = r.avg.toFixed(1);
    if (r.type === "d") lines.push(`You average ${avg} on ${r.n} ${r.name} films`);
    else if (r.type === "c") lines.push(`You average ${avg} on ${r.n} films with ${r.name}`);
    else if (r.type === "g") lines.push(`${r.name} is a strong genre for you: ${avg} across ${r.n}`);
    else lines.push(`You average ${avg} on ${r.n} films about ${r.name}`);
  });
  if (!lines.length) return null;
  return (
    <ul style={{ margin: 0, paddingLeft: 18, display: "flex", flexDirection: "column", gap: 6, fontSize: 14 }}>
      {lines.slice(0, limit).map((l) => (
        <li key={l}>{l}</li>
      ))}
    </ul>
  );
}
