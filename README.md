# Carve it up! for Devvit Web

This is the Reddit integration of the existing Christmas-themed daily carving game. The original playable version and its assets are backed up in `../outputs/carve-it-up-standalone-backup/`. The demo on GitHub Pages is a separate build.

## Run locally

Use Node.js 24 or later. From the folder containing this README, run these commands in a terminal.

```sh
npm ci
npm run dev
```

Open `http://127.0.0.1:5173/`. The first command installs the dependencies, and `npm run dev` builds both Devvit bundles and starts the local server. This local workflow needs no Reddit account or Devvit login.

After changing client code, stop the server with Ctrl+C and run `npm run dev` again. To start an existing build without rebuilding, run `npm start`.

## Test the game

Run `npm test` for the automatic scoring, UTC rollover, API validation, and score storage tests. Then try this short walkthrough.

1. Press **Play Challenge**. Drag across the board with the mouse or with touch. Check that ink disappears, chips scatter from the eraser, and the scratching sound runs while you carve. **Reset** restores the solid board.
2. Press **Check Accuracy**, make another pass, and check again. **Latest check** shows the recent result. **Best this run** keeps the highest check. **Finish Run** also checks the current carve and saves the best result from the run.
3. Open **Leaderboard**, then use **Back**, **Play Again**, and **Post**. In the opening card, switch the **Test player** to Player B and finish a different run. Both players should see the same puzzle and both scores, ranked highest first. Each player's best survives a reload and a server restart. Local scores live in `.local/scores.json`.
4. In your browser's device preview, try 390 × 844 and 320 × 568 in portrait, then 568 × 320 in landscape. Check that the board stays square and **Finish Run** is visible. Drag with touch and test the **Sound** toggle. On extremely short views, the page can scroll to keep the board usable. The expanded entrypoints are also available at `/game.html` and `/leaderboard.html` on the local server.

## How the pieces fit together

| Folder or file | Purpose |
| --- | --- |
| `src/client/` | The existing screens, styles, Canvas carving, animation, and sound. Three HTML entrypoints share the same game code. |
| `src/shared/` | UTC rotation, the original three silhouette and eraser definitions, and the IoU calculation used by both browser and server. |
| `src/server/api.js` | Two routes. `GET /api/state` sends today's challenge and scores. `POST /api/scores` checks and saves a finished run. |
| `src/server/local.js` and `file-store.js` | A loopback-only local server. A cookie selects a mock player. A local JSON file stores both players' scores. |
| `src/server/index.ts` and `redis-store.js` | The Reddit server. Devvit supplies the player ID from the request. Redis stores one best score per player per UTC day in each subreddit installation. |
| `devvit.json` and `vite.config.js` | Build settings and Reddit entrypoints. The compact post accepts taps. Carving happens in the expanded view. |

The browser still carves the board the same way. For a score check, pixels with alpha of at least 128 count as ink. The score is `100 × intersection ÷ union`. The three reference masks were captured from the original Canvas drawings at 480 × 480 to give every browser and the server the same target pixels. The shared day selection uses midnight UTC and the original Dec 5, 2026 rotation start. Size, shape, brush spacing, and finishing rules come from the existing game.

When you finish, the browser sends the binary mask from its best check. The server checks the payload and date, gets the player from its own identity adapter, calculates IoU itself, and updates the stored best only if it improves. Reddit guests can practice. Local mock identities are available only through the separate local server. The leaderboard shows the top 50 in the current installation. Personal bests are still returned for players outside the displayed ranks.

## Remaining platform work and known limits

- **Reddit testing.** The local workflow exercises the game and API. Before release, an eligible, authorized developer needs to verify login, Redis transactions, post creation and installation, expanded navigation, and device behavior in Reddit's own webviews. Configure a moderator post-creation action or use an authorized test-post setup at that stage. No platform account, installation, publication, or submission is part of this conversion.
- **Leaderboard integrity.** Recalculating IoU rejects arbitrary numeric scores, but a modified client can construct a board mask. Treat rankings as casual during testing. For a competitive public board, add independently verified stroke replay and meaningful submission limits. The server closes scoring for the old challenge at midnight UTC, including runs that straddle midnight.
- **Score data.** The standalone browser's saved scores stay in that browser. Local and Reddit score stores start separately. Before opening a Reddit leaderboard, decide retention and implement the required deletion and moderation flow for stored Reddit user data.
- **Artwork.** The eleven runtime PNGs are the game-specific button art made for this project. Canvas silhouettes, snow, and chip effects are handled in code. The older Figma export, submission thumbnails, screenshots, and PSD are outside the runtime. No third-party artwork was identified in the bundled game assets.
- **Audio clearance.** `button-click.mp3`, `while-erasing.mp3`, and `finish-run.mp3` came from the existing game files. Their sources and redistribution terms were unavailable in the project materials I inspected. They are included for local testing. Verify each license or replace the clip before any public Reddit distribution.

## Devvit references

- [Devvit Web architecture](https://developers.reddit.com/docs/capabilities/devvit-web/devvit_web_overview)
- [View modes and entrypoints](https://developers.reddit.com/docs/capabilities/server/launch_screen_and_entry_points/view_modes_entry_points)
- [Devvit Redis storage](https://developers.reddit.com/docs/capabilities/server/redis)
