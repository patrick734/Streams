"use client";

import { useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { formatUnits, isAddress, parseUnits, type Address } from "viem";
import { useAccount, usePublicClient, useReadContract, useWriteContract } from "wagmi";
import { ELYSIUM, IS_LIVE } from "@/config/site";
import { explorerAddress, explorerTx } from "@/lib/chain";
import { amount as fmt, short } from "@/lib/format";
import { explain, useReadyWallet } from "@/lib/hooks";
import { contract, dateOf, perDay, span, status, STATUS_LABEL, unlockedAt, useClock, useMeta, useStreams } from "@/lib/streams";
import { Progress } from "./stream-row";
import { Stat } from "./ui";

const input = "num h-11 min-w-0 flex-1 border border-line bg-panel-2 px-3 text-[13px] outline-none focus:border-gold/60";

/** Shows `v` with enough decimals that a live counter visibly moves. */
function live(v: bigint, decimals: number, places: number) {
  const s = formatUnits(v, decimals);
  const [i, f = ""] = s.split(".");
  return `${Number(i).toLocaleString("en-US")}.${f.padEnd(places, "0").slice(0, places)}`;
}

/** One stream: a live counter, its schedule, and what each side can do. Shareable with the recipient. */
export function StreamView({ id }: { id: bigint }) {
  const qc = useQueryClient();
  const pc = usePublicClient({ chainId: ELYSIUM.id });
  const now = useClock(100);
  const { address } = useAccount();
  const { ensure } = useReadyWallet();
  const { writeContractAsync } = useWriteContract();
  const count = useReadContract({ ...contract, functionName: "streamCount", query: { enabled: IS_LIVE } }).data as bigint | undefined;
  const exists = count != null && id < count;
  const { streams, refetch } = useStreams(exists ? [id] : []);
  const s = streams[0];
  const meta = useMeta(s ? [s.token] : []);
  const m = s ? meta(s.token) : undefined;
  const d = m?.decimals ?? 18;
  const sym = m?.symbol ?? "";
  const [amt, setAmt] = useState("");
  const [to, setTo] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [msg, setMsg] = useState<{ text: string; tx?: string } | null>(null);

  if (!IS_LIVE) return <div className="panel p-5 text-[15px]">Streams open once the contract is live.</div>;
  if (count != null && !exists) return <div className="panel p-5 text-[15px]">There&apos;s no stream #{String(id)}.</div>;
  if (!s) return <div className="panel p-5 text-[15px] text-muted">Loading…</div>;

  const st = status(s, now);
  const unlocked = unlockedAt(s, now);
  const available = unlockedAt(s, Math.floor(now)) - s.withdrawn;
  const me = address?.toLowerCase();
  const isSender = me === s.sender.toLowerCase();
  const isRecipient = me === s.recipient.toLowerCase();
  const duration = s.end - s.start;
  const daily = perDay(s.amount, d, duration);
  // Enough decimals to see it move about ten times a second.
  const perTick = daily / 864_000;
  const places = Math.min(Math.max(perTick > 0 ? Math.ceil(-Math.log10(perTick)) + 1 : 4, 2), 8);
  const canCancel = isSender && s.cancelable && !s.canceled && st !== "done";
  let want = 0n;
  try {
    want = amt ? parseUnits(amt, d) : available;
  } catch {
    want = 0n;
  }

  const run = async (label: string, write: () => Promise<`0x${string}`>, done: string) => {
    setMsg(null);
    try {
      setBusy("Preparing…");
      await ensure();
      setBusy("Confirm in your wallet…");
      const hash = await write();
      setBusy(`${label}…`);
      await pc!.waitForTransactionReceipt({ hash });
      setMsg({ text: done, tx: hash });
      setAmt("");
      setTo("");
      await Promise.all([refetch(), qc.invalidateQueries()]);
    } catch (e) {
      setMsg({ text: explain(e) });
    } finally {
      setBusy(null);
    }
  };
  const withdraw = () =>
    run("Withdrawing", () => writeContractAsync({ ...contract, functionName: "withdraw", args: [s.id, amt ? want : 0n] }), `Sent ${fmt(want, d)} ${sym} to ${isRecipient ? "your wallet" : short(s.recipient)}.`);
  const cancel = () =>
    run("Cancelling", () => writeContractAsync({ ...contract, functionName: "cancel", args: [s.id] }), "Cancelled. What hadn't unlocked is back in your wallet; the recipient keeps the rest.");
  const renounce = () => run("Saving", () => writeContractAsync({ ...contract, functionName: "renounce", args: [s.id] }), "Done: this stream can no longer be cancelled.");
  const handOver = () => run("Handing over", () => writeContractAsync({ ...contract, functionName: "transfer", args: [s.id, to as Address] }), `Stream handed to ${short(to)}.`);

  const when =
    st === "scheduled" ? `starts in ${span(s.start - now)}` : st === "cliff" ? `first unlock in ${span(s.cliff - now)}` : st === "streaming" ? `${span(s.end - now)} left` : STATUS_LABEL[st];

  return (
    <div className="space-y-4">
      <div className="panel p-4 sm:p-5">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h1 className="text-[22px] font-semibold tracking-tight sm:text-[28px]">
            Stream #{String(s.id)}: <span className="text-gold">{fmt(s.amount, d)}</span> {sym}
          </h1>
          <span className={`chip ${st === "streaming" ? "border-gold/60 text-gold" : st === "canceled" ? "border-sea/60 text-sea" : "text-muted"}`}>{when}</span>
        </div>

        <div className="mt-5">
          <span className="label">Unlocked so far</span>
          <div className="num mt-1 break-all text-[30px] font-semibold leading-tight text-gold sm:text-[44px]">
            {live(unlocked, d, places)} <span className="text-[18px] text-soft sm:text-[22px]">{sym}</span>
          </div>
          <Progress s={s} now={now} className="mt-3 !h-2" />
          <p className="num mt-2 text-[11.5px] text-muted">
            <span className="text-gold">■</span> withdrawn · <span className="text-gold/50">■</span> ready to withdraw{s.canceled && <> · <span className="text-sea/70">■</span> returned to sender</>}
          </p>
        </div>

        <div className="mt-4 grid grid-cols-2 gap-2.5 sm:grid-cols-4">
          <Stat label="Ready to withdraw" accent="gold" value={fmt(available > 0n ? available : 0n, d)} sub={sym || " "} />
          <Stat label="Withdrawn" value={fmt(s.withdrawn, d)} sub={sym || " "} />
          <Stat label="Rate" value={daily.toLocaleString("en-US", { maximumFractionDigits: daily < 1 ? 6 : 2 })} sub={`${sym} a day`} />
          <Stat label={s.canceled ? "Returned to sender" : "Still to come"} accent="sea" value={fmt(s.canceled ? s.refunded : s.amount - unlockedAt(s, Math.floor(now)), d)} sub={sym || " "} />
        </div>

        <p className="num mt-3 text-[11.5px] leading-relaxed text-muted">
          From{" "}
          <a href={explorerAddress(s.sender)} target="_blank" rel="noreferrer" className="hover:text-sea">
            {short(s.sender)}
          </a>
          {isSender && <span className="text-gold"> (you)</span>} to{" "}
          <a href={explorerAddress(s.recipient)} target="_blank" rel="noreferrer" className="hover:text-sea">
            {short(s.recipient)}
          </a>
          {isRecipient && <span className="text-gold"> (you)</span>} · {dateOf(s.start)} → {dateOf(s.end)}
          {s.cliff > s.start && ` · cliff ${dateOf(s.cliff)}`} · {s.canceled ? "cancelled" : s.cancelable ? "the sender can cancel it" : "can't be cancelled"} · {sym}{" "}
          <a href={explorerAddress(s.token)} target="_blank" rel="noreferrer" className="text-sea hover:underline">
            {s.token === "0x0000000000000000000000000000000000000000" ? "native" : short(s.token)}
          </a>
        </p>
      </div>

      <div className="panel space-y-5 p-4 sm:p-5">
        <div className="grid gap-3 lg:grid-cols-[1fr_auto] lg:items-end">
          <div>
            <span className="label">Withdraw{isRecipient ? "" : ` · it goes to ${short(s.recipient)}`}</span>
            <div className="mt-2 flex items-center gap-2">
              <input
                value={amt}
                onChange={(e) => (setAmt(e.target.value.replace(/[^0-9.]/g, "")), setMsg(null))}
                placeholder={available > 0n ? `all ${Number(formatUnits(available, d)).toLocaleString("en-US", { maximumFractionDigits: 6 })}` : "nothing ready yet"}
                inputMode="decimal"
                className={input}
              />
              <span className="num text-[13px] text-muted">{sym}</span>
            </div>
            {want > available && <p className="num mt-1 text-[12px] text-amber">That&apos;s more than has unlocked.</p>}
          </div>
          <button onClick={() => void withdraw()} disabled={!!busy || available <= 0n || want <= 0n || want > available} className="btn btn-gold h-11 lg:w-56">
            {busy ?? "Withdraw"}
          </button>
        </div>

        {isRecipient && (
          <div className="grid gap-3 border-t border-line pt-4 lg:grid-cols-[1fr_auto] lg:items-end">
            <div>
              <span className="label">Hand this stream to another wallet</span>
              <input value={to} onChange={(e) => setTo(e.target.value.trim())} placeholder="new recipient 0x…" spellCheck={false} className={`${input} mt-2 w-full`} />
              <p className="num mt-1 text-[11.5px] text-muted">Everything not yet withdrawn, and all that&apos;s still to come, goes to the new wallet.</p>
            </div>
            <button onClick={() => void handOver()} disabled={!!busy || !isAddress(to) || to.toLowerCase() === me} className="btn h-11 lg:w-56">
              Hand over
            </button>
          </div>
        )}

        {canCancel && (
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line pt-4">
            <p className="max-w-[640px] text-[13px] leading-relaxed text-soft">
              You started this stream. Cancel it to get back the {fmt(s.amount - unlockedAt(s, Math.floor(now)), d)} {sym} that hasn&apos;t unlocked (the recipient keeps what has), or give up the right to
              cancel so the recipient knows it will run to the end.
            </p>
            <span className="flex gap-2">
              <button onClick={() => void renounce()} disabled={!!busy} className="btn h-11">
                Make it uncancellable
              </button>
              <button onClick={() => void cancel()} disabled={!!busy} className="btn btn-sea h-11">
                Cancel stream
              </button>
            </span>
          </div>
        )}

        {msg && (
          <p className="num text-[12.5px] text-soft">
            {msg.text}{" "}
            {msg.tx && (
              <a href={explorerTx(msg.tx)} target="_blank" rel="noreferrer" className="text-sea hover:underline">
                tx ↗
              </a>
            )}
          </p>
        )}
      </div>
    </div>
  );
}
