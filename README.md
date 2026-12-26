# Housing Calculator

[Open the calculator](https://dzmitrytarashkevich.github.io/housing-calculator/) — no installation needed.

Compare mortgage, rent, and cash purchase offers that share the same savings, income, and monthly housing budget. The starting example is one property with Mortgage and Rent. Add Cash, other properties, or several offers of the same type.

These figures are planning estimates. They are not a mortgage offer, tax return, or legal advice. The model is nominal: inflation does not reduce investment returns or home-price growth. Utility bills are not included. A strategy stops when its portfolio cannot cover a payment; it does not take a new loan. Small differences in your assumptions can change which option finishes ahead.

## Compare offers on equal terms

Open the pencil next to a scenario and click the lock beside a value. For example, lock the term and down payment to compare mortgage rates on the same property. The lock applies to current and future mortgages. Unlock it in the editor or above the comparison to restore each offer’s own value. Rent growth applies only to rental offers. Investment discipline under **Advanced** applies to all scenarios when locked.

The **×** in a column removes the offer from the comparison. **Add scenario** lets you bring it back, permanently delete it after confirmation, or create a new offer.

Compare the cash needed **At signing** with your savings. **First month** shows the housing payment and how much goes into or comes out of the portfolio. Payments can change later.

**Compare two** explains the net worth gap. Move the month slider or select a change of lead to see how much each factor contributes. If a scenario runs out of money, the comparison ends at the last month both could pay.

Select **View analysis** at the bottom of an offer’s column to see its balances and payments. Select a period, then a step below the chart to see its calculation. In the timeline table, use the arrow keys to move and Enter to inspect a value.

## Run locally

Verified with Node 26.15.0 and npm 11.21.3. `.node-version` pins that Node release, and `package.json` accepts the Node 26 line. Vite 8 itself allows a wider range; other Node versions were not checked. Install from the lockfile:

```bash
npm ci
npm run dev
```

Use [http://localhost:5173/](http://localhost:5173/) for live development. Reuse the running Vite server for UI changes. If the port is occupied, the command stops instead of switching ports. Other checks:

```bash
npm test
npm run lint
npm run build
npm run preview
```

`npm run build` writes a static `dist` directory with relative asset paths. The same files can be opened at a domain root or in a subdirectory. `npm run preview` serves that build from the root. To force a prefix instead:

```bash
npm run build -- --base /your-repository/
PAGES_BASE=/your-repository/ npm run build
```

No calculation server is required. The page does not post financial inputs anywhere.

## What is saved

Correct calculator input is saved in this browser by default (`localStorage` on this origin only). The page says when that save exists. Turn **Remember on this device** off on a shared computer: the saved input is deleted, and later edits stay in memory. That off choice is remembered. **Reset** asks for confirmation, restores the neutral demo, and does not change the theme or other sites' keys. The demo is not written immediately on open or immediately after reset. An incomplete draft does not replace the last valid save.

Nothing is stored in the URL, and there is no account or sync. `http://localhost:5173/` and a published address do not share saved input. Paths on one `github.io` host do share one origin, so another page on that host can read these numbers in the same browser profile. A separate domain is the stronger privacy boundary. CSV download is a local file of results, not a copy of the saved profile, and it is not uploaded.

## GitHub Pages

To publish this project or a fork:

1. Submit only reviewed source. The public `main` branch requires a passing CI check. Keep private profiles, notes, exports, and generated `dist` out of Git.
2. In Settings → Pages → Build and deployment, set Source to **GitHub Actions**.
3. Merges and pushes to `main` publish automatically after CI passes. Pull requests and other branches run checks without publishing. To rebuild the current `main` manually, open Actions → **CI** → **Run workflow**.
4. CI runs `npm ci`, `npm audit --audit-level=high`, tests, lint, and the production build. Deployment uses that run's `dist` with relative asset paths and a source link to the exact commit built.

To roll back, revert the release change in `main` and let CI publish the result. Share the site URL to use the calculator without Node. Saved inputs are not part of the link.

## Project layout

```
src/
  ├── components/          # React components
  ├── logic/               # Simulation, validation, and CSV export
  ├── models/types.ts      # Input and result contract
  ├── config/              # Neutral demo, migration, and browser storage
  └── utils/
```

Business rules live in `src/logic/engine.ts`. The neutral demo is `src/config/defaults.ts`. No private profile is loaded.

## Stack

- **React** + **TypeScript**
- **Vite** (build tool)
- **TailwindCSS** (styling)
- **Recharts** (data visualization)
- **Vitest** (testing)

## Documentation

- [SPEC.md](SPEC.md) — requirements, formulas, interface, and [test coverage](SPEC.md#12-автотесты).
- [ARCHITECTURE.md](ARCHITECTURE.md) — modules, contracts, and limits.
- [WORKFLOW_STATE.md](WORKFLOW_STATE.md) — current status, decisions, and open questions.

## License

Copyright © 2025–2026 Housing Calculator contributors. The project's original code is licensed under [GNU GPL version 3 only](LICENSE), without warranty. Dependencies and starter template code retain their own licenses; see the built site's dependency notices and the [build tool notices](public/build-tool-notices.txt).
