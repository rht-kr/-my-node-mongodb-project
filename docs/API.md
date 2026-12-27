# Yuwa API

The API is served by the Express backend. Its default local base URL is
`http://localhost:4000`; set `REACT_APP_API_URL` in the client when it is hosted
elsewhere. JSON requests use `Content-Type: application/json`.

Protected endpoints accept the HttpOnly session cookie issued by login or email
verification. API clients may instead send `Authorization: Bearer <session-token>`.
The browser client includes credentials automatically. Upload endpoints use
`multipart/form-data`.

## Health

| Method | Path | Access | Purpose |
| --- | --- | --- | --- |
| `GET` | `/` | Public | Backend and MongoDB readiness |

## Authentication

| Method | Path | Access | Purpose |
| --- | --- | --- | --- |
| `POST` | `/api/auth/signup` | Public | Create an account; verify by email outside local development |
| `POST` | `/api/auth/login` | Public | Sign in with username/email and password |
| `POST` | `/api/auth/logout` | Public | Revoke the current session and clear its cookie |
| `GET` | `/api/auth/me` | Protected | Return the current user |
| `POST` | `/api/auth/verify-email` | Public | Verify an email code and start a session |
| `POST` | `/api/auth/resend-verification` | Public | Resend an email verification code |
| `POST` | `/api/auth/forgot-password` | Public | Request a password reset code |
| `POST` | `/api/auth/reset-password` | Public | Set a new password with a reset code |
| `POST` | `/api/auth/login/verify-2fa` | Public | Complete a two-factor sign-in challenge |
| `POST` | `/api/auth/2fa/setup` | Protected | Begin authenticator-app setup |
| `POST` | `/api/auth/2fa/enable` | Protected | Confirm and enable two-factor authentication |
| `POST` | `/api/auth/2fa/disable` | Protected | Disable two-factor authentication |
| `GET` | `/api/auth/login-activity` | Protected | List recent successful sign-ins |

On localhost/loopback with `NODE_ENV` unset or `development` and no SMTP,
signup verifies the new account and starts a session immediately. Forgot
password returns a one-time reset token only in that local configuration; the
reset endpoint still requires that token. Outside local development, email
verification and password-reset email delivery require SMTP. Authentication
routes also apply a shared rate limit of 100 requests per 15 minutes, plus
stricter per-action limits.

## Posts and saved posts

| Method | Path | Access | Purpose |
| --- | --- | --- | --- |
| `GET` | `/api/posts` | Protected | List visible posts; supports `feed=forYou|following|trending`, `page`, and `limit` |
| `POST` | `/api/posts` | Protected | Create a post with one to ten uploaded HTTPS media URLs |
| `POST` | `/api/posts/:id/view` | Protected | Increment view count for a visible post |
| `POST` | `/api/posts/:id/share` | Protected | Increment share count when sharing is enabled |
| `PATCH` | `/api/posts/:id` | Protected | Edit an owned post and its interaction settings |
| `DELETE` | `/api/posts/:id` | Protected | Delete an owned post |
| `POST` | `/api/posts/:id/like` | Protected | Toggle a post like |
| `POST` | `/api/posts/:id/comments` | Protected | Add a comment or reply (`parentCommentId`) |
| `POST` | `/api/posts/:id/comments/:commentId/like` | Protected | Toggle a comment like |
| `DELETE` | `/api/posts/:postId/comments/:commentId` | Protected | Delete an owned comment or a comment on an owned post |
| `GET` | `/api/saved` | Protected | List saved posts |
| `POST` | `/api/saved/:postId` | Protected | Toggle a saved post; optional `collection` in the JSON body |
| `PATCH` | `/api/saved/:postId/collection` | Protected | Move a saved post into a named collection |

## Users and social graph

| Method | Path | Access | Purpose |
| --- | --- | --- | --- |
| `GET` | `/api/users/suggestions` | Protected | Get account suggestions |
| `GET` | `/api/users/search?q=...` | Protected | Search users |
| `PATCH` | `/api/users/profile` | Protected | Update profile fields |
| `POST` | `/api/users/profile/media` | Protected | Upload a profile or cover image (`image` file field) |
| `GET` | `/api/users/follow-requests` | Protected | List incoming follow requests |
| `GET` | `/api/users/username/:username` | Protected | Get an accessible profile, including Posts, Reels, and Tagged posts |
| `GET` | `/api/users/close-friends` | Protected | List connected accounts and Close Friends membership |
| `PATCH` | `/api/users/close-friends/:userId` | Protected | Add/remove a connected user (`closeFriend` boolean) |
| `POST` | `/api/users/:userId/follow` | Protected | Follow or request to follow a user |
| `POST` | `/api/users/:userId/follow/accept` | Protected | Accept a follow request |
| `POST` | `/api/users/:userId/follow/decline` | Protected | Decline a follow request |
| `GET` | `/api/users/blocked` | Protected | List blocked accounts |
| `POST` | `/api/users/:userId/block` | Protected | Toggle blocking a user |
| `GET` | `/api/users/restricted` | Protected | List restricted accounts |
| `POST` | `/api/users/:userId/restrict` | Protected | Toggle restricting a user |
| `DELETE` | `/api/users/account` | Protected | Delete the current account and associated data |

## Stories, reels, and media

| Method | Path | Access | Purpose |
| --- | --- | --- | --- |
| `POST` | `/api/media` | Protected | Upload one to ten image/video/audio files using repeated `media` form fields |
| `GET` | `/api/stories` | Protected | List visible, unexpired stories |
| `POST` | `/api/stories` | Protected | Create a 24-hour story; optional `closeFriends: true` limits its audience |
| `POST` | `/api/stories/:id/view` | Protected | Record a story view |
| `POST` | `/api/stories/:id/react` | Protected | Toggle an emoji reaction on a visible story |
| `POST` | `/api/stories/:id/reply` | Protected | Reply to a visible story (also delivers a DM message) |
| `DELETE` | `/api/stories/:id` | Protected | Delete an owned story |
| `GET` | `/api/stories/highlights` | Protected | List the current user's story highlights |
| `GET` | `/api/stories/highlights/archive` | Protected | List active and archived stories available for highlights |
| `GET` | `/api/stories/highlights/user/:username` | Protected | List highlights visible on another profile |
| `POST` | `/api/stories/highlights` | Protected | Create or update a highlight from `title` and `storyIds` |
| `DELETE` | `/api/stories/highlights/:id` | Protected | Delete an owned highlight |
| `DELETE` | `/api/stories/highlights/:id/stories/:storyId` | Protected | Remove a story from an owned highlight |
| `GET` | `/api/reels?page=1&limit=10` | Protected | List visible reels with page-based pagination |
| `GET` | `/api/reels/saved` | Protected | List the current user's saved reels |
| `POST` | `/api/reels` | Protected | Create a reel from an uploaded video URL (`audioTitle`/`audioArtist` optional) |
| `POST` | `/api/reels/:id/like` | Protected | Toggle a reel like |
| `POST` | `/api/reels/:id/save` | Protected | Toggle saving a reel |
| `POST` | `/api/reels/:id/comment` | Protected | Add a comment to a reel |
| `DELETE` | `/api/reels/:id/comments/:commentId` | Protected | Delete an owned reel comment or a comment on an owned reel |
| `POST` | `/api/reels/:id/view` | Protected | Record a reel view |
| `DELETE` | `/api/reels/:id` | Protected | Delete an owned reel |

## Messaging

| Method | Path | Access | Purpose |
| --- | --- | --- | --- |
| `GET` | `/api/messages/conversations` | Protected | List conversations |
| `POST` | `/api/messages/conversations/direct` | Protected | Find or create a direct conversation (`participantId`) |
| `POST` | `/api/messages/conversations/group` | Protected | Create a group conversation (`groupName`, `description`, `participantIds`) |
| `POST` | `/api/messages/conversations/:conversationId/members` | Protected | Add a member to a group conversation (admin only) |
| `DELETE` | `/api/messages/conversations/:conversationId/members/:memberId` | Protected | Remove a member (admin) or leave a group conversation |
| `GET` | `/api/messages/conversations/:conversationId/messages` | Protected | List conversation messages |
| `POST` | `/api/messages/messages` | Protected | Send a message (`text`, `image`, `video`, `voice`, `document`, `location`) |
| `POST` | `/api/messages/messages/:messageId/react` | Protected | Toggle an emoji reaction on an accessible message |
| `PATCH` | `/api/messages/conversations/:conversationId/mute` | Protected | Toggle mute notifications for a conversation |
| `PATCH` | `/api/messages/messages/:messageId` | Protected | Edit an owned message |
| `DELETE` | `/api/messages/messages/:messageId` | Protected | Delete an owned message |

## Search, locations, notifications, and settings

| Method | Path | Access | Purpose |
| --- | --- | --- | --- |
| `GET` | `/api/search?q=...` | Protected | Search visible users, posts, reels, and locations |
| `GET` | `/api/search/recent` | Protected | List the user's recent search queries |
| `POST` | `/api/search/recent` | Protected | Save a recent search query |
| `DELETE` | `/api/search/recent?q=...` | Protected | Remove one recent search query or clear all |
| `GET` | `/api/search/trending` | Protected | List top trending hashtags across public posts and reels |
| `GET` | `/api/search/explore?page=1&limit=18` | Protected | Get paginated trending media from new public accounts and user suggestions |
| `GET` | `/api/search/hashtags/:tag` | Protected | Get public posts and reels matching a hashtag |
| `GET` | `/api/locations/search?q=...` | Protected | Search locations |
| `GET` | `/api/locations/nearby?latitude=...&longitude=...` | Protected | List nearby locations |
| `GET` | `/api/locations/:id` | Protected | Get a location and visible posts/reels |
| `GET` | `/api/locations/:id/posts?page=1&limit=20` | Protected | List location posts |
| `GET` | `/api/notifications` | Protected | List recent notifications |
| `PATCH` | `/api/notifications/read` | Protected | Mark notifications as read |
| `PATCH` | `/api/notifications/:id/read` | Protected | Mark one owned notification as read |
| `POST` | `/api/reports` | Protected | Report a post or user (`reason` and a target required) |
| `GET` | `/api/settings/dashboard` | Protected | Get profile engagement totals |
| `GET` | `/api/settings/activity` | Protected | Get activity/settings sections |
| `GET` | `/api/settings/account-center` | Protected | Get account-center details |
| `PATCH` | `/api/settings/privacy` | Protected | Set account privacy (`isPrivate` boolean) |
| `GET` | `/api/admin/stats` | Admin | Get platform totals (users, posts, reels, reports, verified) |
| `GET` | `/api/admin/reports?status=...` | Admin | List moderation reports filtered by status |
| `PATCH` | `/api/admin/reports/:id` | Admin | Update report status (`open`, `reviewed`, `resolved`, `dismissed`, `closed`) |
| `DELETE` | `/api/admin/posts/:id` | Admin | Delete a reported post and resolve its open reports |
| `PATCH` | `/api/admin/users/:id/verify` | Admin | Toggle a user's verified badge |

Account action requests are rate limited by action group. Repeated attempts for
one action do not consume the limit for unrelated actions.

The backend emits `notification:new` and `notification:removed` Socket.IO events
to the recipient's `user:<id>` room after saving or removing notification
records. Post likes, comment likes, comments, mentions, follow requests,
follows, and accepted follow requests create notifications. The client tracks
unread notifications and renders them in Today, This Week, and Earlier groups.

Post creation accepts a `mediaItems` array containing `{ "url", "mediaType",
"filter", "aspectRatio" }`; `mediaType` is `photo` or `video`, `filter` is one
of `Normal`, `Clarendon`, `Gingham`, `Noir`, or `Warm`, and `aspectRatio` is
`1:1` or `4:5`. The first item is also stored in the legacy `image` field for
older clients. Comment replies send a `parentCommentId`; deleting a comment
also deletes its nested replies.

Expired stories are copied to the story archive for permanent highlights. This
retains their Cloudinary media in the archive even if a highlight is removed.
Media is cleaned up when an unhighlighted source story is deleted or the account
is deleted; configure storage retention and Cloudinary usage accordingly.
