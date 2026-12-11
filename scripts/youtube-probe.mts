/**
 * Look at a YouTube channel the way the attendance poller will.
 *
 *   YOUTUBE_API_KEY=... npm run youtube:probe -- @CitizensofLightChurch
 *
 * Prints the channel, then its five newest videos as
 * `id  live|none  viewers  title`. Costs three quota units.
 */
import { cleanYouTubeChannel, fetchLatestVideos, fetchYouTubeChannel, type YouTubeResult } from "../src/lib/youtube.ts";

function fail(reason: string): never {
  console.error(reason);
  process.exit(1);
}

function need<T>(result: YouTubeResult<T>): T {
  if (result.kind === "ok") return result.value;
  return fail(result.kind === "unreachable" ? result.reason : result.kind === "quota" ? "YouTube's daily allowance is used up — counts resume after midnight Pacific time" : "No such channel");
}

const ref = cleanYouTubeChannel(process.argv[2] ?? "");
if (!ref) fail("Usage: npm run youtube:probe -- <@handle | youtube.com/@handle | channel id>");

const channel = need(await fetchYouTubeChannel(ref));
console.log(`${channel.title}  uploads: ${channel.uploads}`);
for (const v of need(await fetchLatestVideos(channel.uploads))) {
  console.log(`${v.id}  ${v.live ? "live" : "none"}  ${v.viewers ?? "-"}  ${v.title}`);
}
