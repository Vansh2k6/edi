/** Audience view placeholder (Phase 0). Bare public route, no WebCrypto imports. */

const BANNER = 'Simulated — separate devices on synthetic data.';

export default function LivePage() {
  return (
    <main style={{ maxWidth: 720, margin: '0 auto', padding: '48px 20px' }}>
      <p
        style={{
          display: 'inline-block',
          padding: '6px 10px',
          borderRadius: 999,
          border: '1px solid var(--border)',
          color: 'var(--text-muted)',
          fontSize: 13,
          marginBottom: 16,
        }}
      >
        {BANNER}
      </p>
      <h1 style={{ fontSize: 'var(--text-2xl)', marginBottom: 8 }}>Live session — audience view</h1>
      <p className="page-sub">
        Round summaries will appear here. This screen is coming in a later phase.
      </p>
    </main>
  );
}
