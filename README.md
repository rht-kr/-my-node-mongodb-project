# yuwa_plateform_project

See [docs/API.md](./docs/API.md) for the backend HTTP methods and access requirements.

## Running locally

Start the backend and frontend together from the project root with
`npm run dev`. The frontend defaults to `http://localhost:4000` for its API.
To run either part separately, use `npm run dev:server` or
`npm run dev:client`. Set `REACT_APP_API_URL` in `client/.env` before starting
or building the frontend when the API is hosted elsewhere.

Set `MONGO_URI` and a long, randomly generated `JWT_SECRET` in `server/.env`.
The backend refuses to start without either value or if MongoDB is unreachable.

Set `CLIENT_ORIGIN` in `server/.env` to the frontend origin. Multiple allowed
origins can be comma-separated. In non-production mode, localhost origins on
any port are also allowed.
State-changing browser requests are checked against these origins, and
cookie-authenticated Socket.IO connections must come from an allowed origin.
Origin-less authenticated API requests must use bearer-token authentication.

Password recovery outside local development requires `SMTP_HOST`, `SMTP_PORT`,
`SMTP_USER`, and `SMTP_PASS` in `server/.env`; `EMAIL_FROM` is optional. When
running without SMTP on localhost/loopback with `NODE_ENV` unset or set to
`development`, the one-time reset token is returned by the API and prefilled in
the reset form. Tokens expire after 15 minutes, are stored hashed, and can only
be used once. The session cookie is HttpOnly. For a cross-site production
frontend/API, use HTTPS and set `AUTH_COOKIE_SAME_SITE=none`.

Signups outside local development require SMTP-backed email verification. On
localhost/loopback with `NODE_ENV` unset or set to `development`, new accounts
are automatically verified and signed in when SMTP is not configured. Set
`NODE_ENV=production` in production deployments to retain email verification.
Accounts that predate this requirement remain usable.
Two-factor authentication uses a TOTP authenticator app with one-time recovery
codes. TOTP secrets are encrypted using a key derived from `JWT_SECRET`, so
rotating that secret invalidates existing authenticator enrollments. Recent
successful sign-ins record IP address and browser user-agent data and expire
after 90 days.

Profile and post/story/reel media uploads require `CLOUDINARY_CLOUD_NAME`,
`CLOUDINARY_API_KEY`, and `CLOUDINARY_API_SECRET` in `server/.env`. Profile
images accept JPEG, PNG, and WebP files up to 5 MB. Authenticated post/story/reel
uploads accept JPEG, PNG, and WebP images up to 10 MB, or MP4, WebM, and
QuickTime videos up to 50 MB. Uploaded media is stored in Cloudinary; MongoDB
stores its HTTPS URL. MongoDB must support transactions for account deletion
(for example, Atlas or a replica-set deployment).

Feed posts support up to ten uploaded media items, client-side 1:1 or 4:5 image
cropping, and display filters. Captions and comments link hashtags and mentions;
Explore includes public posts/reels from accounts you do not follow and user
suggestions. Comments support nested replies and likes. Expired stories are
archived for profile highlights, so their Cloudinary assets remain in the
archive even when a highlight is removed. Assets are cleaned up when an
unhighlighted source story or the account is deleted.

## Frontend 3D effects

The client uses React Three Fiber for the lazy-loaded auth background and Framer
Motion for card tilt, the double-click like burst, and story transitions.
Install the frontend dependencies from the repository root with:

```sh
npm --prefix client install three @types/three @react-three/fiber @react-three/drei framer-motion typescript@5.8.3 @types/react @types/react-dom
```

The reusable components are in `client/src/components/Scene3D.tsx`,
`TiltCard.tsx`, `Heart3D.tsx`, and `StoryCubeTransition.tsx`. `Scene3D` is
lazy-loaded behind the auth card; `TiltCard` wraps feed posts, reels, and profile
tiles; `Heart3D` appears on double-clicking post media; and `StoryCubeTransition`
wraps media in the story viewer. Reduced-motion preferences disable the
decorative canvas and continuous ring/tilt motion, and the canvas is skipped on
low-end mobile devices.

## Social features

The Home feed and Explore page load more content as you scroll and show skeleton
cards while requests are in progress. Notifications are persisted in MongoDB
and delivered to the signed-in user's Socket.IO room. Close Friends stories are
restricted in the story feed, viewer, and highlights; tagged posts appear on
profiles where the viewer can access them.

## Deployment

Copy `server/.env.example` to `server/.env` and `client/.env.example` to
`client/.env` for local development. For deployment, configure the same values
as environment variables in the hosting providers instead of uploading `.env`
files.

- **Backend (Render or Railway):** deploy the `server` directory and use
  `npm start`. Set `MONGO_URI`, a unique high-entropy `JWT_SECRET`,
  `CLIENT_ORIGIN`, and `NODE_ENV=production`. Set all `CLOUDINARY_*` variables
  to enable uploads and all `SMTP_*` variables (plus optional `EMAIL_FROM`) for
  verification and password-recovery emails. Use HTTPS and set
  `AUTH_COOKIE_SAME_SITE=none` when the frontend and API are on different
  sites. MongoDB must support transactions for account deletion.
- **Frontend (Vercel or Netlify):** deploy the `client` directory with
  `npm run build` and set `REACT_APP_API_URL` to the public backend origin.
  Add the frontend origin to the backend's comma-separated `CLIENT_ORIGIN`.
- **Socket.IO:** keep the backend available for WebSocket connections and
  configure the hosting provider's proxy/load balancer to support them. If
  running multiple backend instances, configure a shared Socket.IO adapter and
  shared rate-limit store before scaling horizontally.

Never use the example `JWT_SECRET` in a deployed environment. Rotate exposed
credentials and keep real `.env` files out of source control.
