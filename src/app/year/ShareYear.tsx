"use client";

import { useEffect, useState } from "react";
import { Check, Download, Share2 } from "lucide-react";
import { usePostHog } from "posthog-js/react";
import { SITE_URL } from "@/lib/siteMetadata";

type Method = "image" | "download";

interface Picture {
  file: File;
  url: string;
  /** Whether this device can hand the picture to its share sheet. */
  canShare: boolean;
}

/**
 * Shares a year as a picture: through the share sheet where the device can
 * share files, otherwise as a download. The share sheet only opens within a
 * moment of the tap, too soon to wait for the picture to be drawn, so it
 * loads with the page and doubles as the preview.
 */
export default function ShareYear({
  picturePath,
  fileName,
  shareText,
  label,
  alt,
  scope,
  year,
}: {
  picturePath: string;
  fileName: string;
  /** Sent with the picture, ahead of Blitzer's address. */
  shareText: string;
  label: string;
  alt: string;
  scope: "player" | "circle";
  year: number;
}) {
  const posthog = usePostHog();
  const [picture, setPicture] = useState<Picture | null>(null);
  const [state, setState] = useState<
    "loading" | "ready" | "done" | "failed" | "unavailable"
  >("loading");

  useEffect(() => {
    let active = true;
    let url: string | null = null;
    fetch(picturePath)
      .then((response) => {
        if (!response.ok) throw new Error(`Picture: ${response.status}`);
        return response.blob();
      })
      .then((blob) => {
        if (!active) return;
        const file = new File([blob], fileName, { type: "image/png" });
        url = URL.createObjectURL(blob);
        setPicture({
          file,
          url,
          canShare:
            typeof navigator.share === "function" &&
            !!navigator.canShare?.({ files: [file] }),
        });
        setState("ready");
      })
      .catch(() => {
        if (active) setState("unavailable");
      });
    return () => {
      active = false;
      if (url) URL.revokeObjectURL(url);
    };
  }, [picturePath, fileName]);

  const share = async () => {
    if (!picture) return;
    let method: Method;
    try {
      if (picture.canShare) {
        method = "image";
        await navigator.share({
          files: [picture.file],
          text: `${shareText} ${SITE_URL}`,
        });
      } else {
        method = "download";
        const link = document.createElement("a");
        link.href = picture.url;
        link.download = fileName;
        link.click();
      }
    } catch (error) {
      // Closing the share sheet is not a failure worth reporting.
      if (error instanceof DOMException && error.name === "AbortError") return;
      setState("failed");
      return;
    }
    setState("done");
    try {
      posthog.capture("year_in_blitz_shared", { scope, year, method });
    } catch {
      // Optional analytics must not undo a completed share.
    }
  };

  const Icon =
    state === "done" ? Check : picture && !picture.canShare ? Download : Share2;
  const buttonLabel =
    state === "done"
      ? picture?.canShare
        ? "Shared"
        : "Saved"
      : picture && !picture.canShare
        ? "Save the picture"
        : label;

  return (
    <div className="flex flex-col items-center gap-3 rounded-xl border-[1.5px] border-borderWarm bg-surfaceRaised p-5 text-center">
      {picture ? (
        // eslint-disable-next-line @next/next/no-img-element -- local object URL of the drawn picture
        <img
          src={picture.url}
          alt={alt}
          width={216}
          height={270}
          className="h-[270px] w-[216px] rounded-lg shadow-sm"
        />
      ) : (
        <div
          aria-hidden="true"
          className="h-[270px] w-[216px] rounded-lg bg-surfaceSubtle motion-safe:animate-pulse"
        />
      )}
      <button
        type="button"
        onClick={share}
        disabled={!picture}
        className="inline-flex cursor-pointer items-center gap-2 rounded-lg bg-brandAccent px-4 py-2.5 text-sm font-bold text-brand press hover:bg-brandAccent/90 disabled:cursor-default disabled:opacity-60"
      >
        <Icon className="h-4 w-4" aria-hidden />
        {buttonLabel}
      </button>
      <p role="status" className="max-w-xs text-xs text-muted-foreground">
        {state === "loading"
          ? "Drawing your picture…"
          : state === "unavailable"
            ? "Couldn't draw the picture. Reload the page to try again."
            : state === "failed"
              ? "Couldn't share. Try again in a moment."
              : "A picture, not a link: nobody can open your games from it."}
      </p>
    </div>
  );
}
