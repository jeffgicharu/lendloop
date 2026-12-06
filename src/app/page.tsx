import { HeaderAuthAction, PrimaryAuthAction } from "@/components/public/AuthActions";
import { PublicToolBoard } from "@/components/public/PublicToolBoard";
import { Wordmark } from "@/components/ui/Logo";

const STEPS = [
  {
    title: "List what you can spare",
    body: "The drill you use twice a year, the ladder, the tent. Add a name, a category and how it's holding up.",
  },
  {
    title: "Ask for the dates you need",
    body: "Pick a start and end date. The owner approves or declines, and you both get an email either way.",
  },
  {
    title: "Hand it back on time",
    body: "If a loan runs late, LendLoop sends the borrower a friendly reminder, so nobody has to.",
  },
];

export default function LandingPage() {
  return (
    <>
      <header className="mx-auto flex w-full max-w-6xl items-center justify-between px-5 py-5 sm:px-8">
        <Wordmark />
        <HeaderAuthAction />
      </header>

      <main className="flex-1">
        <section className="mx-auto grid w-full max-w-6xl items-center gap-10 px-5 pt-6 pb-16 sm:px-8 lg:grid-cols-[1.05fr_1fr] lg:gap-14 lg:pt-12 lg:pb-24">
          <div className="animate-rise">
            <p className="label-mono mb-5 inline-flex items-center gap-2 text-tag-ink">
              <span aria-hidden="true" className="inline-block size-2 rounded-full bg-tag" />
              Your street&rsquo;s tool library
            </p>
            <h1 className="text-[2.6rem] leading-[1.02] font-bold sm:text-6xl lg:text-[4.25rem]">
              <span className="block">LendLoop</span>
              <span className="mt-3 block text-[0.62em] leading-[1.1] font-semibold text-ink-soft">
                Borrow what you need. <span className="text-forest">Lend what you don&rsquo;t.</span>
              </span>
            </h1>
            <p className="mt-6 max-w-[34rem] text-lg text-ink-soft">
              A shared board for the tools sitting in your neighbours&rsquo; sheds and cupboards. List a drill,
              borrow a ladder, and let LendLoop handle the reminders when something&rsquo;s due back.
            </p>
            <div className="mt-8 flex flex-wrap items-center gap-4">
              <PrimaryAuthAction />
              <a
                href="#how-it-works"
                className="rounded-full px-2 py-2 font-medium text-ink-soft underline decoration-line-strong underline-offset-4 transition-colors hover:text-ink hover:decoration-ink"
              >
                How it works
              </a>
            </div>
          </div>

          <PublicToolBoard />
        </section>

        <section id="how-it-works" aria-labelledby="how-heading" className="border-t border-line bg-card/60">
          <div className="mx-auto w-full max-w-6xl px-5 py-16 sm:px-8">
            <h2 id="how-heading" className="text-3xl font-semibold">
              How it works
            </h2>
            <ol className="mt-8 grid gap-8 md:grid-cols-3">
              {STEPS.map((step, i) => (
                <li key={step.title} className="border-t-2 border-ink pt-4">
                  <span className="label-mono text-tag-ink">{String(i + 1).padStart(2, "0")}</span>
                  <h3 className="mt-2 text-xl font-semibold">{step.title}</h3>
                  <p className="mt-2 text-ink-soft">{step.body}</p>
                </li>
              ))}
            </ol>
          </div>
        </section>
      </main>

      <footer className="border-t border-line">
        <div className="mx-auto flex w-full max-w-6xl flex-col gap-2 px-5 py-8 text-sm text-muted sm:flex-row sm:items-center sm:justify-between sm:px-8">
          <p>LendLoop · Borrow what you need. Lend what you don&rsquo;t.</p>
          <p>Built with Next.js, Convex, Clerk and n8n.</p>
        </div>
      </footer>
    </>
  );
}
