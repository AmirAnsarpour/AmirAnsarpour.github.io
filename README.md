# Portfolio

My GitHub projects, on a page I like looking at. Live at [amiransarpour.ir](https://amiransarpour.ir/). My main site is [ansarpour.me](https://ansarpour.me/).

Plain HTML, CSS and JavaScript. There is no framework and nothing to install.

```sh
python3 -m http.server
```

## Files

- `index.html`: the front page. The `project-meta` block holds the hand-written details: hidden repositories, titles, descriptions, tools, images, an optional `status`, and the graveyard. A description set there replaces the one from GitHub.
- `projects/` and `2026/`: a page per project and per year. Generated, so edit `scripts/project.html` and `scripts/year.html` instead.
- `js/portfolio.js`: project data, the latest commit and starred projects.
- `js/activity.js`: the calendar, its city and playback, and the working hours.
- `js/hero.js`: the eye, and its trip to the big number.
- `js/dots.js` and `js/footer.js`: turning dots into text, and the last line of the page.
- `js/navigate.js`: the picture that grows when a project opens.
- `js/palette.js`: the ⌘K menu. It keeps a few secrets.
- `js/terminal.js`: press `~`.
- `js/game.js`: the game on the 404 page.
- `js/color-mode.js`: light and dark. The first visit follows the system setting.
- `scripts/refresh-public-cache.py`: collects public GitHub data and uploads it to Supabase Storage.
- `scripts/prerender.py`: writes that data into `index.html`, `projects/`, the year pages and `sitemap.xml`, so the site works without JavaScript or Supabase. Run it after changing `project-meta` or a template. `--data file.json` uses a local snapshot.

A project is archived if its repository is, active if it had a push in the last 90 days, and stable otherwise. Set `status` in `project-meta` to choose yourself. Share images are `img/share/<page name>.jpg`; without one, a page uses `img/og.png`.

## Data

The browser reads one public JSON object, `sites/amir-ansarpour/github.json` in the `portfolio-public-cache` bucket, instead of calling the GitHub API. The bucket is for public data only.

The `Refresh public portfolio cache` workflow updates it every six hours and after each push, using the read-only `GITHUB_TOKEN` and the `SUPABASE_CACHE_SECRET` Actions secret. That secret covers the whole Supabase project, so keep it out of the repository, browser code and shell commands. If an optional source fails, the previous data is kept.

To refresh by hand, run `python3 scripts/refresh-public-cache.py` on a machine where `gh` is signed in, and give it the secret through standard input or the environment.

## Publishing

The same workflow prerenders the page and publishes it, without committing the data. This needs **Settings > Pages > Source** set to **GitHub Actions**. Until then those steps are skipped and GitHub Pages serves the `main` branch, including the last committed prerender.

The Inter font in `fonts/` is under the SIL Open Font License.
