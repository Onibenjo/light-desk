# Getting a YouTube API key

Lightdesk reads YouTube viewer counts, views and likes with a YouTube Data API key. The key is free. It needs a Google account but no card and no billing. It takes about five minutes.

## 1. Make a Google Cloud project

1. Sign in at <https://console.cloud.google.com/> with the church's Google account, not a personal one. That way the key stays with the church.
2. Accept the terms if asked.
3. Open the project picker at the top left and choose **New project**.
4. Name it something like `lightdesk`. Leave the organisation as "No organisation" unless the church has one, then choose **Create**.
5. Make sure the new project is selected in the picker.

## 2. Turn on the YouTube Data API v3

1. Go to **APIs & Services → Library**, or open <https://console.cloud.google.com/apis/library/youtube.googleapis.com>.
2. Search for **YouTube Data API v3** and open it.
3. Choose **Enable**.

## 3. Create the key

1. Go to **APIs & Services → Credentials**.
2. Choose **Create credentials → API key**. Google shows the new key, a long string that starts with `AIza`.
3. Choose **Edit API key**, or open the key from the list, and restrict it:
   - Under **API restrictions**, choose **Restrict key** and tick only **YouTube Data API v3**. If someone ever copies the key, they can't use it for anything else on the account.
   - Leave **Application restrictions** at **None**. Lightdesk calls YouTube from the server, so a website restriction would block it, and an IP-address restriction only works if the server has a fixed IP.
4. Choose **Save**.

You don't need OAuth, a consent screen or a service account. Lightdesk only reads public figures.

## 4. Give the key to Lightdesk

Set the key as `YOUTUBE_API_KEY` wherever the server's environment lives:

- **Coolify / Docker:** open the app's environment variables, add `YOUTUBE_API_KEY`, then redeploy.
- **Vercel:** go to Project → Settings → Environment Variables, add `YOUTUBE_API_KEY` for Production, then redeploy.
- **Locally:** add `YOUTUBE_API_KEY=AIza…` to `.env.local`.

Treat it like a password. Never commit it to git or post it in a chat.

## 5. Check it

While the channel is live, run:

```bash
YOUTUBE_API_KEY=AIza… npm run youtube:probe -- @CitizensofLightChurch
```

The probe should print the channel's title and list the live stream as `live`. If the stream shows as `none` while it is plainly on air, Lightdesk can't see streams start on that channel. Report it, because detection would have to change.

Then an admin opens **Attendance** in Lightdesk and enters the branch's channel, as a link or an @handle.

## Limits

- The free allowance is 10,000 units a day per project. It resets at midnight Pacific time, which is 8 or 9 a.m. in Lagos.
- Each branch with a channel uses about 600–900 units a day, so one key serves roughly ten branches. For more, make a second project with its own key for another deploy.
- If the allowance runs out, Lightdesk pauses YouTube counts and says so on the Attendance page until the reset. Mixlr counts carry on.
- Watch time and new subscribers aren't in this API. They need the channel owner's sign-in through the YouTube Analytics API, so they are typed in from YouTube Studio after the service.
