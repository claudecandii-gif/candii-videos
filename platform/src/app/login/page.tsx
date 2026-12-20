import { LoginForm } from "./login-form";

export const metadata = { title: "Sign in" };

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ next?: string; error?: string }> }) {
  const sp = await searchParams;
  return (
    <div className="grid min-h-dvh place-items-center px-4">
      <div className="w-full max-w-sm">
        <div className="mb-8 text-center">
          <span className="mx-auto grid size-11 place-items-center rounded-xl bg-brand text-lg font-bold text-white">C</span>
          <h1 className="mt-4 text-xl font-semibold">Candii Creative Intelligence</h1>
          <p className="mt-1 text-sm text-ink-2">Sign in with your team account</p>
        </div>
        <LoginForm next={sp.next?.startsWith("/") ? sp.next : "/"} initialError={sp.error} />
      </div>
    </div>
  );
}
