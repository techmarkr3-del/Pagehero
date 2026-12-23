import type { ReactNode } from 'react';
import { useApi } from '../../lib/hooks';
import { Notice, usePageTitle } from '../../components/ui';

/** Contact addresses come from Super Admin > Settings > Support. */
const useSupport = () => useApi<any>('/api/public/support').data ?? {};

const H = ({ children }: { children: ReactNode }) => <h2 className="mt-10 text-xl font-semibold">{children}</h2>;
const Doc = ({ title, children }: { title: string; children: ReactNode }) => {
  const support = useSupport();
  usePageTitle(title);
  return (
  <main className="mx-auto max-w-3xl px-5 py-16 text-[15px] leading-7 [&_li]:mt-1.5 [&_p]:mt-3 [&_ul]:mt-3 [&_ul]:list-disc [&_ul]:pl-6">
    <h1 className="text-3xl font-medium tracking-[-0.02em]">{title}</h1>
    <p className="muted">Last updated: {new Date().toLocaleDateString(undefined, { year: 'numeric', month: 'long', day: 'numeric' })}</p>
    {/* The draft notice stays until a Super Admin sets the privacy contact, the last step after legal review. */}
    {!support.privacy_email && <Notice tone="yellow">Template text for review by your own legal counsel before launch.</Notice>}
    {children}
  </main>
  );
};

export function Privacy() {
  const support = useSupport();
  const privacyEmail = support.privacy_email || support.email || 'privacy@pagehero.example';
  return (
    <Doc title="Privacy policy">
      <p>This policy explains what Page Hero (“we”) collects when you use our service to manage Facebook Pages and Messenger conversations, why we collect it, and the choices you have.</p>
      <H>1. Information we collect</H>
      <p><b>Directly from you:</b> your name, email address, business name, billing selections and payment receipts you upload.</p>
      <p><b>Through Sign in with Google, if you use it:</b> your name, email address and Google account ID. We use them only to sign you in and create your account.</p>
      <p><b>Through Facebook Login:</b> the Pages you choose to connect (Page ID, name, category, picture and link), a Page access token, and for people who message those Pages: their Page-scoped ID (PSID), public profile name and picture where Meta provides them, message content, and delivery/read metadata.</p>
      <p><b>Automatically:</b> basic technical logs such as IP address, browser type and timestamps for security and troubleshooting.</p>
      <p><b>What we do not collect:</b> your Facebook password, your personal profile beyond what is needed to authorise Pages, or your friends list.</p>
      <H>2. How we use information</H>
      <ul>
        <li>To show your conversations and leads, deliver replies and Utility template messages you send, and report delivery results.</li>
        <li>To operate your account, enforce plan limits, verify payments and provide support.</li>
        <li>To protect the service, detect abuse and meet legal obligations.</li>
      </ul>
      <p>We do not sell your data, and we do not use it for advertising.</p>
      <H>3. Messenger-only delivery</H>
      <p>Messages are delivered only through Meta’s Messenger Platform, and only to people who already have a conversation with your Page. We do not send SMS, email or messages on other channels on your behalf.</p>
      <H>4. Sharing</H>
      <ul>
        <li><b>Meta</b>, as required to deliver messages and receive conversation events.</li>
        <li><b>Infrastructure providers</b> (hosting, database, storage, email) who process data on our behalf under contract.</li>
        <li><b>Legal requests</b> where we are required by law.</li>
      </ul>
      <p>We never sell or rent data to data brokers or advertisers.</p>
      <H>5. Retention</H>
      <div className="mt-4 overflow-x-auto"><table className="w-full text-left text-sm">
        <thead><tr className="border-b border-stone-200 dark:border-stone-800"><th className="py-2 pr-4">Data</th><th className="py-2 pr-4">Kept until</th></tr></thead>
        <tbody className="[&_td]:py-2 [&_td]:pr-4 [&_tr]:border-b [&_tr]:border-stone-100 dark:[&_tr]:border-stone-800">
          <tr><td>Page access tokens</td><td>Deleted immediately when you disconnect a Page or close your account</td></tr>
          <tr><td>PSIDs, profiles and conversations</td><td>While the workspace is active; deleted within 30 days of account deletion or on request</td></tr>
          <tr><td>Message and delivery logs</td><td>12 months, then deleted or anonymised</td></tr>
          <tr><td>Account and billing records</td><td>For the life of the account and as required by tax law afterwards</td></tr>
        </tbody>
      </table></div>
      <H>6. Deleting your data</H>
      <p>You can disconnect any Page at any time from the Pages screen, which deletes its stored token. To delete all data, email <b>{privacyEmail}</b> from your account email; we confirm within 2 business days and complete deletion within 30 days.</p>
      <H>7. Your rights</H>
      <p>You may request access to, correction of, or a copy of your personal data. Contact us and we will respond within 30 days.</p>
      <H>8. Security</H>
      <p>We encrypt traffic with TLS, encrypt Page tokens at rest, hash passwords, store receipts in private storage, restrict employee access by role, and log security-sensitive actions.</p>
      <H>9. Children</H>
      <p>The service is for businesses and is not directed at anyone under 18.</p>
      <H>10. Changes</H>
      <p>We will post changes here and notify account owners of material changes by email.</p>
    </Doc>
  );
}

export function Terms() {
  return (
    <Doc title="Terms & conditions">
      <H>1. The service</H>
      <p>Page Hero lets you connect Facebook Pages, manage Messenger conversations, and send Meta-approved <b>Utility</b> (transactional) template messages to people who have messaged your Pages. It does not send marketing messages or use any channel other than Messenger.</p>
      <H>2. Eligibility</H>
      <p>You must be at least 18 and authorised to manage every Page and business you connect.</p>
      <H>3. Your responsibilities</H>
      <ul>
        <li>Only connect Pages you own or are authorised to manage.</li>
        <li>Comply with Meta’s Platform Terms, Messenger policies and all applicable law.</li>
        <li>Send only transactional content in Utility templates, with no promotions, spam, or illegal content.</li>
        <li>Keep any records of customer consent that the law requires of you.</li>
      </ul>
      <H>4. What connecting a Page grants us</H>
      <p>Connecting gives us a limited, revocable Page access token used solely to provide the service. You can disconnect at any time; we then delete the token. Tokens can also stop working if you change your Facebook password, remove our app, or Meta takes action.</p>
      <H>5. Acceptable use</H>
      <ul>
        <li>No sending outside Messenger or to people without an existing conversation.</li>
        <li>No attempts to bypass rate limits, quotas or Meta’s messaging windows.</li>
        <li>No use that risks your Pages being restricted, or that harms other users of the service.</li>
      </ul>
      <H>6. Availability</H>
      <p>The service depends on Meta’s platform. Changes, outages or policy decisions by Meta can affect delivery, and we cannot guarantee uninterrupted availability.</p>
      <H>7. Fees and payment</H>
      <p>Plans are billed monthly. Payments by bank transfer or crypto are activated after we verify your receipt. Message quotas reset each billing cycle and are shared by everyone in your workspace.</p>
      <H>8. Ownership</H>
      <p>We own the software and service. You own your content and customer data and grant us the rights needed to operate the service for you.</p>
      <H>9. Disclaimer and liability</H>
      <p>The service is provided “as is”. To the extent allowed by law, our total liability is limited to the fees you paid in the 3 months before the claim, and we are not liable for indirect or consequential losses.</p>
      <H>10. Termination</H>
      <p>You may cancel at any time. We may suspend or terminate accounts that breach these terms or Meta’s policies, with notice where practical.</p>
      <H>11. Governing law</H>
      <p>These terms are governed by the laws of the jurisdiction where Page Hero is registered, and disputes are subject to its courts.</p>
    </Doc>
  );
}
