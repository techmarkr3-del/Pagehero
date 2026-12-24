import { SearchX } from 'lucide-react';
import { useAuth } from '../../lib/auth';
import { ButtonLink, Empty, usePageTitle } from '../../components/ui';

/** Any address the app doesn't have, such as a mistyped or old link. */
export function NotFound() {
  const { me } = useAuth();
  usePageTitle('Page not found');
  return (
    <main className="flex min-h-[calc(100vh-4rem)] items-center justify-center px-4 py-16">
      <div className="card w-full max-w-md">
        <Empty icon={<SearchX className="h-5 w-5" />} heading title="Page not found" body="The link may be old or mistyped."
          action={me ? <ButtonLink to="/app">Open Page Hero</ButtonLink> : <ButtonLink to="/">Go to the home page</ButtonLink>} />
      </div>
    </main>
  );
}
