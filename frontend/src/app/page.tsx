import { ButtonLink } from "@/components/ui/button";

const steps = [
  { title: "Browse", text: "Search and filter services by category and price." },
  { title: "Pick a slot", text: "See live availability and choose a time that suits you." },
  { title: "Track it", text: "Follow your booking from pending to completed, or cancel if plans change." },
];

export default function HomePage() {
  return (
    <div className="py-8 sm:py-16">
      <section className="mx-auto max-w-3xl text-center">
        <p className="text-sm font-semibold text-brand-600">Service booking made simple</p>
        <h1 className="mt-3 text-4xl font-semibold tracking-tight text-slate-900 sm:text-5xl">
          Book trusted home &amp; professional services
        </h1>
        <p className="mt-5 text-lg text-slate-600">
          Cleaning, repairs, wellness and more. Pick a service, choose an available time slot and manage every
          booking in one place.
        </p>
        <div className="mt-8 flex flex-wrap justify-center gap-3">
          <ButtonLink href="/services">Browse services</ButtonLink>
          <ButtonLink href="/register" variant="secondary">
            Create an account
          </ButtonLink>
        </div>
      </section>

      <section className="mx-auto mt-16 grid max-w-4xl gap-4 sm:grid-cols-3">
        {steps.map((s, i) => (
          <div key={s.title} className="rounded-xl border border-slate-200 bg-white p-5">
            <span className="grid size-8 place-items-center rounded-full bg-brand-50 text-sm font-semibold text-brand-700">
              {i + 1}
            </span>
            <h2 className="mt-3 font-medium text-slate-900">{s.title}</h2>
            <p className="mt-1 text-sm text-slate-600">{s.text}</p>
          </div>
        ))}
      </section>
    </div>
  );
}
