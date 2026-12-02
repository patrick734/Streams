"use client";

import { SITE } from "@/config/site";
import { explorerAddress } from "@/lib/chain";
import { Section } from "./ui";

/** What the contracts guarantee, and every address worth checking. */
export function Contracts() {
  const a = SITE.addresses;
  const rows: [string, string][] = [
    ["Streams (all streams)", a.streams],
    ["Fee vault", a.feeVault],
    ["$" + SITE.brand.ticker + " token", a.token],
  ];
  const rules = [
    "What a stream pays is held by the contract from the start. Nobody else can move it, including the team.",
    "It unlocks in a straight line, second by second, from start to end (nothing before a cliff, if one is set). The recipient withdraws whenever they like.",
    "Withdrawals always go to the recipient, whoever presses the button. The recipient can hand the stream to another wallet.",
    "A cancellable stream can be stopped by its sender: what hasn't unlocked goes back to them, the recipient keeps what has. The sender can give up that right, never take it back.",
    "Tokens that take a fee on transfer are refused, so the recipient gets exactly the amount streamed.",
    "The team can change the flat fee per new stream (capped at 1 HYPE) and nothing else. Withdrawing and cancelling are free.",
  ];
  return (
    <Section id="contracts" index="04" title="Contracts & guarantees">
      <div className="grid gap-5 lg:grid-cols-2">
        <ul className="space-y-2 text-[13.5px] leading-relaxed text-soft">
          {rules.map((r) => (
            <li key={r} className="flex gap-2.5">
              <span className="num text-gold">›</span>
              {r}
            </li>
          ))}
        </ul>
        <div className="divide-y divide-line self-start border border-line">
          {rows.map(([label, addr]) => (
            <div key={label} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 px-3.5 py-2.5">
              <span className="text-[13px] text-soft">{label}</span>
              {addr ? (
                <a href={explorerAddress(addr)} target="_blank" rel="noreferrer" className="num break-all text-[11.5px] text-sea hover:underline">
                  {addr} ↗
                </a>
              ) : (
                <span className="num text-[11.5px] text-dim">at launch</span>
              )}
            </div>
          ))}
        </div>
      </div>
    </Section>
  );
}
