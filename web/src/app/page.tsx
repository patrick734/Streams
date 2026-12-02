import { Contracts } from "@/components/contracts";
import { CreateStream } from "@/components/create-stream";
import { Footer } from "@/components/footer";
import { Header } from "@/components/header";
import { Mine } from "@/components/mine";
import { Recent } from "@/components/recent";

export default function Home() {
  return (
    <div id="top">
      <Header />
      <main className="mx-auto max-w-[1240px] space-y-4 px-4 pb-16 sm:px-6">
        <div className="py-8 sm:py-12">
          <span className="label !text-sea">Payment streams on Elysium mainnet</span>
          <h1 className="mt-3 max-w-[900px] text-[32px] font-semibold leading-[1.08] tracking-tight sm:text-[48px]">
            Pay by the second. <span className="text-gold">Withdraw whenever.</span>
          </h1>
          <p className="mt-4 max-w-[680px] text-[15px] leading-relaxed text-soft">
            Lock in a payment once and it unlocks second by second: salaries, contributor pay, grants and team vesting, in HYPE or any Elysium token. The recipient withdraws what has
            unlocked at any time, with no one needing to remember the next payment.
          </p>
        </div>
        <CreateStream />
        <Mine />
        <Recent />
        <Contracts />
      </main>
      <Footer />
    </div>
  );
}
