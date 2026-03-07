import Link from "next/link";

export default function HomePage() {
  return (
    <div
      style={{
        minHeight: "100vh",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        background:
          "radial-gradient(ellipse at top, rgba(99,102,241,0.15), transparent 50%), #0a0e1a",
      }}
    >
      <div style={{ textAlign: "center", maxWidth: 600, padding: 24 }}>
        <div
          style={{
            fontSize: 48,
            fontWeight: 800,
            background: "linear-gradient(135deg, #6366f1, #818cf8, #a78bfa)",
            WebkitBackgroundClip: "text",
            WebkitTextFillColor: "transparent",
            marginBottom: 16,
          }}
        >
          ElytronWays
        </div>
        <p
          style={{
            fontSize: 18,
            color: "#94a3b8",
            marginBottom: 40,
            lineHeight: 1.7,
          }}
        >
          The Business Operating System for MSMEs.
          <br />
          Manage inventory, POS billing, real-time KOT, QR ordering — all in one
          place.
        </p>
        <div style={{ display: "flex", gap: 16, justifyContent: "center" }}>
          <Link href="/login" className="btn-primary" style={{ fontSize: 16, padding: "14px 32px" }}>
            Login
          </Link>
          <Link href="/signup" className="btn-secondary" style={{ fontSize: 16, padding: "14px 32px" }}>
            Create Store
          </Link>
        </div>
        <p
          style={{
            marginTop: 48,
            fontSize: 13,
            color: "#475569",
          }}
        >
          Powered by Agile Tech Startup
        </p>
      </div>
    </div>
  );
}
