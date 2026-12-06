"use client";

import { useClerk } from "@clerk/nextjs";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { deleteMyAccount } from "@/server/mutations/account";

export default function DeleteAccountForm() {
  const { signOut } = useClerk();
  const [anonymize, setAnonymize] = useState(false);
  const [confirmed, setConfirmed] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function onSubmit(event: React.FormEvent) {
    event.preventDefault();
    setPending(true);
    setError(null);
    const result = await deleteMyAccount({ anonymize }).catch(() => ({
      ok: false as const,
      message: "We couldn't delete your account. Please try again.",
    }));
    if (!result.ok) {
      setError(result.message);
      setPending(false);
      return;
    }
    // The login is already gone; this clears the browser's session.
    await signOut({ redirectUrl: "/" });
  }

  return (
    <form onSubmit={onSubmit} className="mt-6">
      <div className="overflow-hidden rounded-2xl border-[1.5px] border-borderWarm bg-white">
        <label className="flex items-start gap-3 px-4 py-3.5 text-sm text-brandAccent">
          <input
            type="checkbox"
            className="mt-0.5 h-5 w-5 shrink-0 accent-[#290806]"
            checked={anonymize}
            onChange={(event) => setAnonymize(event.target.checked)}
          />
          <span>
            Also remove my name and photo. Past games will show me as
            &ldquo;Former player&rdquo;.
          </span>
        </label>
        <label className="flex items-start gap-3 border-t border-borderSoft px-4 py-3.5 text-sm text-brandAccent">
          <input
            type="checkbox"
            className="mt-0.5 h-5 w-5 shrink-0 accent-[#290806]"
            checked={confirmed}
            onChange={(event) => setConfirmed(event.target.checked)}
          />
          <span>I understand this can&apos;t be undone.</span>
        </label>
      </div>
      {error && (
        <p role="alert" className="mt-4 text-sm font-semibold text-loss">
          {error}
        </p>
      )}
      <Button
        type="submit"
        variant="destructive"
        className="mt-5 w-full sm:w-auto"
        disabled={!confirmed || pending}
      >
        {pending ? "Deleting…" : "Delete my account"}
      </Button>
    </form>
  );
}
