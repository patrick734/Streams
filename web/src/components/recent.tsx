"use client";

import { useAccount, useReadContract } from "wagmi";
import { IS_LIVE, SITE } from "@/config/site";
import { useNow } from "@/lib/hooks";
import { contract, lastIds, useMeta, useStreams } from "@/lib/streams";
import { StreamRow } from "./stream-row";
import { Section } from "./ui";

/** The latest streams started on Elysium, newest first. */
export function Recent() {
  const { address } = useAccount();
  const now = useNow();
  const count = useReadContract({ ...contract, functionName: "streamCount", query: { enabled: IS_LIVE, refetchInterval: 15_000 } }).data as bigint | undefined;
  const { streams, isLoading } = useStreams(lastIds(count, SITE.recentSize));
  const meta = useMeta(streams.map((s) => s.token));
  return (
    <Section id="recent" index="03" title="Latest streams" right={count != null ? <span className="num text-[11.5px] text-muted">{String(count)} started in all</span> : undefined}>
      {!IS_LIVE ? (
        <p className="text-sm text-muted">Streams show here once the contract is live.</p>
      ) : isLoading || count == null ? (
        <p className="text-sm text-muted">Loading…</p>
      ) : !streams.length ? (
        <p className="text-sm text-muted">No streams yet. Start the first one above.</p>
      ) : (
        <div className="divide-y divide-line border border-line">
          {streams.map((s) => (
            <StreamRow key={String(s.id)} s={s} meta={meta} now={now} me={address} />
          ))}
        </div>
      )}
    </Section>
  );
}
