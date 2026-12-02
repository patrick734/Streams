"use client";

import { useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { useState } from "react";
import { isAddress, parseEventLogs, parseUnits, type Address } from "viem";
import { usePublicClient, useReadContract, useWriteContract } from "wagmi";
import { ELYSIUM, IS_LIVE, SITE } from "@/config/site";
import { erc20Abi, streamsAbi } from "@/lib/abis";
import { useAsset } from "@/lib/asset";
import { explorerTx } from "@/lib/chain";
import { amount as fmt } from "@/lib/format";
import { explain, useReadyWallet } from "@/lib/hooks";
import { contract, DAY, dateOf, parseList, perDay } from "@/lib/streams";
import { AssetField, ListField, Problems } from "./asset-field";
import { Section } from "./ui";

const input = "num h-11 w-full border border-line bg-panel-2 px-3 text-[13px] outline-none focus:border-gold/60";
const chip = (on: boolean) => `chip ${on ? "border-gold/60 text-gold" : "text-muted"}`;
const CLIFFS = [0, 7, 30, 90];

function parse(v: string, decimals: number): bigint | null {
  try {
    return v ? parseUnits(v, decimals) : null;
  } catch {
    return null;
  }
}

const toLocalInput = (t: number) => {
  const d = new Date(t * 1000);
  return new Date(d.getTime() - d.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
};

/** Start a stream to one wallet, or the same schedule to a whole payroll list. */
export function CreateStream() {
  const qc = useQueryClient();
  const pc = usePublicClient({ chainId: ELYSIUM.id });
  const { address, ensure } = useReadyWallet();
  const { writeContractAsync } = useWriteContract();
  const fee = useReadContract({ ...contract, functionName: "fee", query: { enabled: IS_LIVE } }).data as bigint | undefined;

  const [batch, setBatch] = useState(false);
  const [assetIn, setAssetIn] = useState("");
  const [to, setTo] = useState("");
  const [amt, setAmt] = useState("");
  const [list, setList] = useState("");
  const [days, setDays] = useState("30");
  const [later, setLater] = useState(false);
  const [startAt, setStartAt] = useState(() => toLocalInput(Math.floor(Date.now() / 1000 / 3600 + 24) * 3600));
  const [cliffDays, setCliffDays] = useState("0");
  const [cancelable, setCancelable] = useState(true);
  const [busy, setBusy] = useState<string | null>(null);
  const [msg, setMsg] = useState<{ text: string; tx?: string; ids?: bigint[] } | null>(null);

  const asset = useAsset(assetIn);
  const dec = asset.decimals;
  const single = asset.ready ? parse(amt, dec) : null;
  const parsed = batch && asset.ready ? parseList(list, dec, address) : { entries: [], errors: [], total: 0n };
  const entries = batch ? parsed.entries : single && isAddress(to) ? [{ recipient: to as Address, amount: single }] : [];
  const total = batch ? parsed.total : (single ?? 0n);
  const n = entries.length;

  const durSec = Math.round(Number(days || 0) * DAY);
  const cliffSec = Math.round(Number(cliffDays || 0) * DAY);
  const nowSec = Math.floor(Date.now() / 1000);
  const startSec = later ? Math.floor(new Date(startAt).getTime() / 1000) : 0;
  const from = later ? startSec : nowSec;
  const fees = (fee ?? 0n) * BigInt(n);
  const need = asset.isHype ? total + fees : total;

  const problems: string[] = [];
  if (!batch && to && !isAddress(to)) problems.push("That recipient isn't a wallet address.");
  if (!batch && address && to.toLowerCase() === address.toLowerCase()) problems.push("You can't stream to yourself.");
  if (!(durSec > 0)) problems.push("Set how long it runs.");
  if (durSec > 3650 * DAY) problems.push("A stream can run for at most 10 years.");
  if (cliffSec > durSec) problems.push("The cliff can't be after the end.");
  if (later && !(startSec > nowSec + 60)) problems.push("Pick a start time in the future.");
  if (batch && n > SITE.maxBatch) problems.push(`At most ${SITE.maxBatch} recipients per transaction. Split the list.`);
  if (asset.balance != null && total > 0n && asset.balance < need) problems.push(`More than you hold${asset.isHype ? " (with the fees)" : ""}.`);
  const ready = IS_LIVE && asset.ready && n > 0 && total > 0n && fee != null && problems.length === 0 && !busy;

  const rate = perDay(total, dec, durSec);
  const create = async () => {
    if (!ready || fee == null) return;
    setMsg(null);
    try {
      setBusy("Preparing…");
      await ensure();
      if (!asset.isHype) {
        const allowed = await pc!.readContract({ address: asset.token, abi: erc20Abi, functionName: "allowance", args: [address!, contract.address] });
        if (allowed < total) {
          setBusy(`Approve ${asset.symbol} in your wallet…`);
          const h = await writeContractAsync({ address: asset.token, abi: erc20Abi, functionName: "approve", args: [contract.address, total], chainId: ELYSIUM.id });
          setBusy("Approving…");
          await pc!.waitForTransactionReceipt({ hash: h });
        }
      }
      setBusy("Start the stream: confirm in wallet…");
      const base = later ? startSec : Math.floor(Date.now() / 1000);
      const start = later ? startSec : 0;
      const cliff = cliffSec ? base + cliffSec : 0;
      const end = base + durSec;
      const value = asset.isHype ? total + fees : fees;
      const hash = batch
        ? await writeContractAsync({
            ...contract,
            functionName: "createBatch",
            args: [asset.token, entries.map((e) => e.recipient), entries.map((e) => e.amount), start, cliff, end, cancelable],
            value,
          })
        : await writeContractAsync({ ...contract, functionName: "create", args: [asset.token, entries[0].recipient, total, start, cliff, end, cancelable], value });
      setBusy("Starting…");
      const r = await pc!.waitForTransactionReceipt({ hash });
      const ids = parseEventLogs({ abi: streamsAbi, logs: r.logs, eventName: "StreamCreated" }).map((e) => e.args.id);
      setMsg({
        text: ids.length > 1 ? `${ids.length} streams started (#${ids[0]}–#${ids[ids.length - 1]}).` : `Stream #${ids[0] ?? "?"} started: ${fmt(total, dec)} ${asset.symbol} over ${days} day${Number(days) === 1 ? "" : "s"}.`,
        tx: hash,
        ids,
      });
      setAmt("");
      setList("");
      await qc.invalidateQueries();
    } catch (e) {
      setMsg({ text: explain(e) });
    } finally {
      setBusy(null);
    }
  };

  return (
    <Section
      id="create"
      index="01"
      title="Start a stream"
      right={
        <span className="flex gap-1.5">
          <button onClick={() => setBatch(false)} className={chip(!batch)}>
            One wallet
          </button>
          <button onClick={() => setBatch(true)} className={chip(batch)}>
            Payroll list
          </button>
        </span>
      }
    >
      <div className="grid gap-5 lg:grid-cols-2">
        <div className="space-y-4">
          <AssetField label="You stream" value={assetIn} onChange={(v) => (setAssetIn(v), setMsg(null))} asset={asset} />
          {batch ? (
            <div>
              <ListField value={list} onChange={setList} />
              <Problems errors={parsed.errors} />
              {n > 0 && (
                <p className="num mt-1.5 text-[11.5px] text-muted">
                  {n} stream{n > 1 ? "s" : ""} · {fmt(total, dec)} {asset.symbol} in all
                </p>
              )}
            </div>
          ) : (
            <>
              <div>
                <span className="label">To</span>
                <input value={to} onChange={(e) => setTo(e.target.value.trim())} placeholder="recipient wallet 0x…" spellCheck={false} className={`${input} mt-2`} />
              </div>
              <div>
                <span className="label">Amount in total</span>
                <input value={amt} onChange={(e) => setAmt(e.target.value.replace(/[^0-9.]/g, ""))} placeholder={`total ${asset.symbol || "amount"} over the whole stream`} inputMode="decimal" className={`${input} mt-2`} />
              </div>
            </>
          )}
        </div>

        <div className="space-y-4">
          <div>
            <span className="label">Runs for (days)</span>
            <div className="mt-2 flex flex-wrap items-center gap-1.5">
              {SITE.durations.map((d) => (
                <button key={d} onClick={() => setDays(String(d))} className={chip(days === String(d))}>
                  {d === 365 ? "1 year" : `${d} days`}
                </button>
              ))}
              <input value={days} onChange={(e) => setDays(e.target.value.replace(/[^0-9.]/g, ""))} inputMode="decimal" aria-label="days" className="num h-6 w-20 border border-line bg-panel-2 px-2 text-[12px] outline-none focus:border-gold/60" />
            </div>
          </div>
          <div>
            <span className="label">Starts</span>
            <div className="mt-2 flex flex-wrap items-center gap-1.5">
              <button onClick={() => setLater(false)} className={chip(!later)}>
                Now
              </button>
              <button onClick={() => setLater(true)} className={chip(later)}>
                Later
              </button>
              {later && <input type="datetime-local" value={startAt} onChange={(e) => setStartAt(e.target.value)} className="num h-6 border border-line bg-panel-2 px-2 text-[12px] outline-none focus:border-gold/60" />}
            </div>
          </div>
          <div>
            <span className="label">Cliff: nothing unlocks for the first…</span>
            <div className="mt-2 flex flex-wrap items-center gap-1.5">
              {CLIFFS.map((d) => (
                <button key={d} onClick={() => setCliffDays(String(d))} className={chip(cliffDays === String(d))}>
                  {d ? `${d} days` : "no cliff"}
                </button>
              ))}
            </div>
          </div>
          <label className="flex cursor-pointer items-start gap-2.5 text-[13px] leading-snug text-soft">
            <input type="checkbox" checked={cancelable} onChange={(e) => setCancelable(e.target.checked)} className="mt-0.5 accent-[var(--color-gold)]" />
            <span>
              I can cancel it <span className="text-muted">(what hasn&apos;t unlocked comes back to me; the recipient keeps what has). Untick for a stream nobody can stop.</span>
            </span>
          </label>
        </div>
      </div>

      <div className="mt-5 grid gap-4 lg:grid-cols-[1fr_auto] lg:items-end">
        <div className="num border border-line bg-panel-2 px-3.5 py-3 text-[12px] leading-relaxed text-muted">
          {total > 0n && durSec > 0 ? (
            <>
              <span className="text-soft">
                {batch && n > 1 ? "Together about " : "About "}
                <b className="text-gold">{rate.toLocaleString("en-US", { maximumFractionDigits: rate < 1 ? 6 : 2 })}</b> {asset.symbol} a day
              </span>
              {" · "}from {later ? dateOf(startSec) : "now"} to {dateOf(from + durSec)}
              {cliffSec > 0 && ` · first unlock ${dateOf(from + cliffSec)}`}
              <br />
            </>
          ) : null}
          Fee: {fee != null ? `${fmt(fee)} HYPE per stream${n > 1 ? ` (${fmt(fees)} for ${n})` : ""}` : IS_LIVE ? "…" : "set at launch"} · withdrawing is free
          <br />
          The full amount moves into the contract now and unlocks second by second. The recipient withdraws whenever they like.
          {problems.length > 0 && <Problems errors={problems} />}
        </div>
        <button onClick={() => void create()} disabled={!ready} className="btn btn-gold h-12 lg:w-60">
          {busy ?? (IS_LIVE ? (batch && n > 1 ? `Start ${n} streams` : "Start stream") : "Opens at launch")}
        </button>
      </div>
      {msg && (
        <p className="num mt-3 text-[12.5px] text-soft">
          {msg.text}{" "}
          {msg.ids?.length === 1 && (
            <Link href={`/stream/${msg.ids[0]}`} className="text-gold hover:underline">
              open it →
            </Link>
          )}{" "}
          {msg.tx && (
            <a href={explorerTx(msg.tx)} target="_blank" rel="noreferrer" className="text-sea hover:underline">
              tx ↗
            </a>
          )}
        </p>
      )}
    </Section>
  );
}
