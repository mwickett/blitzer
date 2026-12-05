import Link from "next/link";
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
      <p className="text-xs font-semibold uppercase tracking-[0.12em] text-textMuted">
        Year in Blitz
      </p>
      <h1 className="mt-1 text-balance font-display text-3xl font-bold text-brandAccent">
        {title}
      </h1>
      <p className="mt-1 text-sm text-muted-foreground">{intro}</p>
    </header>
  );
}

/** The year's headline numbers, two to a row on a phone. */
export function NumberTiles({
  items,
}: {
  items: { value: string; label: string; caption?: string }[];
}) {
  return (
    <dl className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-4">
      {items.map((item) => (
        <div
          key={item.label}
          className="rounded-xl border-[1.5px] border-borderWarm bg-surfaceRaised p-4"
        >
          <dt className="text-xs font-semibold text-textMuted">{item.label}</dt>
          <dd className="mt-1 font-display text-4xl font-bold leading-none tracking-[-0.02em] text-brandAccent">
            {item.value}
          </dd>
          {item.caption ? (
            <dd className="mt-1.5 text-xs text-textBody">{item.caption}</dd>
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
      <span className="block text-xs font-semibold text-textMuted">{title}</span>
      <span className="mt-1 block truncate font-display text-2xl font-bold text-brandAccent">
        {value}
      </span>
      <span className="mt-0.5 block text-sm text-textBody">{detail}</span>
    </>
  );
  const frame =
    "block h-full rounded-xl border-[1.5px] border-borderWarm bg-surfaceRaised p-4";
  return (
    <li>
      {href ? (
        <Link href={href} className={`${frame} press hover:bg-surfaceSubtle`}>
          {body}
        </Link>
      ) : (
        <div className={frame}>{body}</div>
      )}
    </li>
  );
}

export function Highlights({ children }: { children: React.ReactNode }) {
  return <ul className="mt-3 grid gap-3 sm:grid-cols-2">{children}</ul>;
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
      <h2 className="font-display text-xl font-bold text-brandAccent">{title}</h2>
      {intro ? <p className="text-sm text-muted-foreground">{intro}</p> : null}
      <div className="mt-3">{children}</div>
    </section>
  );
}

export function MomentList({ moments }: { moments: YearMoment[] }) {
  return (
    <ul className="grid gap-2 sm:grid-cols-2">
      {moments.map((moment) => (
        <li
          key={moment.kind}
          className="flex items-baseline gap-3 rounded-lg bg-surfaceSubtle p-3"
        >
          <span className="min-w-8 shrink-0 text-right font-display text-2xl font-bold tabular-nums text-brandAccent">
            {integer.format(moment.count)}
          </span>
          <span>
            <span className="block text-sm font-semibold text-brandAccent">
              {moment.label}
            </span>
            <span className="block text-xs text-textBody">
              {YEAR_MOMENT_BLURBS[moment.kind]}
            </span>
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
      className="font-medium text-primary underline-offset-4 hover:underline"
    >
      {children}
    </Link>
  );
}
