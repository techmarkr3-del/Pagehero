# Sign in with Google

The button on the sign-in page appears once the server has a Google client ID and secret. Until then the page looks as it did before.

## Set it up

1. Open [Google Cloud Console](https://console.cloud.google.com/auth/clients) and create a project, for example "Page Hero".
2. Set up the consent screen when asked: app name, support email, and **External** as the audience. The app asks only for the basic `openid`, `email` and `profile` scopes.
3. Create an OAuth client of type **Web application**.
4. Under **Authorized redirect URIs**, add your site's address followed by `/api/auth/google/callback`, exactly:
   - Live: `https://pagehero-production.up.railway.app/api/auth/google/callback`
   - Local: `http://localhost:5173/api/auth/google/callback`
5. Copy the client ID and client secret into the server's variables as `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET`, then redeploy.
6. Under **Audience**, publish the app. While it is in testing, only the test users you list can sign in.

If the site moves to another domain, set `APP_URL` and add the new redirect URI.

## How accounts are matched

| Who signs in | What happens |
|---|---|
| Has an account with the same email | Signs in, and the Google account is linked. Their password keeps working. |
| Has an account but never verified its email | Signs in. The old password and open sessions are removed, because nobody had proved the email was theirs. "Forgot your password?" sets a new one. |
| Was invited to a team | Joins that team. |
| Is new | Confirms their name and business name, then gets a trial workspace. |
| Is disabled, or their workspace is suspended | Refused, as with a password. |

The Super Admin console does not use Google sign-in.
