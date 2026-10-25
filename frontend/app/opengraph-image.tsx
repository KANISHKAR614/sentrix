import { ImageResponse } from "next/og";

export const alt = "SENTRIX — check a message or a shopping offer before you trust it";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

export default function Image() {
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", flexDirection: "column", justifyContent: "center", padding: 96,
        background: "radial-gradient(900px 420px at 50% -120px, rgba(34,211,238,0.18), #070B14 70%)", color: "#E8EEF7", fontFamily: "sans-serif" }}>
        <div style={{ display: "flex", fontSize: 120, fontWeight: 700, letterSpacing: -4 }}>
          SENTR<span style={{ color: "#22D3EE" }}>IX</span>
        </div>
        <div style={{ marginTop: 24, fontSize: 40, color: "#94A3B8" }}>Detect the Threat. Reveal the Connection. Protect Everyone.</div>
        <div style={{ marginTop: 56, display: "flex", gap: 28, fontSize: 28, color: "#94A3B8" }}>
          <span>Explainable</span><span>·</span><span>6 languages</span><span>·</span><span>Nothing stored</span>
        </div>
      </div>
    ),
    size,
  );
}
