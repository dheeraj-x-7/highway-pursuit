export default function App() {
  return (
    <main className="relative grid min-h-[100dvh] place-items-center overflow-hidden bg-ui-bg px-6 font-body text-ui-text">
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 opacity-70"
        style={{
          background:
            'radial-gradient(ellipse at 50% 115%, rgba(255,158,109,0.28), transparent 55%), radial-gradient(ellipse at 85% 0%, rgba(34,49,92,0.65), transparent 60%)',
        }}
      />
      <section className="relative flex max-w-3xl flex-col items-center text-center">
        <p className="mb-3 text-[11px] font-semibold tracking-[0.34em] text-accent uppercase">
          Endless Pursuit
        </p>
        <h1 className="font-display text-[clamp(2.6rem,9vw,6rem)] leading-[0.95] font-bold tracking-[0.04em] uppercase">
          <span className="block text-ui-text">Highway</span>
          <span className="block text-accent">Pursuit</span>
        </h1>
        <div className="mt-5 h-[3px] w-44 -skew-x-[35deg] bg-gradient-to-r from-accent via-accent to-transparent" />
        <p className="mt-6 text-sm text-ui-muted">Project foundation ready. The 3D highway comes next.</p>
      </section>
    </main>
  );
}
