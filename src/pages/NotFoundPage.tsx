import { Link } from 'react-router';

export function NotFoundPage() {
  return (
    <div className="space-y-2">
      <h1 className="text-2xl font-semibold text-zinc-100">Page not found</h1>
      <Link to="/" className="text-sm text-sky-400 hover:underline">Back to the roadmap</Link>
    </div>
  );
}
