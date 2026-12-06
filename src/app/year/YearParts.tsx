import Link from "next/link";
import { ChevronRight } from "lucide-react";
import { MomentIcon } from "@/components/MomentIcon";
import { YEAR_MOMENT_BLURBS, type YearMoment } from "@/lib/scoring/yearInBlitz";

export const integer = new Intl.NumberFormat("en-US");

export function plural(count: number, one: string, many = `${one}s`): string {
  return `${integer.format(count)} ${count === 1 ? one : many}`;
}

/** "Mike's" or "The Wicketts'". */
export function possessive(name: string): string {
  return /s$/i.test(name) ? `${name}'` : `${name}'s`;
}

/** A round score with its sign, using a true minus for negatives. */
export function signed(value: number): string {
  return value > 0 ? `+${value}` : value < 0 ? `−${Math.abs(value)}` : "0";
}

export function YearHeader({
  title,
  intro,
}: {
  title: string;
  intro: React.ReactNode;
}) {
  return (
    <header>
      <p className="eyebrow">Year in Blitz</p>
      <h1 className="mt-1.5 text-balance font-display text-[32px] font-bold leading-[1.05] text-brandAccent">
        {title}
      </h1>
      <p className="mt-2 text-sm leading-relaxed text-textBody">{intro}</p>
    </header>
  );
}

/** The year's headline numbers: one card, two to a row on a phone. */
export function NumberTiles({
  items,
}: {
  items: { value: string; label: string; caption?: string }[];
}) {
  return (
    <dl className="mt-5 grid grid-cols-2 overflow-hidden rounded-2xl border-[1.5px] border-borderWarm bg-white sm:grid-cols-4">
      {items.map((item, index) => (
        <div
          key={item.label}
          className={[
            "p-4",
            index % 2 === 1
              ? "border-l border-borderSoft"
              : "sm:border-l sm:border-borderSoft",
            index >= 2 ? "border-t border-borderSoft sm:border-t-0" : "",
            index === 0 ? "sm:border-l-0" : "",
          ].join(" ")}
        >
          <dt className="eyebrow">{item.label}</dt>
          <dd className="figure mt-2 text-[40px] tracking-[-0.02em] text-brandAccent">
            {item.value}
          </dd>
          {item.caption ? (
            <dd className="mt-1.5 text-xs text-textMuted">{item.caption}</dd>
          ) : null}
        </div>
      ))}
    </dl>
  );
}

/** One of the year's stories: a record, a rival, a streak. */
export function Highlight({
  title,
  value,
  detail,
  href,
}: {
  title: string;
  value: string;
  detail: string;
  /** The game it happened in, when there is one. */
  href?: string;
}) {
  const body = (
    <>
      <span className="min-w-0 flex-1">
        <span className="eyebrow block">{title}</span>
        <span className="mt-1.5 block truncate font-display text-[22px] font-bold leading-tight text-brandAccent">
          {value}
        </span>
        <span className="mt-0.5 block text-sm leading-snug text-textBody">
          {detail}
        </span>
      </span>
      {href ? (
        <ChevronRight
          className="h-4 w-4 shrink-0 text-[#c9b594]"
          aria-hidden="true"
        />
      ) : null}
    </>
  );
  const frame = "flex h-full items-center gap-3 px-4 py-3.5";
  return (
    <li className="border-t border-borderSoft first:border-t-0">
      {href ? (
        <Link
          href={href}
          className={`${frame} active:bg-well hover:bg-surfaceSubtle`}
        >
          {body}
        </Link>
      ) : (
        <div className={frame}>{body}</div>
      )}
    </li>
  );
}

export function Highlights({ children }: { children: React.ReactNode }) {
  return (
    <ul className="mt-3 overflow-hidden rounded-2xl border-[1.5px] border-borderWarm bg-white">
      {children}
    </ul>
  );
}

export function Section({
  title,
  intro,
  children,
}: {
  title: string;
  intro?: string;
  children: React.ReactNode;
}) {
  return (
    <section className="mt-8" aria-label={title}>
      <h2 className="font-display text-xl font-bold text-brandAccent">
        {title}
      </h2>
      {intro ? <p className="mt-0.5 text-sm text-textMuted">{intro}</p> : null}
      <div className="mt-3">{children}</div>
    </section>
  );
}

const MOMENT_ICONS: Record<YearMoment["kind"], string> = {
  tornado: "🌪️",
  u_turn: "↩️",
  short_fuse: "🧨",
  bounce_back: "🔄",
  shortcoming: "🕳️",
};

export function MomentList({ moments }: { moments: YearMoment[] }) {
  return (
    <ul className="overflow-hidden rounded-2xl border-[1.5px] border-borderWarm bg-white">
      {moments.map((moment) => (
        <li
          key={moment.kind}
          className="flex items-center gap-3 border-t border-borderSoft px-4 py-3 first:border-t-0"
        >
          <MomentIcon icon={MOMENT_ICONS[moment.kind]} />
          <span className="min-w-0 flex-1">
            <span className="block text-sm font-semibold text-brandAccent">
              {moment.label}
            </span>
            <span className="block text-xs leading-snug text-textMuted">
              {YEAR_MOMENT_BLURBS[moment.kind]}
            </span>
          </span>
          <span className="figure shrink-0 text-[26px] text-brandAccent">
            {integer.format(moment.count)}
          </span>
        </li>
      ))}
    </ul>
  );
}

export function TextLink({
  href,
  children,
}: {
  href: string;
  children: React.ReactNode;
}) {
  return (
    <Link
      href={href}
      className="font-semibold text-brandAccent underline decoration-borderWarm decoration-2 underline-offset-4"
    >
      {children}
    </Link>
  );
}
