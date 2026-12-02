/**
 * Every setting for the Streams site lives here. Until the contract addresses are set, the site shows its pre-launch
 * state (streams can be drafted; creating and withdrawing open at launch).
 */

export const SITE = {
  brand: {
    name: "Streams",
    ticker: "STREAM",
    tagline: "Pay anyone on Elysium by the second. Payroll, grants and vesting in HYPE or any token, withdrawable as it flows.",
  },

  /** On-chain addresses on Elysium mainnet (chain 99901). Empty = not deployed yet. */
  addresses: {
    streams: "0x8D2094aC9AA4a74dBe32f655CB5C2E6a595E8fb8" as `0x${string}` | "",
    feeVault: "0x762483c283fcad3C0A486FdF2424f167a15A727b" as `0x${string}` | "",
    /** The $STREAM token, once launched on Montra. */
    token: "0x697ff8ce69b7ff3cf507e10978b0c0e3bea55ee7" as `0x${string}` | "",
  },

  /** How many of the latest streams the "recent" list reads. */
  recentSize: 40,
  /** Quick picks for how long a stream runs, in days. */
  durations: [7, 30, 90, 365],
  /** At most this many recipients per payroll batch (the contract's MAX_BATCH). */
  maxBatch: 100,

  links: {
    /** The site's own address: share cards and links on X point here. NEXT_PUBLIC_SITE_URL overrides it. */
    site: process.env.NEXT_PUBLIC_SITE_URL || "https://streams.example",
    montraTrade: "https://montramarkets.xyz",
    x: "",
    telegram: "",
  },
} as const;

/** Elysium mainnet (Kinetiq's Hyperliquid L2). */
export const ELYSIUM = {
  id: 99901,
  name: "Elysium",
  rpc: process.env.NEXT_PUBLIC_ELYSIUM_RPC_URL || "https://rpc.elysium.kinetiq.xyz",
  explorer: "https://elysium.kinetiq.xyz/explorer",
  multicall3: "0xcA11bde05977b3631167028862bE2a173976CA11" as `0x${string}`,
} as const;

/** Live once the streams contract is set. */
export const IS_LIVE = Boolean(SITE.addresses.streams);
