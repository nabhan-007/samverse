import authHero from "../assets/auth-hero.jpg";

export default function AuthLayout({
  title,
  subtitle,
  headline,
  subheadline,
  children,
}) {
  return (
    <section className="grid flex-1 lg:grid-cols-2">
      <div className="relative hidden overflow-hidden bg-[#0a0a0c] lg:block">
        <img
          src={authHero}
          alt=""
          fetchPriority="high"
          className="absolute inset-0 h-full w-full object-cover object-center"
        />
        <div
          className="absolute inset-0 bg-[linear-gradient(180deg,rgba(4,6,11,0.55)_0%,rgba(4,6,11,0.32)_45%,rgba(4,6,11,0.72)_100%)]"
          aria-hidden="true"
        />
        <div className="relative flex h-full flex-col justify-center px-12 xl:px-20">
          <h2 className="max-w-[15ch] whitespace-pre-line text-4xl font-bold leading-[1.1] tracking-tight text-white drop-shadow-[0_2px_16px_rgba(0,0,0,0.35)] xl:text-5xl">
            {headline || "Welcome back\nto Samverse"}
          </h2>
          {subheadline && (
            <p className="mt-4 max-w-md text-base leading-relaxed text-white/85 xl:text-lg">
              {subheadline}
            </p>
          )}
        </div>
      </div>

      <div className="flex items-center justify-center bg-[#f5faff] px-4 py-8 sm:px-6 sm:py-12 lg:px-10 lg:py-16">
        <div className="w-full max-w-[520px] rounded-3xl border border-slate-200/80 bg-white px-5 py-8 shadow-[0_12px_40px_rgba(15,23,42,0.06)] sm:px-10 sm:py-10">
          <h1 className="text-center text-[28px] font-bold tracking-tight text-slate-900 sm:text-[32px]">
            {title}
          </h1>
          {subtitle && (
            <p className="mt-2 text-center text-[15px] leading-relaxed text-slate-500">
              {subtitle}
            </p>
          )}
          {children}
        </div>
      </div>
    </section>
  );
}
