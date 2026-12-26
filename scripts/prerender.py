#!/usr/bin/env python3
"""Write the project data into the site: index.html, a page per project, a page per year and the sitemap.

This lets the site work without JavaScript or Supabase, and gives search engines something to read.

Usage: python3 scripts/prerender.py [output directory] [--data snapshot.json]
Without arguments, the published snapshot is used and the files are updated in place.
"""
import argparse
import datetime
import html
import html.parser
import json
import pathlib
import re
import shutil
import urllib.parse
import urllib.request

SOURCE = 'https://nepmcsckxjlpkmnujoma.supabase.co/storage/v1/object/public/portfolio-public-cache/sites/amir-ansarpour/github.json'
SITE = 'https://amiransarpour.ir'
ROOT = pathlib.Path(__file__).resolve().parent.parent
GENERATED = '<!-- Written by scripts/prerender.py'
NEW_TAB = ' target="_blank" rel="noopener noreferrer"'
esc = html.escape


def tag(name, text, cls):
    return f'<{name} class="{cls}">{esc(str(text))}</{name}>'


def when(value):
    return datetime.datetime.fromisoformat(value.replace('Z', '+00:00'))


def short_date(value):
    return when(value).strftime('%b %Y')


def full_date(value):
    date = when(value)
    return f'<time datetime="{date:%Y-%m-%d}">{date:%b} {date.day}, {date.year}</time>'


def web_url(value, base=None):
    """Return an absolute http(s) address, or None."""
    try:
        url = urllib.parse.urljoin(base or '', (value or '').strip())
        parts = urllib.parse.urlsplit(url)
    except ValueError:
        return None
    return url if parts.scheme in ('http', 'https') and parts.netloc else None


def fill(page, key, content):
    pattern = re.compile(rf'(<!-- prerender:{re.escape(key)} -->).*?(<!-- /prerender:{re.escape(key)} -->)', re.S)
    page, found = pattern.subn(lambda match: match[1] + content + match[2], page)
    if found != 1:
        raise ValueError(f'Expected one "{key}" marker, found {found}')
    return page


def fill_json(page, element, value):
    text = json.dumps(value, separators=(',', ':')).replace('<', '\\u003c')
    page, found = re.subn(rf'(id="{element}">).*?(</script>)', lambda match: match[1] + text + match[2], page, flags=re.S)
    if found != 1:
        raise ValueError(f'Expected one #{element}, found {found}')
    return page


# The same three rules are in js/portfolio.js.
def slug(repo):
    return re.sub(r'[^a-z0-9]+', '-', repo['name'].lower())


def status_of(repo, details):
    if repo.get('archived'):
        return 'archived'
    age = datetime.datetime.now(datetime.timezone.utc) - when(repo['pushed_at'])
    return details.get('status') or ('active' if age.days < 90 else 'stable')


def status_text(repo, details):
    release = repo.get('latest_release')
    version = f'{release["tag_name"]}, {short_date(release["published_at"])}' if release else 'No release yet'
    return f'{status_of(repo, details).capitalize()} / {version}'


def meaningful(commit):
    message = commit.get('message') or ''
    return re.search('[a-z]{3}', message, re.I) and not message.startswith('Merge ')


class Readme(html.parser.HTMLParser):
    """Keep the plain parts of a README that GitHub rendered. Everything not listed is dropped."""
    KEPT = set('div section p h1 h2 h3 h4 h5 h6 ul ol li a strong em b i del s code pre blockquote table thead tbody tr th td details summary sup sub'.split())
    IGNORED = set('script style iframe object embed svg form button video audio template'.split())

    def __init__(self, repo):
        super().__init__()
        self.base = f'{repo["html_url"]}/blob/{urllib.parse.quote(repo.get("default_branch") or "main")}/'
        self.out, self.open, self.ignoring = [], [], []

    @staticmethod
    def name(tag_name):
        # The page already has an h1.
        return f'h{min(6, int(tag_name[1]) + 1)}' if re.fullmatch('h[1-6]', tag_name) else tag_name

    def handle_starttag(self, tag_name, attrs):
        attrs = dict(attrs)
        if self.ignoring or tag_name in self.IGNORED:
            if tag_name in self.IGNORED:
                self.ignoring.append(tag_name)
            return
        if tag_name in ('br', 'hr'):
            self.out.append(f'<{tag_name}>')
        elif tag_name == 'img':
            self.image(attrs)
        elif tag_name in self.KEPT:
            extra = ''
            if tag_name == 'a':
                href = web_url(attrs.get('href'), self.base)
                extra = f' href="{esc(href)}"{NEW_TAB}' if href else ''
            self.open.append(tag_name)
            self.out.append(f'<{self.name(tag_name)}{extra}>')

    def image(self, attrs):
        src = web_url(attrs.get('src'), self.base)
        if not src:
            return
        if src.startswith('https://github.com/') and '/blob/' in src:
            src = src.replace('https://github.com/', 'https://raw.githubusercontent.com/', 1).replace('/blob/', '/', 1)
        size, cls = '', 'readme-image'
        if 'img.shields.io' in src or 'img.shields.io' in (attrs.get('data-canonical-src') or ''):
            cls = 'readme-badge'
        elif all((attrs.get(side) or '').isdigit() for side in ('width', 'height')):
            size = f' width="{attrs["width"]}" height="{attrs["height"]}"'
        self.out.append(f'<img class="{cls}" src="{esc(src)}" alt="{esc(attrs.get("alt") or "")}"{size} loading="lazy" decoding="async">')

    def handle_endtag(self, tag_name):
        if self.ignoring:
            if tag_name == self.ignoring[-1]:
                self.ignoring.pop()
        elif tag_name in self.open:
            while self.open:
                last = self.open.pop()
                self.out.append(f'</{self.name(last)}>')
                if last == tag_name:
                    break

    def handle_data(self, data):
        if not self.ignoring:
            self.out.append(esc(data, quote=False))

    def render(self, source):
        self.feed(source)
        self.close()
        while self.open:
            self.out.append(f'</{self.name(self.open.pop())}>')
        return ''.join(self.out)


def star_chart(repo):
    """Stars over time, once there are enough of them to have a shape."""
    dates = [datetime.date.fromisoformat(date) for date in repo.get('star_dates') or []]
    if len(dates) < 3:
        return ''
    # A little room before the first star, so its step shows.
    end = max(datetime.date.today(), dates[-1])
    start = dates[0] - (end - dates[0]) * 0.03
    x = [round((date - start) / (end - start) * 1000, 1) for date in dates]
    y = [round(100 - (index + 1) / len(dates) * 100, 1) for index in range(len(dates))]
    line = 'M0 100' + ''.join(f'H{across}V{up}' for across, up in zip(x, y)) + 'H1000'
    return (f'<figure class="star-chart"><figcaption><span>Stars over time</span><span>{len(dates)} today</span></figcaption>'
            + f'<svg viewBox="0 0 1000 100" preserveAspectRatio="none" role="img" aria-label="From the first star in {dates[0]:%B %Y} to {len(dates)} today"><path d="{line}"/><path d="{line}V100Z"/></svg>'
            + f'<div><span>{dates[0]:%b %Y}</span><span>{end:%b %Y}</span></div></figure>')


def graveyard(meta):
    items = ''.join(f'<li><span>{esc(item["born"])} – {esc(item["died"])}</span><span>{esc(item["name"])}</span><p>{esc(item["text"])}</p></li>' for item in meta.get('graveyard', []))
    return f'<div class="graveyard"><div class="activity-subhead"><h3 class="activity-subheading">Graveyard</h3><span>Ideas that didn\'t make it</span></div><ul>{items}</ul></div>' if items else ''


# The same sentence is in js/activity.js.
def compare(data):
    before = data.get('previous_total')
    if not before:
        return None
    change = round((sum(day['count'] for day in data['contributions']['contributions']) / before - 1) * 100)
    return f'{"−" if change < 0 else "+"}{abs(change):,}% on the year before ({before:,})'


def review_years(data):
    """Years with a page: 2026 and later, once something has happened in them."""
    return [year for year, days in sorted((data.get('history') or {}).items()) if year >= '2026' and any(days)]


def day_name(date):
    return f'{date:%B} {date.day}'


def plural(count, word):
    return f'{count:,} {word}{"" if count == 1 else "s"}'


def year_story(year, data, meta):
    """The numbers of a year: its dates, totals per month and (name, value, note) facts."""
    counts = data['history'][year]
    first = datetime.date(int(year), 1, 1)
    dates = [first + datetime.timedelta(days=index) for index in range(len(counts))]
    total = sum(counts)

    months = [sum(count for date, count in zip(dates, counts) if date.month == month) for month in range(1, 13)]
    best_month = months.index(max(months))
    busiest = counts.index(max(counts))
    streak, longest, last = 0, 0, 0
    for index, count in enumerate(counts):
        streak = streak + 1 if count else 0
        if streak > longest:
            longest, last = streak, index
    weekdays = [sum(count for date, count in zip(dates, counts) if date.weekday() == weekday) for weekday in range(7)]
    weekday = weekdays.index(max(weekdays))
    facts = [('Busiest day', day_name(dates[busiest]), plural(counts[busiest], 'contribution')),
             ('Longest streak', plural(longest, 'day'), f'{day_name(dates[last - longest + 1])} to {day_name(dates[last])}'),
             ('Busiest month', f'{datetime.date(2000, best_month + 1, 1):%B}', f'{months[best_month] / total * 100:.0f}% of the year'),
             ('Favourite weekday', f'{datetime.date(2001, 1, weekday + 1):%A}', plural(weekdays[weekday], 'contribution'))]
    # Each public commit counts for the main language of its repository.
    commits = (data.get('commits_by_year') or {}).get(year, {})
    repos = {repo['name']: repo for repo in visible_projects(data, meta)}
    commits = {name: count for name, count in commits.items() if name in repos}
    languages = {}
    for name, count in commits.items():
        if repos[name].get('language'):
            languages[repos[name]['language']] = languages.get(repos[name]['language'], 0) + count
    if languages:
        language = max(languages, key=languages.get)
        facts.append(('Top language', esc(language), f'{plural(languages[language], "public commit")} in projects mainly written in it'))
        name = max(commits, key=commits.get)
        facts.append(('Most worked on', f'<a href="/projects/{slug(repos[name])}/">{esc(meta["projects"].get(name, {}).get("title", name))}</a>', plural(commits[name], 'public commit')))
    return dates, months, facts


def year_teaser(year, data, meta):
    facts = {name: (value, note) for name, value, note in year_story(year, data, meta)[2]}
    shown = [(name, facts[name]) for name in ('Busiest day', 'Longest streak', 'Top language') if name in facts]
    cells = ''.join(f'<span>{name}<b>{value}</b>{note if name != "Top language" else "by public commits"}</span>' for name, (value, note) in shown)
    return f'<a class="year-teaser" href="/{year}/"><span><strong>{year}<span class="period">.</span></strong><span>See the whole year</span></span>{cells}</a>'


def render_year(template, year, data, meta):
    counts = data['history'][year]
    dates, months, facts = year_story(year, data, meta)
    total = sum(counts)
    finished = dates[-1] == datetime.date(int(year), 12, 31)
    best_month = months.index(max(months))
    bars = ''.join(f'<li{" class=is-best" if index == best_month else ""} style="--share:{count / max(months):.3f}"><b>{count:,}</b><i></i><span>{datetime.date(2000, index + 1, 1):%b}</span></li>' for index, count in enumerate(months))
    before = sum(data['history'].get(str(int(year) - 1), []))
    description = f'{plural(total, "contribution")} on GitHub in {year}. The busiest day, the longest streak and the top language.'
    others = [other for other in review_years(data) if other != year]
    share = 'img/share/year.jpg'
    values = {
        'year': year, 'title': f'{year} on GitHub', 'description': description, 'url': f'{SITE}/{year}/', 'share': f'{SITE}/{share if (ROOT / share).exists() else "img/og.png"}',
        'total': f'{total:,}', 'caption': f'contributions in {year}' if finished else f'contributions so far, up to {day_name(dates[-1])}',
        'side': ''.join(f'<div><dt>{name}</dt><dd>{value}</dd></div>' for name, value in [('Active days', f'{sum(map(bool, counts))} of {len(counts)}'), ('Average', f'{total / len(counts):.1f} a day'), (f'In {int(year) - 1}', f'{before:,}')]),
        'bars': bars, 'facts': ''.join(f'<div><dt>{name}</dt><dd>{value}</dd><dd>{note}</dd></div>' for name, value, note in facts),
        'others': f'<nav class="project-next" aria-label="Other years"><span>Another year</span>{" ".join(f"""<a href="/{other}/">{other}</a>""" for other in others)}</nav>' if others else '',
        'now': str(datetime.date.today().year),
    }
    return re.sub(r'{{(\w+)}}', lambda match: values[match[1]], template)


def visible_projects(data, meta):
    repos = [repo for repo in data['repos'] if repo['name'] not in meta['hidden']]
    repos.sort(key=lambda repo: repo.get('pushed_at') or '', reverse=True)
    repos.sort(key=lambda repo: -repo['stargazers_count'])
    return repos


def describe(repo, details):
    return details.get('description') or repo.get('description') or ''


def shares(sizes):
    total = sum(sizes.values()) or 1
    return [(name, f'{size / total * 100:.1f}%') for name, size in sorted(sizes.items(), key=lambda item: -item[1])]


def picture(image, lazy=False):
    return f'<img src="/{esc(image["src"])}" alt="{esc(image["alt"])}" width="{image["width"]}" height="{image["height"]}"' + (' loading="lazy"' if lazy else '') + ' decoding="async" />'


def story(details):
    if 'problem' not in details:
        return ''
    return f'<dl class="story"><dt>Problem</dt><dd>{esc(details["problem"])}</dd><dt>Solution</dt><dd>{esc(details["solution"])}</dd></dl>'


def project_row(repo, details):
    title = tag('span', repo['name'], 'project-name')
    if describe(repo, details):
        title += tag('span', describe(repo, details), 'project-description')
    title += tag('span', status_text(repo, details), f'project-status is-{status_of(repo, details)}')
    return (f'<a class="project-row" href="/projects/{slug(repo)}/">' + tag('span', short_date(repo['pushed_at']), 'date')
            + f'<span class="project-title">{title}</span>' + tag('span', repo.get('language') or 'N/A', 'language')
            + tag('span', repo['stargazers_count'], 'stars') + '</a>')


def featured(repo, details):
    url = f'/projects/{slug(repo)}/'
    images = details['images']
    pair = ' featured-shot-pair' if len(images) > 1 else ''
    side = esc(details['note']) if 'note' in details else f'<span data-stars="{esc(repo["name"])}">{repo["stargazers_count"]:,}</span> stars'
    return (f'<article class="featured"><a class="featured-shot{pair}" href="{url}" tabindex="-1" aria-hidden="true">'
            + ''.join(picture({**image, 'alt': ''}, lazy=True) for image in images)
            + f'</a><div class="featured-copy"><h3><a href="{url}">{esc(details.get("title", repo["name"]))}</a></h3>{story(details)}'
            + f'<p class="featured-links"><a href="{url}">Read more</a><a href="{esc(repo["html_url"])}"{NEW_TAB}>View on GitHub</a><span>{side}</span></p></div></article>')


def render_index(page, data, meta):
    everything = data['repos']
    repos = visible_projects(data, meta)
    projects = meta['projects']
    by_name = {repo['name']: repo for repo in repos}
    tools, totals = {}, {}
    for repo in repos:
        for language, size in (repo.get('languages') or {}).items():
            totals[language] = totals.get(language, 0) + size
    for name, project in projects.items():
        if name in by_name:
            for tool in project.get('tools', []):
                tools.setdefault(tool, []).append(by_name[name])
    tool_items = []
    for tool, users in tools.items():
        links = ', '.join(f'<a href="/projects/{slug(repo)}/">{esc(repo["name"])}</a>' for repo in users)
        tool_items.append(f'<li class="tool">{tag("span", tool, "tool-name")}<span class="tool-projects">{links}</span></li>')
    languages = ['<div class="stack-item">' + tag('span', language, 'stack-name') + tag('span', share, 'stack-value')
                 + f'<span class="stack-track" aria-hidden="true"><span class="stack-fill" style="width:{share}"></span></span></div>' for language, share in shares(totals)]
    highlights = [repo for repo in repos if projects.get(repo['name'], {}).get('featured')]

    page = fill(page, 'featured', ''.join(featured(repo, projects[repo['name']]) for repo in highlights))
    page = fill(page, 'projects', ''.join(project_row(repo, projects.get(repo['name'], {})) for repo in repos))
    page = fill(page, 'tools', ''.join(tool_items))
    page = fill(page, 'languages', ''.join(languages))
    page = fill(page, 'count', f'{len(repos)} project{"" if len(repos) == 1 else "s"}')
    page = fill(page, 'contributions', f'{sum(day["count"] for day in data["contributions"]["contributions"]):,}')
    page = fill(page, 'graveyard', graveyard(meta))
    if compare(data):
        page = fill(page, 'compare', compare(data))
    if review_years(data):
        year = review_years(data)[-1]
        page = fill(page, 'year-nav', f'<a href="/{year}/">{year}</a>')
        page = fill(page, 'year', year_teaser(year, data, meta))
    page = fill(page, 'repos', str(len(everything)))
    page = fill(page, 'stars', f'{sum(repo["stargazers_count"] for repo in everything):,}')
    page = fill(page, 'forks', f'{sum(repo["forks_count"] for repo in everything):,}')
    page = fill(page, 'followers', f'{data["profile"]["followers"]:,}')
    commits = [(commit, repo) for repo in repos for commit in repo.get('recent_commits') or [] if meaningful(commit)]
    if commits:
        commit, repo = max(commits, key=lambda item: item[0]['date'])
        page = fill(page, 'latest', f'<a id="latest-commit" href="{esc(commit["html_url"])}"{NEW_TAB}>{esc(commit["message"])}</a>'
                    + f'<span>in <a id="latest-project" href="/projects/{slug(repo)}/">{esc(repo["name"])}</a></span>'
                    + full_date(commit['date']).replace('<time', '<time id="latest-time"'))
    page = fill_json(page, 'project-pages', [slug(repo) for repo in repos])
    if data.get('commit_hours'):
        page = fill_json(page, 'commit-hours', data['commit_hours'])
    return page


def render_project(template, repo, following, meta, output):
    details = meta['projects'].get(repo['name'], {})
    title = details.get('title', repo['name'])
    description = describe(repo, details) or f'{title}, an open-source project by Amir Ansarpour.'
    url = f'{SITE}/projects/{slug(repo)}/'
    share = f'img/share/{slug(repo)}.jpg'
    share = f'{SITE}/{share if (output / share).exists() else "img/og.png"}'

    links = [f'<a href="{esc(repo["html_url"])}"{NEW_TAB}>View on GitHub</a>']
    homepage = web_url(repo.get('homepage'))
    if homepage and urllib.parse.urlsplit(homepage).netloc.lower() != urllib.parse.urlsplit(SITE).netloc:
        links.append(f'<a href="{esc(homepage)}"{NEW_TAB}>Visit website</a>')
    release = repo.get('latest_release')
    for asset in (release or {}).get('assets') or []:
        if web_url(asset.get('browser_download_url')):
            links.append(f'<a href="{esc(asset["browser_download_url"])}">Download {esc(asset.get("name") or "file")}</a>')

    status = status_of(repo, details)
    facts = [('Status', tag('span', status.capitalize(), f'project-status is-{status}')),
             ('Latest release', f'<a href="{esc(release["html_url"])}"{NEW_TAB}>{esc(release["tag_name"])}</a>, {full_date(release["published_at"])}' if release else 'None yet'),
             ('Last updated', full_date(repo['pushed_at'])), ('Stars', f'{repo["stargazers_count"]:,}'), ('Forks', f'{repo["forks_count"]:,}')]
    if details.get('tools'):
        facts.append(('Built with', '<br>'.join(map(esc, details['tools']))))
    if repo.get('languages'):
        facts.append(('Languages', '<br>'.join(f'{esc(name)} {share_}' for name, share_ in shares(repo['languages']))))
    others = [person for person in repo.get('contributors') or [] if (person.get('login') or '').lower() not in ('', 'amiransarpour')]
    if others:
        facts.append(('Contributors', '<br>'.join(f'<a href="{esc(person["html_url"])}"{NEW_TAB}>{esc(person["login"])}</a>' for person in others)))

    images = details.get('images', [])
    shots = ''
    if images:
        note = f'<figcaption>{esc(details["note"])}</figcaption>' if 'note' in details else ''
        shots = f'<figure class="project-shots{" project-shots-pair" if len(images) > 1 else ""}"><div>{"".join(map(picture, images))}</div>{note}</figure>'
    readme = Readme(repo).render(repo['readme_html']) if repo.get('readme_html') else ''
    if readme:
        readme = f'<section class="readme" aria-label="README"><p class="readme-heading">README</p>{readme}</section>'
    commits = [commit for commit in repo.get('recent_commits') or [] if meaningful(commit)]
    changes = ''
    if commits:
        rows = ''.join(f'<li><a href="{esc(commit["html_url"])}"{NEW_TAB}>{esc(commit["message"])}</a>{full_date(commit["date"])}</li>' for commit in commits)
        changes = f'<section class="project-changes"><h2>Recent changes</h2><ul>{rows}</ul></section>'
    jsonld = {'@context': 'https://schema.org', '@type': 'SoftwareSourceCode', 'name': title, 'description': description, 'url': url, 'codeRepository': repo['html_url'],
              'image': share, 'dateModified': repo['pushed_at'], 'programmingLanguage': [name for name, _ in shares(repo.get('languages') or {})],
              'author': {'@type': 'Person', 'name': 'Amir Ansarpour', 'url': 'https://ansarpour.me/'}}
    values = {
        'title': esc(title), 'description': esc(description), 'url': url, 'share': share,
        'jsonld': json.dumps(jsonld, ensure_ascii=False).replace('<', '\\u003c'),
        'long': ' class="is-long"' if len(title) > 14 else '', 'heading': re.sub(r'([._-])', r'\1<wbr>', esc(title)),
        'links': ''.join(links), 'shots': shots, 'facts': ''.join(f'<div><dt>{name}</dt><dd>{value}</dd></div>' for name, value in facts),
        'story': story(details), 'stars': star_chart(repo), 'readme': readme, 'changes': changes, 'year': str(datetime.date.today().year),
        'next': esc(meta['projects'].get(following['name'], {}).get('title', following['name'])), 'next_url': f'/projects/{slug(following)}/',
    }
    return re.sub(r'{{(\w+)}}', lambda match: values[match[1]], template)


def render_sitemap(repos, years):
    newest = max(repo['pushed_at'] for repo in repos)[:10]
    pages = [(f'{SITE}/', newest)] + [(f'{SITE}/projects/{slug(repo)}/', repo['pushed_at'][:10]) for repo in repos]
    pages += [(f'{SITE}/{year}/', min(newest, f'{year}-12-31')) for year in years]
    urls = ''.join(f'  <url>\n    <loc>{url}</loc>\n    <lastmod>{date}</lastmod>\n  </url>\n' for url, date in pages)
    return f'<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n{urls}</urlset>\n'


def main():
    parser = argparse.ArgumentParser(description=__doc__.split('\n')[0])
    parser.add_argument('output', nargs='?', type=pathlib.Path, default=ROOT)
    parser.add_argument('--data', type=pathlib.Path, help='a local copy of the snapshot')
    options = parser.parse_args()
    if options.data:
        data = json.loads(options.data.read_text(encoding='utf-8'))
    else:
        request = urllib.request.Request(SOURCE, headers={'User-Agent': 'amir-portfolio-cache/1.0'})
        with urllib.request.urlopen(request, timeout=30) as response:
            data = json.load(response)
    output = options.output.resolve()
    page = (ROOT / 'index.html').read_text(encoding='utf-8')
    template = (ROOT / 'scripts/project.html').read_text(encoding='utf-8')
    meta = json.loads(re.search(r'id="project-meta">(.*?)</script>', page, re.S)[1])
    repos = visible_projects(data, meta)

    # Everything is rendered before anything is written, so an error leaves the site as it was.
    files = {'index.html': render_index(page, data, meta), 'sitemap.xml': render_sitemap(repos, review_years(data))}
    for index, repo in enumerate(repos):
        files[f'projects/{slug(repo)}/index.html'] = render_project(template, repo, repos[(index + 1) % len(repos)], meta, output)
    year_template = (ROOT / 'scripts/year.html').read_text(encoding='utf-8')
    for year in review_years(data):
        files[f'{year}/index.html'] = render_year(year_template, year, data, meta)
    for old in (output / 'projects').glob('*/index.html'):
        if str(old.relative_to(output)) not in files and GENERATED in old.read_text(encoding='utf-8')[:200]:
            shutil.rmtree(old.parent)
    for name, text in files.items():
        (output / name).parent.mkdir(parents=True, exist_ok=True)
        (output / name).write_text(text, encoding='utf-8')
    print(f'Prerendered {len(repos)} projects into {output}')


if __name__ == '__main__':
    main()
