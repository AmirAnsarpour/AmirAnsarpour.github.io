#!/usr/bin/env python3
"""Collect the public GitHub data that the site shows, and write it to data/github.json."""
import concurrent.futures
import datetime
import json
import os
import pathlib
import re
import subprocess
import sys
import urllib.error
import urllib.parse
import urllib.request
import zoneinfo

OWNER = 'AmirAnsarpour'
SITE = 'https://amiransarpour.ir'
OUTPUT = pathlib.Path(__file__).resolve().parent.parent / 'data/github.json'
GITHUB_TOKEN = os.environ.get('GITHUB_TOKEN', '')
# Can read the owner's private repositories. Only used by top_languages().
STATS_TOKEN = os.environ.get('STATS_TOKEN', '')


def get(url, *, github=False, accept='application/json', optional_404=False, body=None):
    headers = {'User-Agent': 'amir-portfolio-cache/1.0', 'Accept': accept}
    if github and GITHUB_TOKEN:
        headers['Authorization'] = 'Bearer ' + GITHUB_TOKEN
    try:
        with urllib.request.urlopen(urllib.request.Request(url, data=body, headers=headers), timeout=30) as res:
            return res.read().decode('utf-8')
    except urllib.error.HTTPError as exc:
        if optional_404 and exc.code == 404:
            return None
        raise


def github(path, *, accept='application/vnd.github+json', optional_404=False):
    return get('https://api.github.com/' + path, github=True, accept=accept, optional_404=optional_404)


def graphql(query):
    result = json.loads(get('https://api.github.com/graphql', github=True, body=json.dumps({'query': query}).encode()))
    if result.get('errors'):
        raise ValueError(result['errors'][0].get('message'))
    return result['data']


def previous_snapshot():
    """The data that is online now. What it doesn't have comes from the copy in the repository."""
    previous = {}
    for read in (lambda: OUTPUT.read_text(encoding='utf-8'), lambda: get(f'{SITE}/data/github.json')):
        try:
            previous.update(json.loads(read()))
        except (OSError, ValueError):
            pass
    return previous


def optional_json(path, fallback, *, empty_statuses=()):
    """Keep older optional data when an endpoint is temporarily unavailable."""
    try:
        response = github(path)
        if not response and 204 in empty_statuses:
            return []
        return json.loads(response)
    except urllib.error.HTTPError as exc:
        if exc.code in empty_statuses:
            return None if 404 in empty_statuses else []
        print(f'Optional GitHub data unavailable: {path} ({exc.code})', file=sys.stderr)
    except (OSError, ValueError) as exc:
        print(f'Optional GitHub data unavailable: {path} ({type(exc).__name__})', file=sys.stderr)
    return fallback


def repository_contributors(path, fallback):
    contributors = []
    try:
        page = 1
        while True:
            response = github(f'{path}/contributors?per_page=100&page={page}')
            batch = json.loads(response) if response else []
            if not isinstance(batch, list):
                raise ValueError('Invalid contributors')
            contributors.extend({key: contributor.get(key) for key in ('login', 'html_url', 'avatar_url', 'contributions')} for contributor in batch if isinstance(contributor, dict))
            if len(batch) < 100:
                return contributors
            page += 1
    except (OSError, ValueError) as exc:
        print(f'Contributors unavailable: {path} ({type(exc).__name__})', file=sys.stderr)
        return fallback


def commit_stats(repos, previous):
    """Count the owner's public commits, by weekday (Sunday first) and hour, and by year and repository. All in Tehran time."""
    hours = [[0] * 24 for _ in range(7)]
    years = {}
    tehran = zoneinfo.ZoneInfo('Asia/Tehran')
    try:
        for repo in repos:
            page = 1
            while True:
                try:
                    batch = json.loads(github(f"repos/{repo['full_name']}/commits?author={OWNER}&per_page=100&page={page}"))
                except urllib.error.HTTPError as exc:
                    if exc.code == 409:  # empty repository
                        break
                    raise
                for commit in batch:
                    when = datetime.datetime.fromisoformat(commit['commit']['author']['date'].replace('Z', '+00:00')).astimezone(tehran)
                    hours[when.isoweekday() % 7][when.hour] += 1
                    year = years.setdefault(str(when.year), {})
                    year[repo['name']] = year.get(repo['name'], 0) + 1
                if len(batch) < 100:
                    break
                page += 1
    except (OSError, ValueError, KeyError, TypeError) as exc:
        print(f'Commit counts unavailable ({type(exc).__name__})', file=sys.stderr)
        return previous.get('commit_hours'), previous.get('commits_by_year')
    return hours, years


def top_languages(previous):
    """The language of most of the owner's commits, private ones included, as {year: {language, commits, total}}.

    The log and the result are public, so nothing else about a private repository may end up in them.
    """
    known = previous.get('top_languages') or {}
    if not STATS_TOKEN:
        print('::warning::No STATS_TOKEN, using the previous top language')
        return known

    def ask(path):
        request = urllib.request.Request('https://api.github.com/' + path, headers={'User-Agent': 'amir-portfolio-cache/1.0', 'Accept': 'application/vnd.github+json', 'Authorization': 'Bearer ' + STATS_TOKEN})
        with urllib.request.urlopen(request, timeout=30) as response:
            return json.load(response), response.headers.get('Link') or ''

    def commits(repo, year):
        try:
            batch, link = ask(f"repos/{repo['full_name']}/commits?author={OWNER}&since={year}-01-01T00:00:00Z&until={year}-12-31T23:59:59Z&per_page=1")
        except urllib.error.HTTPError as exc:
            if exc.code == 409:  # empty repository
                return 0
            raise
        # With one commit per page, the number of the last page is the count.
        last = re.search(r'[?&]page=(\d+)>; rel="last"', link)
        return int(last[1]) if last else len(batch)

    try:
        repos, page = [], 1
        while True:
            batch = ask(f'user/repos?per_page=100&page={page}')[0]
            repos += batch
            if len(batch) < 100:
                break
            page += 1
        if not any(repo['private'] for repo in repos):
            raise ValueError('the token sees no private repositories')
        result = dict(known)
        this_year = datetime.datetime.now(datetime.timezone.utc).year
        # Last year too, for what was pushed after its last run.
        for year in range(max(2026, this_year - 1), this_year + 1):
            used = [repo for repo in repos if (repo['pushed_at'] or '') >= str(year)]
            with concurrent.futures.ThreadPoolExecutor(4) as pool:
                counts = list(pool.map(lambda repo: commits(repo, year), used))
            languages = {}
            for repo, count in zip(used, counts):
                if repo['language'] and count:
                    languages[repo['language']] = languages.get(repo['language'], 0) + count
            if languages:
                language = max(languages, key=languages.get)
                result[str(year)] = {'language': language, 'commits': languages[language], 'total': sum(counts)}
        return result
    except (OSError, ValueError, KeyError, TypeError) as exc:
        reason = exc.code if isinstance(exc, urllib.error.HTTPError) else type(exc).__name__
        print(f'::warning::Top language unavailable, using the previous one ({reason}). STATS_TOKEN may have expired.')
        return known


def star_dates(path, count, previous):
    """The day of each current star. Stars that were taken back are not in here."""
    dates = []
    try:
        page = 1
        while True:
            batch = json.loads(github(f'{path}/stargazers?per_page=100&page={page}', accept='application/vnd.github.star+json'))
            dates += [star['starred_at'][:10] for star in batch]
            if len(batch) < 100:
                return sorted(dates)
            page += 1
    except (OSError, ValueError, KeyError, TypeError):
        # GitHub doesn't show the list to the workflow's token, only the count. This runs every six
        # hours, so a new star is from today. Which one was taken back is unknown: drop the newest.
        if previous is None:
            return None
        today = datetime.datetime.now(datetime.timezone.utc).date().isoformat()
        return (previous + [today] * (count - len(previous)))[:count]


def contribution_calendar(previous):
    """The calendar of the last year, and the contributions per day for every calendar year, as {year: [January 1, January 2, ...]} up to today."""
    levels = ('NONE', 'FIRST_QUARTILE', 'SECOND_QUARTILE', 'THIRD_QUARTILE', 'FOURTH_QUARTILE')
    now = datetime.datetime.now(datetime.timezone.utc)
    today = now.date().isoformat()
    fields = '{ contributionCalendar { totalContributions weeks { contributionDays { date contributionCount contributionLevel } } } }'

    def days(calendar):
        return [day for week in calendar['contributionCalendar']['weeks'] for day in week['contributionDays'] if day['date'] <= today]

    try:
        first = int(graphql(f'{{ user(login: "{OWNER}") {{ createdAt }} }}')['user']['createdAt'][:4])
        years = ' '.join(f'y{year}: contributionsCollection(from: "{year}-01-01T00:00:00Z", to: "{year}-12-31T23:59:59Z") {fields}' for year in range(first, now.year + 1))
        user = graphql(f'{{ user(login: "{OWNER}") {{ last: contributionsCollection {fields} {years} }} }}')['user']
        last = user.pop('last')
        contributions = {'total': {'lastYear': last['contributionCalendar']['totalContributions']},
                         'contributions': [{'date': day['date'], 'count': day['contributionCount'], 'level': levels.index(day['contributionLevel'])} for day in days(last)]}
        if not contributions['contributions']:
            raise ValueError('Empty calendar')
        return contributions, {name[1:]: [day['contributionCount'] for day in days(calendar)] for name, calendar in user.items()}
    except (OSError, ValueError, KeyError, TypeError) as exc:
        if not previous.get('contributions'):
            raise RuntimeError('Contribution calendar unavailable and no prior calendar exists') from exc
        print(f'::warning::Contribution calendar unavailable, using the previous one ({type(exc).__name__}: {exc})')
        return previous['contributions'], previous.get('history')


def total_before(history, contributions):
    """The total of the same number of days, right before the calendar on the page starts."""
    days = sorted(contributions['contributions'], key=lambda day: day['date'])
    start = datetime.date.fromisoformat(days[0]['date'])
    total = 0
    for offset in range(1, len(days) + 1):
        date = start - datetime.timedelta(days=offset)
        year = (history or {}).get(str(date.year), [])
        index = date.timetuple().tm_yday - 1
        if index >= len(year):
            return None
        total += year[index]
    return total


def build(previous):
    previous_repos = {repo.get('full_name'): repo for repo in previous.get('repos', []) if isinstance(repo, dict)}
    user = json.loads(github(f'users/{OWNER}'))
    if not all(isinstance(user.get(k), int) for k in ('followers', 'following')):
        raise ValueError('Invalid GitHub profile')
    repos = []
    page = 1
    while True:
        batch = json.loads(github(f'users/{OWNER}/repos?type=owner&per_page=100&page={page}'))
        if not isinstance(batch, list):
            raise ValueError('Invalid GitHub repositories')
        for repo in batch:
            if repo.get('private') or repo.get('owner', {}).get('login', '').lower() != OWNER.lower():
                continue
            name = urllib.parse.quote(repo['name'], safe='')
            path = f'repos/{OWNER}/{name}'
            languages = json.loads(github(path + '/languages'))
            if not isinstance(languages, dict):
                raise ValueError('Invalid language data')
            readme = github(path + '/readme', accept='application/vnd.github.html+json', optional_404=True)
            if readme is not None and not readme.lstrip().startswith('<'):
                raise ValueError('Unexpected README format')
            keys = ('name','full_name','html_url','description','language','stargazers_count','forks_count','pushed_at','updated_at','default_branch','homepage','archived')
            item = {key: repo.get(key) for key in keys}
            item.update(languages=languages, readme_html=readme)
            old = previous_repos.get(repo.get('full_name'), {})
            commits = optional_json(path + '/commits?per_page=5', old.get('recent_commits'), empty_statuses=(409,))
            if isinstance(commits, list):
                item['recent_commits'] = [{'message': (commit.get('commit', {}).get('message') or commit.get('message') or '').split('\n', 1)[0], 'date': commit.get('commit', {}).get('committer', {}).get('date') or commit.get('date'), 'html_url': commit.get('html_url')} for commit in commits if isinstance(commit, dict)]
            release = optional_json(path + '/releases/latest', old.get('latest_release', False), empty_statuses=(404,))
            if release is None or isinstance(release, dict):
                item['latest_release'] = None if release is None else {key: release.get(key) for key in ('name', 'tag_name', 'published_at', 'html_url')}
                if release is not None:
                    item['latest_release']['assets'] = [{key: asset.get(key) for key in ('name', 'browser_download_url')} for asset in (release.get('assets') or []) if isinstance(asset, dict)][:12]
            item['star_dates'] = star_dates(path, repo['stargazers_count'], old.get('star_dates'))
            contributors = repository_contributors(path, old.get('contributors'))
            if isinstance(contributors, list):
                item['contributors'] = [{key: contributor.get(key) for key in ('login', 'html_url', 'avatar_url', 'contributions')} for contributor in contributors if isinstance(contributor, dict)]
            repos.append(item)
        if len(batch) < 100:
            break
        page += 1
    starred = []
    try:
        starred_page = 1
        while True:
            batch = json.loads(github(f'users/{OWNER}/starred?per_page=100&page={starred_page}'))
            if not isinstance(batch, list):
                raise ValueError('Invalid starred repositories')
            for repo in batch:
                if isinstance(repo, dict) and not repo.get('private'):
                    starred.append({key: repo.get(key) for key in ('full_name', 'html_url', 'description', 'language', 'stargazers_count')})
            if len(batch) < 100:
                break
            starred_page += 1
    except (OSError, ValueError):
        starred = previous.get('starred')
        print('Starred repositories unavailable; preserving previous public data.', file=sys.stderr)
    events = []
    cutoff = datetime.datetime.now(datetime.timezone.utc) - datetime.timedelta(days=7)
    # The Events API exposes a bounded recent history; page through up to 300 events.
    for event_page in range(1, 4):
        batch = json.loads(github(f'users/{OWNER}/events/public?per_page=100&page={event_page}'))
        if not isinstance(batch, list):
            raise ValueError('Invalid events data')
        for event in batch:
            try:
                when = datetime.datetime.fromisoformat(event.get('created_at', '').replace('Z', '+00:00'))
            except ValueError:
                continue
            if when >= cutoff:
                events.append({'type': event.get('type'), 'created_at': event.get('created_at'), 'repo': {'name': event.get('repo', {}).get('name')}})
        if len(batch) < 100:
            break
    contributions, history = contribution_calendar(previous)
    hours, years = commit_stats(repos, previous)
    return {'version':1, 'updated_at':datetime.datetime.now(datetime.timezone.utc).isoformat(), 'profile':{'followers':user['followers'], 'following':user['following']}, 'repos':repos, 'starred':starred, 'events':events, 'contributions':contributions, 'commit_hours':hours, 'commits_by_year':years, 'top_languages':top_languages(previous), 'history':history, 'previous_total':total_before(history, contributions)}


def main():
    global GITHUB_TOKEN, STATS_TOKEN
    if not GITHUB_TOKEN:
        try:
            GITHUB_TOKEN = subprocess.check_output(['gh','auth','token'], text=True, stderr=subprocess.DEVNULL).strip()
        except (FileNotFoundError, subprocess.CalledProcessError):
            pass
    if not os.environ.get('GITHUB_ACTIONS'):
        STATS_TOKEN = STATS_TOKEN or GITHUB_TOKEN
    previous = previous_snapshot()
    try:
        data = build(previous)
        print(f'Collected {len(data["repos"])} repositories and {len(data["events"])} public events.')
    except Exception as error:
        if not previous:
            raise
        # The site can still be published. It says when its data was updated.
        data = previous
        print(f'::warning::GitHub data unavailable, using the data from {previous["updated_at"]} ({type(error).__name__}: {error})')
    OUTPUT.parent.mkdir(exist_ok=True)
    OUTPUT.write_text(json.dumps(data, ensure_ascii=False, separators=(',', ':')), encoding='utf-8')


if __name__ == '__main__':
    main()
