"use client";

import Link from "next/link";
import { amount as fmt, short } from "@/lib/format";
import { span, status, STATUS_LABEL, unlockedAt, type Meta, type Stream } from "@/lib/streams";

/** A thin bar: withdrawn (solid), unlocked but not withdrawn (lighter), the rest (track). */
export function Progress({ s, now, className = "" }: { s: Stream; now: number; className?: string }) {
  const total = s.amount > 0n ? s.amount : 1n;
  const u = unlockedAt(s, now);
  const w = Number((s.withdrawn * 10000n) / total) / 100;
  const a = Number(((u - s.withdrawn) * 10000n) / total) / 100;
  const r = s.canceled ? Number((s.refunded * 10000n) / total) / 100 : 0;
  return (
    <div className={`flex h-1.5 w-full overflow-hidden bg-line ${className}`}>
      <div className="h-full bg-gold" style={{ width: `${w}%` }} />
      <div className="h-full bg-gold/40" style={{ width: `${a}%` }} />
      {r > 0 && <div className="ml-auto h-full bg-sea/50" style={{ width: `${r}%` }} />}
    </div>
  );
}

/** One stream as a line: how much, between whom, how far along. */
export function StreamRow({ s, meta, now, me }: { s: Stream; meta: (t: string) => Meta | undefined; now: number; me?: string }) {
  const m = meta(s.token);
  const d = m?.decimals ?? 18;
  const st = status(s, now);
  const u = unlockedAt(s, Math.floor(now));
  const pct = s.amount > 0n ? Number((u * 1000n) / s.amount) / 10 : 0;
  const lower = me?.toLowerCase();
  const role = lower === s.recipient.toLowerCase() ? "to you" : lower === s.sender.toLowerCase() ? "from you" : null;
  const left = st === "scheduled" ? `starts in ${span(s.start - now)}` : st === "cliff" ? `cliff in ${span(s.cliff - now)}` : st === "streaming" ? `${span(s.end - now)} left` : STATUS_LABEL[st];
  return (
    <Link href={`/stream/${s.id}`} className="num block px-3.5 py-3 text-[12.5px] hover:bg-panel-2">
      <div className="grid gap-x-4 gap-y-1 sm:grid-cols-[1.2fr_1.4fr_1fr_auto]">
        <span>
          <b className="text-[14px] text-text">{fmt(s.amount, d)}</b> <span className="text-gold">{m?.symbol ?? "…"}</span>
          <span className="ml-2 text-dim">#{String(s.id)}</span>
        </span>
        <span className="text-muted">
          {short(s.sender)} → {short(s.recipient)}
          {role && <span className="text-sea"> · {role}</span>}
        </span>
        <span className="text-muted">
          {pct.toFixed(pct < 10 ? 1 : 0)}% unlocked{!s.cancelable && !s.canceled && st !== "done" ? " · fixed" : ""}
        </span>
        <span className={st === "streaming" ? "text-gold" : st === "canceled" ? "text-sea" : "text-muted"}>{left}</span>
      </div>
      <Progress s={s} now={now} className="mt-2" />
    </Link>
  );
}
