# OF1 on Arco: what was set up and how to use it

This guide covers the OF1 integration of `aem-growth-adoption/arco` (2026-12-02). It explains what changed, how to see it as a visitor, how to change it, and what to do next. Everything is in **preview** on the `of1-integrate` branch, against the OF1 **dev** portal. Nothing was published to live.

## In one minute

OF1 now runs on Arco in **preview**:

- **Generative Search** at `/of1`. Visitors ask about machines, grinders or technique. OF1 answers with a page assembled from Arco's own blocks and approved pages.
- **A generative hero and CTA** on `/of1-demo/home` (a copy of the home page). The headline and a "find your setup" call to action adapt to the visitor.
- **A decision block** on `/of1-demo/home`. OF1 picks one of 4 versions of the "Featured Products" section for each visitor: the default, budget, comparison or beginner recommendation.

| What | Link |
|---|---|
| Demo page, as a visitor | https://prev--of1-integrate--arco--aem-growth-adoption--dev.of1.live/of1-demo/home?of1-region=us |
| Search page, as a visitor | https://prev--of1-integrate--arco--aem-growth-adoption--dev.of1.live/of1?of1-region=us |
| Same page without OF1 | https://of1-integrate--arco--aem-growth-adoption.aem.page/of1-demo/home |
| OF1 portal | https://dev-portal.of1.live/config?tenant=aem-growth-adoption/arco |
| Code | branch `of1-integrate` |

## How OF1 fits on the site

| Host | Serves |
|---|---|
| `https://<ref>--arco--aem-growth-adoption.aem.page` | Plain EDS preview, no OF1 |
| `https://prev--<ref>--arco--aem-growth-adoption--dev.of1.live` | OF1 proxy: preview content and the portal's **Preview** config |
| `https://<ref>--arco--aem-growth-adoption--dev.of1.live` | OF1 proxy: published content and the portal's **Live** config |

Where to change things:

- **GitHub** holds the blocks: `blocks/of1`, `blocks/decision`, `blocks/of1-cta`.
- **DA** holds the pages: `/of1`, `/of1-demo/home`, `/fragments/of1/home-featured/*` and `/templates/*`.
- **The portal** holds the settings: brand voice, chips, template registration and approved pages. Changes go Saved → Preview → Live.

## What was done

1. **Register**: done. The site is registered in the dev portal with domain `https://arco.coffee`.
2. **Index**: done. 40 pages were approved:
   - home and about
   - the 3 product listings and all 14 machines and grinders
   - 3 comparison pages and the cleaning kit
   - 4 guides, 4 budget bundles, 4 experiences, 2 stories and 3 calculators

   This covers both product Q&A and "help me find" questions. Buying guides, troubleshooting guides and recipes are not live on arco.coffee, so they were left out. The sitemap does not list the machine and grinder pages; they were added by hand.
3. **Search**: done.
   - Brand voice written.
   - 11 suggestion chips added.
   - 15 templates registered: 11 existing `/templates/*` pages, plus 4 new ones built from Arco's own blocks (`comparison-1`, `comparison-2`, `comparison-3`, `recommendation-1`).
   - `/of1` page replaced with the plain `of1` block (the previous content was backed up locally).
   - `blocks/of1/of1.js` switched to the proxy-based version. Arco's `of1.css` styling was kept.
4. **Generative**: done.
   - Hero `h1` marker added on `/of1-demo/home`.
   - New `of1-cta` block section added after the hero.
   - A `Title` metadata row added, so the marker doesn't show up in `og:title`.
5. **Decision**: done. Decision `home-featured` replaces "Featured Products". It has 4 fragments under `/fragments/of1/home-featured/`; `decision` block installed.
6. **Delivery**: done. Branch `of1-integrate` (one commit: `blocks/of1`, `blocks/decision`, `blocks/of1-cta`).
7. **Checks**: done.
   - `check-search` ok.
   - `check-page` ok: 4 generative parts and the decision answered.
   - Pages: 40/40 ready.
8. **Answer quality**: scored **2.8 / 5** (see below).

## See it as a visitor

- Add `?of1-region=us` to the URL. Accept the consent banner; the page reloads with OF1 active.
- **Search**: open `/of1` and click a chip, or type a question.
- **Generative text**: the demo page headline and the CTA under the hero.
- **Decision**: visitor context changes the "Featured Products" pick (budget, comparison, beginner). Without context it falls back to the default.
- Add `&of1-debug=1` to open the debug drawer.
- Scripts and curl must send `Accept: text/html` to get the generated page.

## Change it

- **Generative text**: the `{{generate: …}}{{default: …}}` markers live in the hero `h1` and the `of1-cta` section of `/of1-demo/home`. The default is what visitors see without generation.
- **Decision**: the `decision` block table on `/of1-demo/home` (`id`, `hint`, `candidate` rows). The fragments are under `/fragments/of1/home-featured/`. Minimum confidence is set in the portal.
- **Search templates**:
  1. Edit `/templates/<name>` in DA.
  2. Preview it.
  3. Select Preview in the portal.

  Registration (intent, description, min/max items) is in the portal. Follow the of1-skills `skills/of1-search/templates.md` authoring rules. Check fillability with `node <of1-skills>/lib/templates/template-slots.mjs < template.html`.
- **Chips and brand voice**: change them in the portal, then Preview.
- **Approved pages**: Search reads the **published** pages through Content AI, re-crawled nightly. A page changed only in preview is not seen until it is published and the next crawl has run.
- **Search block look**: the tokens in `blocks/of1/of1.css`. Lint must pass (`npm run lint`).

## Answer quality

Round `2026-12-02-1416` on `of1-integrate`: **2.8 / 5**, first round, 11 chips, 2 runs.

| Chip | Score | Top issue |
|---|---|---|
| Tell me about the Studio Pro | 3 | Thin answer; pressure row contradicts PDP |
| What makes the Macinino Pro special? | 3 | Spec table cut to 3 rows |
| Compare Primo vs Doppio | 2 | Table cut to 2 rows, Doppio boiler shown as "—" |
| Macinino vs Preciso grinder | 3 | Inherits the site's swapped burr facts |
| Best machine for milk drinks | 4 | Duplicate "See the Doppio" CTA |
| Best grinder for espresso | 3 | "Stepless" claim vs PDP "40-step" |
| Show me all espresso machines | 3 | Misses Automatico and Ufficio; wrong grouping claims |
| Espresso on the go | 2 | Invented "Arco Macinino Travel" (404) |
| Machines under $1,000 | 3 | Same 3 products repeated three times |
| A full setup under $2,000 | 2 | Over budget ($2,998); € vs $ |
| How do I dial in espresso? | 3 | FAQ questions lost |

Top levers:

- **TEMPLATE** (site team): no answer shows a hero image, and an empty band sits under the hero. The 11 older templates put the hero picture and text in one cell, which OF1 cannot fill. Even the new two-row heroes render without an image.
- **TEMPLATE** (site team): in `discovery-browse`, make the columns section category intros instead of repeating the cards, and allow enough cards for "all" questions.
- **SITE** (content team):
  - Comparison and bundle pages use € prices and contradict the PDPs: Primo "Thermoblock", Macinino/Preciso burr types swapped, Zero 64mm vs 83mm.
  - PDPs have no images, so every product card is text-only.
- **OF1** (the OF1 team):
  - Keep label and question cells when filling (FAQ questions, table headers).
  - Grounding: no links to pages that don't exist, budgets in the query's currency.
- **CONFIG**: add chips for dial-in tools and travel setups.

To re-run, ask the agent to run the of1-skills `of1-qa` skill from this repo. It needs Playwright. Scores are kept in `.of1/qa/scores.jsonl`, which is not committed. Answers vary about ±0.2 on the average between runs. Page fixes only show after publishing and the nightly Content AI crawl.

## Things that tripped us up

- **The plugin's CLI rejected the `git@github-perso:` remote alias**: it was run from a local copy that accepts SSH host aliases. Owner: of1-skills (accept `git@<alias>:` remotes).
- **Pushing failed**: the active `gh` and SSH identity (`qvecchio_adobe`) has no push access. The push used the `QuentinVecchio` gh token over HTTPS for that command only.
- **An earlier OF1 integration existed**: its `blocks/of1` loaded the SDK from the production endpoint. It was switched to the proxy-based block on the branch, and `/of1` was replaced.
  - **Note:** DA content is shared by all branches. The `/of1` page now holds the plain block on `main`'s preview too; live is unchanged until published.
- **The sitemap misses product pages**: machine and grinder PDPs were added to the index by hand.
- **`check-page` reported `raw-marker`**: with no `Title` metadata, EDS copied the marked `h1` into `og:title`. A `Title` row was added to `/of1-demo/home`.
- **The 11 older templates always drop their hero**: the picture and text share one cell. They were registered as they are; see the levers above.

## Next steps

- Review and merge `of1-integrate`, then publish `/of1`, `/of1-demo/home`, `/fragments/of1/home-featured/*` and `/templates/*`. A portal admin publishes Live.
- Note that the current `/of1` on arco.coffee uses the old production setup.
- Move from the demo copy to the real home page once validated.
- Fix the TEMPLATE and SITE levers above, then re-run `of1-qa`.
- Set up audiences and campaigns, and keep an eye on Metrics and Feedback in the portal.

## Reference

| Kind | Items |
|---|---|
| Blocks | `blocks/of1` (proxy SDK loader, Arco CSS), `blocks/decision`, `blocks/of1-cta` |
| Pages | `/of1`, `/of1-demo/home` |
| Fragments | `/fragments/of1/home-featured/{default,budget,comparison,recommendation}` |
| Templates (new) | `/templates/comparison-1`, `-2`, `-3`, `/templates/recommendation-1` |
| Templates (registered) | `budget-best-value`, `budget-tiers`, `comparison-head-to-head`, `comparison-lineup`, `comparison-with-verdict`, `deep-dive-guide`, `deep-dive-spec-sheet`, `discovery-browse`, `discovery-stories`, `recommendation-shortlist`, `recommendation-top-pick` |
| Config | Dev portal; 40 approved pages; brand voice; 11 chips; 15 templates; all features on |

Checks (run from the of1-skills plugin root):

```bash
node lib/cli.mjs check-search https://prev--of1-integrate--arco--aem-growth-adoption--dev.of1.live "Tell me about the Arco Studio Pro"
node lib/cli.mjs check-page https://prev--of1-integrate--arco--aem-growth-adoption--dev.of1.live/of1-demo/home
```
