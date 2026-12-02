import { readFile } from "node:fs/promises";
import path from "node:path";
import { ImageResponse } from "next/og";
import { WAVE_A, WAVE_B } from "@/components/logo";
import { SITE } from "@/config/site";

export const alt = `${SITE.brand.name} ($${SITE.brand.ticker})`;
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

/** The card shown when the site's link is shared on X, Telegram and elsewhere. */
export default async function OpengraphImage() {
  const [semibold, medium] = await Promise.all([
    readFile(path.join(process.cwd(), "assets", "InterDisplay-SemiBold.otf")),
    readFile(path.join(process.cwd(), "assets", "Inter-Medium.otf")),
  ]);
  const chips: [string, string][] = [
    ["Payroll & vesting", "#5EEAD4"],
    ["HYPE or any token", "#FFA66B"],
    ["Elysium mainnet", "#7D8A96"],
  ];
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          padding: 70,
          background: "#050607",
          backgroundImage: "linear-gradient(rgba(94,234,212,0.05) 1px, transparent 1px), linear-gradient(90deg, rgba(94,234,212,0.05) 1px, transparent 1px)",
          backgroundSize: "44px 44px",
          color: "#E6EDF3",
          fontFamily: "Inter",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 22 }}>
          <svg width="84" height="84" viewBox="0 0 64 64" fill="none">
            <path d={WAVE_A} stroke="#5EEAD4" strokeWidth="4.5" strokeLinecap="round" />
            <path d={WAVE_B} stroke="#FFA66B" strokeWidth="4.5" strokeLinecap="round" />
          </svg>
          <div style={{ display: "flex", flexDirection: "column" }}>
            <div style={{ display: "flex", fontSize: 56, fontWeight: 600, letterSpacing: -1.5 }}>
              <span style={{ color: "#5EEAD4" }}>Stream</span>
              <span>s</span>
            </div>
            <div style={{ display: "flex", fontSize: 24, fontWeight: 500, color: "#7D8A96", letterSpacing: 2 }}>{`$${SITE.brand.ticker} · PAYMENT STREAMS · ELYSIUM`}</div>
          </div>
        </div>
        <div style={{ display: "flex", flexDirection: "column", fontSize: 62, fontWeight: 600, lineHeight: 1.12, letterSpacing: -1.5 }}>
          <span>Pay by the second.</span>
          <span style={{ color: "#5EEAD4" }}>Withdraw whenever.</span>
        </div>
        <div style={{ display: "flex", gap: 16, fontSize: 24, fontWeight: 500 }}>
          {chips.map(([t, c]) => (
            <div key={t} style={{ display: "flex", border: `2px solid ${c}`, color: c, padding: "8px 16px" }}>
              {t}
            </div>
          ))}
        </div>
      </div>
    ),
    {
      ...size,
      fonts: [
        { name: "Inter", data: semibold, weight: 600, style: "normal" },
        { name: "Inter", data: medium, weight: 500, style: "normal" },
      ],
    },
  );
}
