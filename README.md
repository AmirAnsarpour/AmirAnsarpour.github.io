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
- `scripts/refresh-public-cache.py`: collects public GitHub data into `data/github.json`.
- `scripts/prerender.py`: writes that data into `index.html`, `projects/`, the year pages and `sitemap.xml`, so the site works without JavaScript. Run it after changing `project-meta` or a template.

A project is archived if its repository is, active if it had a push in the last 90 days, and stable otherwise. Set `status` in `project-meta` to choose yourself. Share images are `img/share/<page name>.jpg`; without one, a page uses `img/og.png`.

## Data and publishing

The browser reads one file, `data/github.json`, and never calls the GitHub API. It holds public data only.

The `Refresh and publish` workflow collects that data every six hours and after each push, writes it into the pages and publishes the result to GitHub Pages. The data is not committed, so the copy in the repository is only for working locally and as a last resort. The workflow needs no secrets besides the built-in `GITHUB_TOKEN`. If GitHub doesn't answer, the data that is already online is used again.

**Settings > Pages > Source** has to be **GitHub Actions**.

To refresh the local copy, run both scripts on a machine where `gh` is signed in:

```sh
python3 scripts/refresh-public-cache.py
python3 scripts/prerender.py
```

The Inter and Vazirmatn fonts in `fonts/` are under the SIL Open Font License. Vazirmatn is only used for Persian text.
