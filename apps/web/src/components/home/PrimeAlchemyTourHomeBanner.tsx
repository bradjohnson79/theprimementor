const TOUR_URL = "https://www.wowtours.de";

export default function PrimeAlchemyTourHomeBanner() {
  return (
    <section aria-label="Thailand and Cambodia Prime Alchemy Tour" className="relative px-4 pb-2 pt-6 sm:px-6">
      <div className="mx-auto max-w-6xl">
        <a
          href={TOUR_URL}
          target="_blank"
          rel="noopener noreferrer"
          className="block overflow-hidden rounded-[1.5rem] border border-amber-200/30 shadow-[0_0_0_1px_rgba(212,175,55,0.16),0_24px_70px_rgba(0,0,0,0.35)] transition hover:border-amber-200/50"
        >
          <img
            src="/images/prime-alchemy-tour-banner.png"
            alt="Thailand and Cambodia Prime Alchemy Tour. An initiatory journey into sacred wisdom and inner cultivation, hosted by Brad Johnson. October 31 to November 7, 2027. Visit wowtours.de."
            width={1920}
            height={1080}
            className="h-auto w-full"
            decoding="async"
          />
        </a>
      </div>
    </section>
  );
}
