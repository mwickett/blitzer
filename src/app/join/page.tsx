import { auth } from "@clerk/nextjs/server";
import { SignInButton } from "@clerk/nextjs";
import { Button } from "@/components/ui/button";
import { JoinByCodeForm } from "./JoinByCodeForm";

export default async function JoinPage() {
  const { userId } = await auth();
  return (
    <div className="mx-auto w-full max-w-[420px] px-4 pt-8 pb-10">
      <p className="eyebrow">Pickup game</p>
      <h1 className="mt-1 font-display text-[28px] font-bold leading-tight text-brandAccent">
        Join a pickup game
      </h1>
      <p className="mt-2 text-sm leading-relaxed text-textBody">
        {userId
          ? "Type the six characters on the host\u2019s screen."
          : "Sign in to Blitzer, then enter the host\u2019s lobby code."}
      </p>
      <div className="mt-5">
        {userId ? (
          <JoinByCodeForm />
        ) : (
          <SignInButton forceRedirectUrl="/join">
            <Button className="h-[52px] w-full text-base">
              Sign in to join
            </Button>
          </SignInButton>
        )}
      </div>
    </div>
  );
}
