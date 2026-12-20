# Going live with Meta

This is the path from the built-in simulator (`META_MODE=mock`) to real Facebook Pages (`META_MODE=graph`).
It was checked against Meta's developer docs in December 2026 (Graph API v26.0). Meta changes these screens often, so if a label below doesn't match, look for the nearest equivalent.

Steps marked **(you)** need your own Facebook account or business documents. Everything else is already handled by Page Hero.

## 0. Before you start

You need all of these before App Review will accept a submission:

- **Page Hero deployed on HTTPS** at your own domain, for example `https://app.yourdomain.com`. Meta's reviewers log in to it, so it must be reachable.
- **Public pages** on that domain: Privacy Policy and Terms of Service (Page Hero serves `/privacy` and `/terms`; review their wording), plus data deletion instructions. Page Hero has no deletion page yet, so add a "How to delete your data" section to `/privacy` and use that URL.
- **An app icon**, 1024 × 1024 px.
- **A Meta Business portfolio** (business.facebook.com) for your company, with your legal name, address, phone and website filled in.
- **A Facebook Page you admin**, to test with and to use in the screencasts.

## 1. Create the Meta app (you)

1. Go to developers.facebook.com → **My Apps** → **Create app**.
2. Pick the use case **Engage with customers on Messenger from Meta**. Connect your Business portfolio when asked.
3. In the use case, check the permissions. Meta adds these by default: `business_management`, `pages_manage_metadata`, `pages_messaging`, `pages_show_list`, `public_profile`. **Add** `pages_utility_messaging` and `pages_read_engagement`.
4. Add the **Facebook Login for Business** product.

## 2. App settings (you)

**App settings → Basic:**
- App domain: `yourdomain.com`
- Privacy Policy URL, Terms of Service URL, User data deletion URL, app icon, category (Business and pages).
- Copy the **App ID** and **App Secret** into `FB_APP_ID` and `FB_APP_SECRET`.

**Facebook Login for Business → Settings:**
- Valid OAuth Redirect URI: `https://YOUR_DOMAIN/api/pages/callback`
- Keep "Use Strict Mode for redirect URIs" on.

**Facebook Login for Business → Configurations → Create configuration:**
- Login variation: General. Access token: **User access token**. Assets: Pages.
- Permissions: the seven listed in step 1.3.
- Copy the **Configuration ID** into `FB_LOGIN_CONFIG_ID`. When it is set, Page Hero sends `config_id` in the login dialog instead of the `FB_SCOPES` list, which is what Meta recommends for Facebook Login for Business.

**Advanced → Security:** you can turn on **Require App Secret**. Page Hero sends `appsecret_proof` on every Page and user call.

## 3. Webhooks (you)

In the Messenger use case → **Configure webhooks**:
- Callback URL: `https://YOUR_DOMAIN/api/webhooks/meta`
- Verify token: the value of `FB_WEBHOOK_VERIFY_TOKEN` (make it a long random string).
- Subscribe to the Page fields `messages`, `messaging_postbacks`, `message_reads`, `message_deliveries`, `message_echoes`, `message_reactions` (customer reactions in Chats) and `message_template_status_update`.
- If a connected Page shows "No fields subscribed" under **Generate access tokens**, click **Add Subscriptions** next to it and tick those fields.

Page Hero also subscribes each Page to those fields itself (`POST /{page-id}/subscribed_apps`) when a customer connects it.

## 4. Test in Development mode

While the app is in Development mode, people with a role on the app (admin, developer, tester) can use every permission without App Review. Set the production env vars (step 7), connect your own Page in Page Hero, message the Page from another account, and check that the message shows up in the Inbox and that replies, Utility templates and a small campaign all work. Record the screencasts for step 6 during this run.

## 5. Business Verification (you)

Page Hero connects Pages owned by other businesses, so Meta needs your business verified before it grants Advanced Access.

1. business.facebook.com → **Settings → Security Center → Start verification** (Meta sometimes places it under **Business info**).
2. Enter your legal business name, address, phone and website exactly as they appear on your documents.
3. Upload a document that shows the legal name (business registration, tax certificate, or a utility bill in the company name), and confirm by email, phone or domain.
4. It usually takes a few days, sometimes a few weeks. If Meta asks for **Access Verification** (the tech provider check), complete it from the app dashboard as well.

The **Human Agent** feature (replying up to 7 days after the customer's last message) also needs Business Verification and its own App Review.

## 6. App Review (you)

App dashboard → **App Review → Requests → Request advanced access** for each of these:

| Permission or feature | What to tell the reviewer it is for |
|---|---|
| `pages_show_list` | List the Pages the user manages so they can pick which ones to connect. |
| `pages_manage_metadata` | Subscribe the connected Page to our webhooks so incoming messages reach the Inbox. |
| `pages_messaging` | Show conversations in the Inbox and let the business reply to customers. |
| `pages_utility_messaging` | Create, clone and send Utility templates (order, shipping, appointment and payment updates) to customers who messaged the Page. |
| `pages_read_engagement` | Read Page name, picture and metadata shown in Page Hero. Required by `business_management`. |
| `business_management` | Read the Pages that belong to the user's Business portfolio during login. |
| `public_profile` | Show the logged-in user's name. |
| Human Agent (feature) | Let a human agent reply after the 24-hour window, only when typed by a person. |

For each one Meta asks for a description and a screencast. Record one screencast at the start of each step, in English UI, with captions or a voice-over:

1. Log in to Page Hero, go to **Pages → Connect**, go through the Facebook login and pick a Page. (`pages_show_list`, `business_management`, `pages_manage_metadata`)
2. Send a message to the Page from another account, show it arriving in **Inbox**, reply from Page Hero, and show the reply in Messenger. (`pages_messaging`)
3. Open **Library**, clone a Utility template from Meta's library onto the Page, then send it to a customer from **Campaigns**, and show it in Messenger. (`pages_utility_messaging`)
4. In the Inbox, open a conversation older than 24 hours, tick the human agent confirmation and send a typed reply. (Human Agent)

Also fill in **Reviewer instructions**: the login URL, a test account email and password for Page Hero, and the steps above. Give the reviewer a test Facebook Page they can use, or tell them to use their own.

Review normally takes a few days to two weeks. If a permission is rejected, Meta says why; fix the screencast or description and resubmit just that one.

## 7. Production env

```
META_MODE=graph
FB_APP_ID=...
FB_APP_SECRET=...
FB_LOGIN_CONFIG_ID=...
FB_WEBHOOK_VERIFY_TOKEN=<long random string>
FB_GRAPH_API_VERSION=v26.0
SESSION_SECRET=<long random string>
TOKEN_ENCRYPTION_KEY=<32 random bytes, base64>
```

Then switch the app from **Development** to **Live** at the top of the app dashboard. Upgrade `FB_GRAPH_API_VERSION` deliberately: v26.0 is the newest (released July 2026). v24.0 still works until February 2028.

## Request formats, checked against Meta's docs (December 2026)

| Call | Status |
|---|---|
| Login dialog | Uses `config_id` when `FB_LOGIN_CONFIG_ID` is set, else `scope`. |
| Utility permission | Fixed: the scope is `pages_utility_messaging`. Meta's Utility Messages guide spells it `page_utility_messaging`, but the Permissions Reference and the Messenger use case both use `pages_`. If login ever fails with "Invalid Scopes", that line is the place to check. |
| Utility send | `POST /{page-id}/messages` with `messaging_type: UTILITY` and `message.template { name, language.code, components }`. Matches the guide's main example (some of its other snippets put `template` at the top level). |
| Clone from library | Fixed: `library_template_body_inputs` is now `[{ type: 'body', text }]`, as in Meta's example. Library URL buttons (`library_template_button_inputs`) are not sent yet. |
| Library search | Fixed: `GET /message_template_library?name_or_content=&language=` now uses a Page token from the workspace, as the guide's prerequisites say, and falls back to the app token when no Page is connected. |
| Create custom template | `components` with `BODY` and `example.body_text: [[...]]`. Matches the positional example. |
| Template status webhook | Meta's Messenger docs don't show this payload. Page Hero reads `value.message_template_id`, `value.event` (or `value.status`) and `value.reason`, the WhatsApp shape. Check the first real event in `webhook_events`. |
| HUMAN_AGENT | `messaging_type: MESSAGE_TAG`, `tag: HUMAN_AGENT`. Needs the Human Agent feature approved in App Review. |
