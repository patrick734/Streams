"use client";

import { useState } from "react";
import { useAccount, useReadContract } from "wagmi";
import { IS_LIVE } from "@/config/site";
import { amount as fmt } from "@/lib/format";
import { useNow } from "@/lib/hooks";
import { contract, unlockedAt, useMeta, useStreams } from "@/lib/streams";
import { StreamRow } from "./stream-row";
import { Section } from "./ui";

/** Streams paying the connected wallet, and streams it pays. Open one to withdraw, cancel or hand it over. */
export function Mine() {
  const { address } = useAccount();
  const now = useNow();
  const [tab, setTab] = useState<"in" | "out">("in");
  const q = { enabled: IS_LIVE && !!address, refetchInterval: 15_000 };
  const inIds = useReadContract({ ...contract, functionName: "streamsByRecipient", args: [address!], query: q }).data as bigint[] | undefined;
  const outIds = useReadContract({ ...contract, functionName: "streamsBySender", args: [address!], query: q }).data as bigint[] | undefined;
  const ids = [...new Set([...((tab === "in" ? inIds : outIds) ?? [])])].reverse();
  const { streams: all, isLoading } = useStreams(ids);
  // A stream handed on stays in the old recipient's list on-chain; show only the ones it still receives.
  const streams = tab === "in" ? all.filter((s) => s.recipient.toLowerCase() === address?.toLowerCase()) : all;
  const meta = useMeta(streams.map((s) => s.token));

  // What can be withdrawn right now, per token (incoming only).
  const ready = new Map<string, bigint>();
  if (tab === "in") for (const s of streams) ready.set(s.token, (ready.get(s.token) ?? 0n) + unlockedAt(s, now) - s.withdrawn);
  const readyText = [...ready].filter(([, v]) => v > 0n).map(([t, v]) => `${fmt(v, meta(t)?.decimals ?? 18)} ${meta(t)?.symbol ?? "…"}`);

  const chip = (on: boolean) => `chip ${on ? "border-gold/60 text-gold" : "text-muted"}`;
  return (
    <Section
      id="mine"
      index="02"
      title="My streams"
      right={
        <span className="flex gap-1.5">
          <button onClick={() => setTab("in")} className={chip(tab === "in")}>
            Incoming{inIds ? ` · ${inIds.length}` : ""}
          </button>
          <button onClick={() => setTab("out")} className={chip(tab === "out")}>
            Outgoing{outIds ? ` · ${outIds.length}` : ""}
          </button>
        </span>
      }
    >
      {!IS_LIVE ? (
        <p className="text-sm text-muted">Your streams show here once Streams is live.</p>
      ) : !address ? (
        <p className="text-sm text-muted">Connect your wallet to see streams paying you and streams you pay.</p>
      ) : isLoading ? (
        <p className="text-sm text-muted">Loading…</p>
      ) : !streams.length ? (
        <p className="text-sm text-muted">{tab === "in" ? "No streams are paying this wallet." : "You haven't started any streams yet."}</p>
      ) : (
        <>
          {readyText.length > 0 && (
            <p className="num mb-3 text-[13px] text-soft">
              Ready to withdraw: <span className="text-gold">{readyText.join(" · ")}</span>
            </p>
          )}
          <div className="divide-y divide-line border border-line">
            {streams.map((s) => (
              <StreamRow key={String(s.id)} s={s} meta={meta} now={now} me={address} />
            ))}
          </div>
        </>
      )}
    </Section>
  );
}
