import { pageMetadata, SITE_URL } from "@/lib/siteMetadata";
import Link from "next/link";
import { Prose, GuidePageHeader } from "@/components/marketing/Prose";
import { CopyableUrl } from "@/components/marketing/CopyableUrl";

export const metadata = pageMetadata({
  title: "Play with Claude or ChatGPT — Blitzer guide",
  description:
    "Connect Blitzer to Claude or ChatGPT, then keep score out loud: start a game, call out each round, and ask who's winning.",
  path: "/guide/play-with-claude-and-chatgpt",
});

const CONNECTOR_URL = `${SITE_URL}/mcp`;

/** Things to say, grouped the way a game night goes. */
const SAYINGS = [
  {
    title: "Start a game",
    lines: [
      "Start a Blitzer game with Dana and Priya.",
      "Add Grandpa as a guest, and let's play to 100.",
    ],
  },
  {
    title: "Score a round",
    lines: [
      "Dana blitzed and played 14. Mike had 2 left and played 21. Priya had 1 left and played 11.",
      "Round 3 was wrong. Priya played 13, not 11.",
    ],
  },
  {
    title: "Check the game",
    lines: ["Who's winning?", "What does Mike need to catch Dana?"],
  },
  {
    title: "Talk about how you play",
    lines: [
      "How have I been playing lately?",
      "How do I do against Dana?",
      "Who's hot in our Circle right now?",
    ],
  },
  {
    title: "Badges, stories and your year",
    lines: [
      "Which badge am I closest to?",
      "Tell me the story of last night's game.",
      "How was my Year in Blitz?",
    ],
  },
];

export default function PlayWithClaudeAndChatGPT() {
  return (
    <>
      <GuidePageHeader
        title="Play with Claude or ChatGPT"
        intro="Connect Blitzer to your AI assistant and keep score by talking to it. Call out the numbers after each round, ask who's winning, and hear how the night went, without passing a phone around."
      />

      <Prose>
        <h2>What you can say</h2>
        <p>
          Once it is connected, you just talk to your assistant normally. It
          knows your Circles and the people in them, so first names are enough.
          A few examples:
        </p>
      </Prose>

      <div className="mb-4 grid gap-3 sm:grid-cols-2">
        {SAYINGS.map((group) => (
          <section
            key={group.title}
            className="rounded-xl border-[1.5px] border-borderWarm bg-surfaceRaised p-4"
          >
            <h3 className="font-display text-base font-bold tracking-[-0.018em] text-brandAccent">
              {group.title}
            </h3>
            <ul className="mt-2 space-y-1.5 text-sm leading-relaxed text-textBody">
              {group.lines.map((line) => (
                <li key={line}>“{line}”</li>
              ))}
            </ul>
          </section>
        ))}
      </div>

      <Prose>
        <p>
          Before it saves a round, your assistant reads the scores back and
          waits for a yes, so a misheard number gets caught at the table. Just
          like in the app, one person keeps score for everyone.
        </p>

        <h2 id="claude">Connect Claude</h2>
        <p>
          This works on every Claude plan, including the free one. Set it up
          once on the web or in the desktop app, and it is ready in the Claude
          app on your phone too.
        </p>
        <ol>
          <li>
            Open <a href="https://claude.ai">claude.ai</a> and go to{" "}
            <strong>Customize</strong>, then <strong>Connectors</strong>.
          </li>
          <li>
            Choose <strong>Add</strong>, then{" "}
            <strong>Add custom connector</strong>.
          </li>
          <li>Paste this address and continue:</li>
        </ol>
        <CopyableUrl url={CONNECTOR_URL} />
        <ol start={4}>
          <li>
            Leave the sign-in method as it is and choose <strong>Add</strong>.
          </li>
          <li>
            When Claude asks you to connect, sign in to Blitzer with the
            account you already use. That is how Claude knows which games are
            yours.
          </li>
        </ol>
        <p>
          To use it in a chat, tap <strong>+</strong>, open{" "}
          <strong>Connectors</strong> and make sure Blitzer is switched on. In
          the Claude app you can use voice mode and simply talk.
        </p>
        <p>
          On the free plan you can add one custom connector. If you already
          have one, you will need to remove it first or upgrade.
        </p>

        <h2 id="chatgpt">Connect ChatGPT</h2>
        <p>
          ChatGPT can connect too, on its paid plans, and you set it up from{" "}
          <a href="https://chatgpt.com">chatgpt.com</a> in a browser on a
          computer. OpenAI moves these menus around fairly often, so the names
          on your screen may be a little different.
        </p>
        <ol>
          <li>
            Open <strong>Settings</strong>, then <strong>Apps</strong>, then{" "}
            <strong>Advanced settings</strong>, and turn on{" "}
            <strong>Developer mode</strong>.
          </li>
          <li>
            Choose <strong>Create app</strong>. Name it Blitzer and paste this
            address:
          </li>
        </ol>
        <CopyableUrl url={CONNECTOR_URL} />
        <ol start={3}>
          <li>
            For authentication pick <strong>OAuth</strong>, accept the notice,
            and create it.
          </li>
          <li>Sign in to Blitzer when ChatGPT asks.</li>
        </ol>
        <p>
          To use it, start a chat, tap <strong>+</strong> and pick Blitzer.
          ChatGPT asks you to confirm before it saves anything.
        </p>
        <p>
          OpenAI only lets some plans make changes through a connected app. If
          ChatGPT can tell you your stats but will not record a round, that is
          the reason, and Claude is the easier way to keep score by voice.
        </p>

        <h2>What your assistant can and cannot do</h2>
        <p>
          It acts as you. It sees the same games you see in Blitzer, and it
          can start a Circle game, record a round, and fix a round. It cannot
          delete games, change who is in your Circles, or see anyone
          else&apos;s account.
        </p>
        <p>
          What you say to Claude or ChatGPT is handled by that company under
          its own privacy terms. To disconnect, remove Blitzer from the
          assistant&apos;s connector or app settings. Your games stay in
          Blitzer either way.
        </p>

        <h2>Good to know</h2>
        <ul>
          <li>
            New games started by voice are{" "}
            <Link href="/guide/circles-and-pickup-games">Circle games</Link>.
            A pickup game needs everyone to join on their own phone, but once
            it has started you can score it by voice.
          </li>
          <li>
            Every round needs someone who blitzed. If nobody did, your
            assistant will say so rather than save it.
          </li>
          <li>
            Game stories are still rolling out, so your assistant may not be
            able to tell one yet.
          </li>
        </ul>
      </Prose>
    </>
  );
}
