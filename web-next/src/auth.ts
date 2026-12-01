import NextAuth, { CredentialsSignin } from 'next-auth';
import Credentials from 'next-auth/providers/credentials';

import { pythonFetch } from 'src/server/python';

// ----------------------------------------------------------------------
// Auth.js v5. Sessions are Auth.js JWT cookies (HttpOnly, encrypted with AUTH_SECRET).
// Passwords are verified by the Python API against the existing Users.password_hash column.

class SignInError extends CredentialsSignin {
  constructor(code: string) {
    super();
    this.code = code;
  }
}

type ApiUser = { id: number; name: string; email: string; sample: boolean };

async function verify(pathname: string, body: unknown) {
  let response: Response;
  try {
    response = await pythonFetch(pathname, { method: 'POST', body: JSON.stringify(body) });
  } catch {
    throw new SignInError('api_unavailable');
  }
  if (response.status === 429) throw new SignInError('rate_limited');
  if (!response.ok) throw new SignInError('invalid');
  const { user } = (await response.json()) as { user: ApiUser };
  return { id: String(user.id), name: user.name, email: user.email, sample: user.sample };
}

export const { handlers, auth, signIn, signOut } = NextAuth({
  trustHost: true,
  session: { strategy: 'jwt', maxAge: 7 * 24 * 3600 },
  pages: { signIn: '/sign-in' },
  providers: [
    Credentials({
      id: 'credentials',
      name: 'Email and password',
      credentials: { email: { type: 'email' }, password: { type: 'password' } },
      authorize: (c) => verify('/api/auth/login', { email: c?.email, password: c?.password }),
    }),
    // Seeded course accounts (disabled passwords); the Python API only allows this with --allow-demo-login.
    Credentials({
      id: 'sample',
      name: 'Sample account',
      credentials: { user_id: { type: 'text' } },
      authorize: (c) => verify('/api/auth/demo', { user_id: Number(c?.user_id) }),
    }),
  ],
  callbacks: {
    jwt({ token, user, trigger, session }) {
      if (user) {
        token.uid = Number(user.id);
        token.sample = Boolean((user as { sample?: boolean }).sample);
      }
      if (trigger === 'update' && session?.name) token.name = session.name;
      return token;
    },
    session({ session, token }) {
      session.user.id = String(token.uid);
      (session.user as { sample?: boolean }).sample = Boolean(token.sample);
      return session;
    },
  },
});
