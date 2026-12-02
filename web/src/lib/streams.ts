"use client";

import { useEffect, useState } from "react";
import { getAddress, isAddress, parseUnits, type Address } from "viem";
import { useReadContracts } from "wagmi";
import { ELYSIUM, IS_LIVE, SITE } from "@/config/site";
import { erc20Abi, streamsAbi } from "./abis";

export const ZERO = "0x0000000000000000000000000000000000000000" as Address;
export const DAY = 86_400;
export const contract = { address: SITE.addresses.streams as Address, abi: streamsAbi, chainId: ELYSIUM.id } as const;

export type Stream = {
  id: bigint;
  sender: Address;
  start: number;
  cliff: number;
  end: number;
  cancelable: boolean;
  canceled: boolean;
  recipient: Address;
  token: Address;
  amount: bigint;
  withdrawn: bigint;
  refunded: bigint;
};
export type Meta = { symbol: string; name: string; decimals: number };
export type Status = "scheduled" | "cliff" | "streaming" | "done" | "canceled";

/** Reads streams by id. */
export function useStreams(ids: readonly bigint[]) {
  const q = useReadContracts({
    allowFailure: false,
    contracts: ids.map((id) => ({ ...contract, functionName: "getStream" as const, args: [id] as const })),
    query: { enabled: IS_LIVE && ids.length > 0, refetchInterval: 15_000 },
  });
  const streams: Stream[] = (q.data ?? []).map((r, i) => {
    const s = r as Omit<Stream, "id" | "start" | "cliff" | "end"> & { start: number | bigint; cliff: number | bigint; end: number | bigint };
    return { ...s, id: ids[i], start: Number(s.start), cliff: Number(s.cliff), end: Number(s.end) };
  });
  return { streams, refetch: q.refetch, isLoading: q.isLoading && ids.length > 0, isError: q.isError };
}

/** Symbol, name and decimals of each asset (HYPE for address 0). */
export function useMeta(tokens: readonly Address[]) {
  const list = [...new Set(tokens.map((t) => t.toLowerCase()))].filter((t) => t !== ZERO) as Address[];
  const q = useReadContracts({
    allowFailure: true,
    contracts: list.flatMap((address) => (["symbol", "name", "decimals"] as const).map((functionName) => ({ address, abi: erc20Abi, functionName, chainId: ELYSIUM.id }))),
    query: { enabled: list.length > 0, staleTime: 300_000 },
  });
  const meta: Record<string, Meta> = { [ZERO]: { symbol: "HYPE", name: "HYPE", decimals: 18 } };
  list.forEach((t, i) => {
    const r = q.data?.slice(i * 3, i * 3 + 3);
    if (!r) return;
    meta[t] = { symbol: (r[0]?.result as string) ?? "?", name: (r[1]?.result as string) ?? "", decimals: Number(r[2]?.result ?? 18) };
  });
  return (t: string): Meta | undefined => meta[t.toLowerCase()];
}

/**
 * What has unlocked at `now` (seconds, may be fractional for a smooth counter). With a whole-second `now` this matches
 * the contract exactly: amount × elapsed / duration, rounded down; nothing before the cliff; the kept part after a cancel.
 */
export function unlockedAt(s: Stream, now: number): bigint {
  if (s.canceled) return s.amount - s.refunded;
  if (now < s.cliff) return 0n;
  if (now >= s.end) return s.amount;
  const ms = BigInt(Math.floor((now - s.start) * 1000));
  return (s.amount * ms) / (BigInt(s.end - s.start) * 1000n);
}

export function status(s: Stream, now: number): Status {
  if (s.canceled) return "canceled";
  if (now >= s.end) return "done";
  if (now < s.start) return "scheduled";
  if (now < s.cliff) return "cliff";
  return "streaming";
}

export const STATUS_LABEL: Record<Status, string> = {
  scheduled: "starts later",
  cliff: "before cliff",
  streaming: "streaming",
  done: "finished",
  canceled: "cancelled",
};

/** Amount per day of a stream (in whole tokens). */
export const perDay = (amount: bigint, decimals: number, seconds: number) => (seconds > 0 ? (Number(amount) / 10 ** decimals) * (DAY / seconds) : 0);

export const lastIds = (count: bigint | undefined, n: number) => {
  const c = Number(count ?? 0n);
  return Array.from({ length: Math.min(c, n) }, (_, i) => BigInt(c - 1 - i));
};

/** A fractional clock (seconds) for live counters, ticking every `ms`. */
export function useClock(ms = 100) {
  const [now, setNow] = useState(() => Date.now() / 1000);
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now() / 1000), ms);
    return () => clearInterval(t);
  }, [ms]);
  return now;
}

export type Entry = { recipient: Address; amount: bigint };

/**
 * Reads "address, amount" lines (comma, space or tab separated; amounts in whole tokens). Each line becomes its own
 * stream, so a wallet listed twice gets two. Returns the entries and a list of problems by line.
 */
export function parseList(text: string, decimals: number, self?: string): { entries: Entry[]; errors: string[]; total: bigint } {
  const errors: string[] = [];
  const entries: Entry[] = [];
  text.split(/\r?\n/).forEach((raw, n) => {
    const line = raw.trim();
    if (!line || line.startsWith("#")) return;
    const [a, v] = line.split(/[\s,;]+/);
    if (!a || !isAddress(a)) return errors.push(`Line ${n + 1}: "${a ?? ""}" isn't an address.`);
    if (self && a.toLowerCase() === self.toLowerCase()) return errors.push(`Line ${n + 1}: you can't stream to yourself.`);
    let amount: bigint;
    try {
      amount = parseUnits(v ?? "", decimals);
    } catch {
      return errors.push(`Line ${n + 1}: "${v ?? ""}" isn't an amount.`);
    }
    if (amount <= 0n) return errors.push(`Line ${n + 1}: the amount must be above zero.`);
    entries.push({ recipient: getAddress(a), amount });
  });
  return { entries, errors, total: entries.reduce((s, e) => s + e.amount, 0n) };
}

/** "3d 4h", "5h 12m", "40s" */
export function span(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds));
  const d = Math.floor(s / DAY);
  const h = Math.floor((s % DAY) / 3600);
  const m = Math.floor((s % 3600) / 60);
  if (d >= 1) return h ? `${d}d ${h}h` : `${d}d`;
  if (h >= 1) return m ? `${h}h ${m}m` : `${h}h`;
  if (m >= 1) return `${m}m`;
  return `${s}s`;
}

export const dateOf = (t: number) => new Date(t * 1000).toLocaleString("en-GB", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });
