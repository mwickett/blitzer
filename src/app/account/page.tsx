import type { Metadata } from "next";
import { requireSignedIn } from "@/server/pageAuth";
import DeleteAccountForm from "./DeleteAccountForm";

export const metadata: Metadata = { title: "Delete account — Blitzer" };

export default async function AccountPage() {
  await requireSignedIn();

  return (
    <div className="mx-auto w-full max-w-xl px-4 pt-6 pb-8">
      <p className="eyebrow">Account</p>
      <h1 className="mt-1.5 font-display text-[28px] font-bold leading-tight text-brandAccent">
        Delete your account
      </h1>
      <div className="mt-3 space-y-3 text-sm leading-relaxed text-textBody">
        <p>
          Deleting removes your login. You won&apos;t be able to sign in again,
          and nobody can add you to new games.
        </p>
        <p>
          Your scores in past games stay, because the people you played with
          still need their games to add up. Your email is removed either way.
        </p>
      </div>
      <DeleteAccountForm />
    </div>
  );
}
