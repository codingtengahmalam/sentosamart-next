# Better Auth (email+password, no sign-up, admin-created users)

Versions: `better-auth@1.7.30` (latest). Drizzle adapter ships as `@better-auth/drizzle-adapter@1.7.30` (pulled in as a dependency; also importable via `better-auth/adapters/drizzle`). Schema CLI is now the **`auth`** package: `bunx auth@latest generate` (the old `@better-auth/cli` is stuck at 1.4.x — don't use it).
Facts below were checked against the installed 1.7.30 source, not only the docs.

## Env
- `BETTER_AUTH_SECRET` (>= 32 chars, `openssl rand -base64 32`), `BETTER_AUTH_URL` (public base URL, e.g. `https://demo.example.com`; in dev `http://localhost:3000`). Reset links are built from `baseURL`.
- If the app is reached on several origins (localhost vs LAN IP, worktree ports), add them to `trustedOrigins` — `redirectTo`/`callbackURL` are origin-checked.

## lib/auth.ts
```ts
import { betterAuth } from 'better-auth'
import { drizzleAdapter } from '@better-auth/drizzle-adapter'   // or 'better-auth/adapters/drizzle'
import { admin } from 'better-auth/plugins'
import { nextCookies } from 'better-auth/next-js'
import { db } from '@/lib/db'
import * as schema from '@/lib/db/schema'

export const auth = betterAuth({
  database: drizzleAdapter(db, { provider: 'pg', schema }),     // schema must contain user/session/account/verification
  emailAndPassword: {
    enabled: true,
    disableSignUp: true,                       // blocks /sign-up/email
    minPasswordLength: 8,
    resetPasswordTokenExpiresIn: 60 * 60 * 24 * 3,   // seconds; default 3600 is too short for an invite
    revokeSessionsOnPasswordReset: true,
    sendResetPassword: async ({ user, url, token }) => {
      // url = `${baseURL}/api/auth/reset-password/<token>?callbackURL=<redirectTo>` → verifies, then redirects to redirectTo?token=...
      await sendEmail({ to: user.email, template: 'set-password', link: url })
    },
  },
  plugins: [admin(), nextCookies()],          // nextCookies() MUST be last
})
```
- Password hashing default = scrypt (pure JS, no native dep).
- Keep `session.cookieCache` OFF (default). With it on, a disabled user's deleted session stays valid until the cache expires.

## DB schema (Drizzle)
- `bunx auth@latest generate --config lib/auth.ts --output lib/db/auth-schema.ts` generates Drizzle tables `user`, `session`, `account`, `verification` (+ admin fields `role`, `banned`, `banReason`, `banExpires` on user, `impersonatedBy` on session). Then `bunx drizzle-kit generate` + migrate as usual. Re-run after adding plugins.
- Our `casing: 'snake_case'` is fine: generated tables have explicit column names. Check that the generated ids are `text` (Better Auth generates string ids by default).
- Map plural or renamed tables with `schema: { ...schema, user: schema.users }` or `user: { modelName: 'users' }`.

## Our own role + Location Scope (spec: not in the auth library)
```ts
export const role = pgEnum('role', ['admin', 'bi_lead', 'bi_analyst', 'regional_manager', 'store_manager'])
export const userAccess = pgTable('user_access', {
  userId: text().primaryKey().references(() => user.id, { onDelete: 'cascade' }),
  role: role().notNull(),
  regionId: integer().references(() => regions.id),   // only for regional_manager
  storeId: integer().references(() => stores.id),     // only for store_manager
  lastVisitAt: timestamp({ withTimezone: true }),
}, (t) => [check('scope_matches_role', sql`(role = 'regional_manager') = (region_id is not null) and (role = 'store_manager') = (store_id is not null)`)])
```
- Ignore Better Auth's `user.role` column (it defaults to `"user"`). Never authorize from it.
- DAL: `getCurrentUser = cache(async () => { const s = await auth.api.getSession({ headers: await headers() }); if (!s) redirect('/login'); join user_access … })` → returns `{ id, name, email, role, scope }`.

## Creating a user + "set your password" invite
- Admin plugin `auth.api.createUser({ body: { email, name, password?: undefined } })`:
  - `password` is optional → user created with **no credential account**.
  - Called server-side **without `headers`** it skips the admin-role permission check (source: no session + no request → allowed). Called with headers it requires Better Auth role `admin`. So: do our own Admin check in the server action, then call without headers.
- Then insert `user_access` (same request; Better Auth uses its own adapter transaction, so do ours right after and compensate on failure, or create both inside one try and delete the user if access insert fails).
- Send the invite: `await auth.api.requestPasswordReset({ body: { email, redirectTo: '/set-password' } })` (endpoint `/request-password-reset`; the old `forgetPassword` name is gone). It calls `sendResetPassword`. It returns a generic success even for unknown emails.
- Set-password page `/set-password?token=...` (Better Auth appends `?token=` or `?error=INVALID_TOKEN`): form → server action → `auth.api.resetPassword({ body: { newPassword, token } })`. **Verified in source: if the user has no credential account, resetPassword creates it** (`providerId: 'credential'`), so invite works for passwordless-created users.
- Admin "resend invite" = call `requestPasswordReset` again.

## Login / logout (server actions)
```ts
'use server'
await auth.api.signInEmail({ body: { email, password }, headers: await headers() })   // nextCookies() sets the cookie
await auth.api.signOut({ headers: await headers() })
```
- Errors throw `APIError` (`import { APIError } from 'better-auth/api'`): map to a generic "Email atau kata sandi salah"; `BANNED_USER` code → "Akun dinonaktifkan".
- Call `redirect()` outside the try/catch.
- Or client-side with `createAuthClient` from `better-auth/react`; server actions are simpler here.

## Disabling a user ("Cabut akses")
- Admin plugin's session-create hook throws `BANNED_USER` when `user.banned = true` → login blocked. `auth.api.banUser` requires a session whose Better Auth role is `admin` (adminMiddleware). Two options:
  - A (recommended, keeps roles ours): in our action, `db.update(user).set({ banned: true })` + `db.delete(session).where(eq(session.userId, id))`. Re-enable: `banned: false`.
  - B: keep Better Auth `user.role = 'admin'` in sync for Admins and call `auth.api.banUser({ body: { userId }, headers: await headers() })` (it also deletes sessions; refuses banning yourself).
- Also check `banned`/disabled in our DAL `getCurrentUser` as defense in depth.

## Next.js integration
- Route: `app/api/auth/[...all]/route.ts` → `export const { GET, POST } = toNextJsHandler(auth)` (import from `better-auth/next-js`).
- Server components / actions / route handlers: `await auth.api.getSession({ headers: await headers() })`. With Cache Components ON this must run under `<Suspense>` (or a segment `loading.tsx`) — see nextjs.md.
- `proxy.ts` (Next 16 name; Node runtime): optimistic only:
```ts
import { getSessionCookie } from 'better-auth/cookies'
export function proxy(req: NextRequest) {
  if (!getSessionCookie(req)) return NextResponse.redirect(new URL('/login', req.url))
}
export const config = { matcher: ['/((?!login|set-password|api/auth|api/sim|internal/report-print|_next/static|_next/image|favicon.ico).*)'] }
```
  `getSessionCookie` only checks presence. Real checks in DAL/actions/handlers. Better Auth docs also show `auth.api.getSession` inside proxy (allowed in Next 16's Node proxy), but it is a DB hit per request incl. prefetches — avoid.
- Last visit: update `user_access.last_visit_at` from the DAL via `after(() => …)` (throttled, e.g. only if older than 5 min) — not as a render side effect.

## Testing
- Service-layer tests don't need Better Auth: pass an acting user `{ id, role, scope }` directly.
- For an auth flow test, `auth.api.*` can be called without a server; capture the reset URL from the in-memory outbox and extract the token.

## Pitfalls
- `disableSignUp` doesn't stop `auth.api.createUser` (admin plugin) — that's what we want.
- Reset token default lifetime 1 hour — raise it for invites.
- `nextCookies()` not last → cookies not set from server actions.
- Seeded users: use Resend test addresses (`delivered+admin@resend.dev`) or the owner's address; seed passwords directly via `createUser({ body: { password } })` for the demo.
- The `auth generate` CLI imports `lib/auth.ts` (and through it `lib/db`). If those files `import 'server-only'` or read env at import time, generation fails. Keep `server-only` in the DAL, not in `lib/auth.ts`/`lib/db/index.ts`, and make sure env is loaded (`loadEnvConfig`) or the Pool is created lazily. CLI flags: `--config`, `--output`, `--adapter drizzle`, `--dialect postgresql`, `-y`.
