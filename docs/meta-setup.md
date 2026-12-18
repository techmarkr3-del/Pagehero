# Going live with Meta

Meta's Messenger policies change often. Check each item below against developers.facebook.com before launch.

1. **Create a Meta app** of type *Business* and add **Messenger** and **Facebook Login for Business**.
2. **OAuth redirect URI:** `https://YOUR_DOMAIN/api/pages/callback`
3. **Webhook:** callback `https://YOUR_DOMAIN/api/webhooks/meta`, with the verify token set to `FB_WEBHOOK_VERIFY_TOKEN`. Subscribe to `messages`, `messaging_postbacks`, `message_reads`, `message_deliveries` and `message_template_status_update`. Page Hero also subscribes each Page when it is connected.
4. **Permissions:** the default `FB_SCOPES` are `pages_show_list`, `pages_manage_metadata`, `pages_messaging`, `pages_read_engagement`, `page_utility_messaging` and `business_management`. Trim or extend them to match the current Messenger Platform "Get Started" and Utility Messages docs.
5. **Pin the Graph API version** with `FB_GRAPH_API_VERSION` and upgrade it deliberately.
6. **Business Verification and App Review:** submit a screencast that shows connecting a Page, the inbox, creating or cloning a Utility template, and sending a campaign. Allow several weeks for review.
7. **Production env:** set `META_MODE=graph`, `FB_APP_ID`, `FB_APP_SECRET`, a strong `SESSION_SECRET` and a 32-byte `TOKEN_ENCRYPTION_KEY`.

## Things that still need to be confirmed against live Meta docs

- The exact JSON shape of the Utility send (`message.template` vs. a top-level `template`). Meta's own examples disagree. See `GraphMetaClient.sendUtilityTemplate`.
- The response fields of the template-library search (`GET /message_template_library`).
- Whether `HUMAN_AGENT` still needs its own permission or approval for your app.
