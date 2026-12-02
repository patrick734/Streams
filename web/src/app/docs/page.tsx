import type { Metadata } from "next";
import { Bullets, DocLayout, type DocSection } from "@/components/doc-layout";
import { ELYSIUM, SITE } from "@/config/site";
import { explorerAddress } from "@/lib/chain";

export const metadata: Metadata = { title: `Docs · ${SITE.brand.name}` };

function A({ address }: { address?: string }) {
  if (!address) return <span className="num text-[12px] text-dim">at launch</span>;
  return (
    <a href={explorerAddress(address)} target="_blank" rel="noreferrer" className="num break-all text-[12px] text-sea hover:underline">
      {address} ↗
    </a>
  );
}

export default function Docs() {
  const t = SITE.brand.ticker;
  const sections: DocSection[] = [
    {
      id: "what",
      title: "What Streams does",
      body: (
        <p>
          Streams pays someone continuously on Elysium (chain {ELYSIUM.id}). You put the whole amount in once; it unlocks in a straight line, second by second, until the end date, and the
          recipient withdraws what has unlocked whenever they like. It suits salaries and contributor pay, grants paid out over months, team vesting, and subscriptions.
        </p>
      ),
    },
    {
      id: "start",
      title: "Starting a stream",
      body: (
        <Bullets
          items={[
            <>Choose what you pay (HYPE or any token), the recipient, the total amount and how long it runs. The site shows the rate per day before you confirm.</>,
            <>It can start now or at a time you pick. A cliff means nothing unlocks until that date; then everything accrued since the start unlocks at once and the rest keeps flowing.</>,
            <>Payroll: paste a list of &ldquo;address, total amount&rdquo; lines (up to {SITE.maxBatch}) to give everyone the same schedule in one transaction.</>,
            <>Every stream has its own page. Send the link to the recipient.</>,
          ]}
        />
      ),
    },
    {
      id: "withdraw",
      title: "Withdrawing",
      body: (
        <Bullets
          items={[
            <>The recipient can withdraw all or part of what has unlocked, any time, as often as they like. Withdrawing is free (only gas).</>,
            <>A withdrawal always pays the recipient, whoever sends it, so a sender or a bot can push payments for them.</>,
            <>The recipient can hand a stream to another wallet: everything not yet withdrawn, and all that&apos;s still to come, moves with it.</>,
          ]}
        />
      ),
    },
    {
      id: "cancel",
      title: "Cancelling",
      body: (
        <p>
          When you start a stream you choose whether you can cancel it. If you can, cancelling sends back what hasn&apos;t unlocked yet; the recipient keeps everything that has and can still
          withdraw it. You can later make a cancellable stream uncancellable (to reassure the recipient), but never the other way round. A stream started as uncancellable runs to the end no
          matter what.
        </p>
      ),
    },
    {
      id: "tokens",
      title: "Tokens with a transfer fee",
      body: <p>Tokens that take a cut on every transfer are refused, so the recipient always receives exactly the amount streamed.</p>,
    },
    {
      id: "token",
      title: `Fees and $${t}`,
      body: (
        <p>
          Starting a stream costs a flat fee in HYPE per stream; withdrawing, cancelling and handing over are free. Fees go to the fee vault, which sends them only to the treasury. ${t} is
          Streams&apos; token on Montra.
        </p>
      ),
    },
    {
      id: "contracts",
      title: "Contracts & addresses",
      body: (
        <div className="space-y-2">
          {[
            ["Streams", SITE.addresses.streams],
            ["Fee vault", SITE.addresses.feeVault],
            [`$${t} token`, SITE.addresses.token],
          ].map(([k, v]) => (
            <div key={k} className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 border-b border-line pb-2">
              <span className="text-text">{k}</span>
              <A address={v || undefined} />
            </div>
          ))}
        </div>
      ),
    },
    {
      id: "devs",
      title: "For developers",
      body: (
        <p>
          Read streams with <span className="num">streamCount()</span>, <span className="num">getStream(id)</span>, <span className="num">streamsBySender(a)</span> and{" "}
          <span className="num">streamsByRecipient(a)</span>; what can be taken now with <span className="num">withdrawable(id)</span>. New streams, withdrawals and cancels emit{" "}
          <span className="num">StreamCreated</span>, <span className="num">Withdrawn</span> and <span className="num">Canceled</span>. Address 0 stands for HYPE.
        </p>
      ),
    },
  ];
  return (
    <DocLayout
      label="Docs"
      title={`How ${SITE.brand.name} works`}
      summary={<p>Put a payment in once; it unlocks second by second and the recipient withdraws whenever they like.</p>}
      sections={sections}
    />
  );
}
