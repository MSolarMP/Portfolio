import { ImageResponse } from "next/og";

/** Share-card size used by every Open Graph image (1200×630, what most sites crop to). */
export const OG_SIZE = { width: 1200, height: 630 };

/**
 * A parchment share card: wax seal with initials, an eyebrow, a big title and a line
 * under it. Rendered to PNG by `next/og` (Satori), so only inline styles and flexbox.
 */
export function ogCard({
  initials,
  eyebrow,
  title,
  subtitle,
}: {
  initials: string;
  eyebrow: string;
  title: string;
  subtitle: string;
}) {
  return new ImageResponse(
    <div
      style={{
        width: "100%",
        height: "100%",
        display: "flex",
        background: "#3a2a1e",
        padding: 28,
      }}
    >
      <div
        style={{
          flex: 1,
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          background: "#efe3c6",
          border: "2px solid #a87b2f",
          padding: "56px 64px",
          color: "#2b2118",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 24 }}>
          <div
            style={{
              width: 96,
              height: 96,
              borderRadius: 48,
              background: "#7c2d25",
              color: "#f2ddba",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              fontSize: 36,
              fontWeight: 800,
              border: "4px solid #6a2620",
            }}
          >
            {initials}
          </div>
          <div
            style={{
              fontSize: 26,
              letterSpacing: 6,
              textTransform: "uppercase",
              color: "#7a5418",
              fontWeight: 700,
            }}
          >
            {eyebrow}
          </div>
        </div>
        <div style={{ display: "flex", flexDirection: "column", gap: 18 }}>
          <div style={{ fontSize: title.length > 40 ? 60 : 76, fontWeight: 800, lineHeight: 1.05 }}>
            {title}
          </div>
          <div style={{ fontSize: 32, color: "#5c4a36", lineHeight: 1.3 }}>{subtitle}</div>
        </div>
      </div>
    </div>,
    OG_SIZE,
  );
}
