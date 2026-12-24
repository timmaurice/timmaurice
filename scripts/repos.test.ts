import { describe, it, expect, vi, beforeEach } from 'vitest';
import { fetchRepositories, imageCandidates, latestReleaseDate } from './repos';

const repo = (name: string, extra = {}) => ({
  id: name,
  name,
  topics: ['hacs'],
  default_branch: 'main',
  ...extra,
});

/** Answers each URL by the first key it contains; everything else is an empty list. */
function stubFetch(answers: Record<string, unknown>) {
  const fetchMock = vi.fn(async (url: string) => {
    const key = Object.keys(answers).find((part) => url.includes(part));
    const body = key ? answers[key] : url.includes('/git/trees/') ? { tree: [] } : [];
    if (body === 403) return new Response(null, { status: 403 });
    return Response.json(body);
  });
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}

const tree = (...paths: string[]) => ({ tree: paths.map((path) => ({ path })) });
const brands = (...custom: string[]) => ({ 'domains.json': { custom } });

beforeEach(() => vi.unstubAllGlobals());

describe('fetchRepositories', () => {
  it('keeps only repos with a Home Assistant topic, without excluded and archived ones', async () => {
    stubFetch({
      ...brands(),
      '/users/': [
        repo('lovelace-radar-card'),
        repo('unrelated-repo', { topics: ['javascript'] }),
        repo('Ultra-Vehicle-Card'),
        repo('no-topics-repo', { topics: undefined }),
        repo('lovelace-sea-temperatures-card', { archived: true }),
      ],
    });

    expect((await fetchRepositories()).map((r) => r.name)).toEqual(['lovelace-radar-card']);
  });

  it('counts the downloads of every release, not only of the first page', async () => {
    const page = Array.from({ length: 100 }, () => ({ assets: [{ download_count: 2 }] }));
    stubFetch({
      ...brands(),
      '/users/': [repo('lovelace-radar-card')],
      '/releases?per_page=100&page=1': page,
      '/releases?per_page=100&page=2': [{ assets: [{ download_count: 5 }] }, {}],
    });

    expect((await fetchRepositories())[0].download_count).toBe(205);
  });

  it('fails instead of publishing a repo with missing data', async () => {
    stubFetch({ ...brands(), '/users/': [repo('lovelace-radar-card')], '/releases': 403 });

    await expect(fetchRepositories()).rejects.toThrow('HTTP 403');
  });

  it('takes the icon from brands first, then from the repo', async () => {
    stubFetch({
      ...brands('bergfex', 'skylinewebcams'),
      '/users/': [repo('skyline-webcams'), repo('bergfex')],
      'skyline-webcams/git/trees': tree(
        'custom_components/skylinewebcams/brand/logo.png',
        'custom_components/skylinewebcams/brand/icon.png',
        'image.png',
      ),
      'bergfex/git/trees': tree('custom_components/bergfex/brand/icon.png', 'hacs.json'),
      'bergfex/main/hacs.json': { name: 'Bergfex' },
    });

    const [skyline, bergfex] = await fetchRepositories();

    // "skyline-webcams" is not a brands domain, so the repo's own brand icon wins.
    expect(skyline.icon_url).toMatch(/custom_components\/skylinewebcams\/brand\/icon\.png$/);
    expect(skyline.screenshot_url).toMatch(/skyline-webcams\/main\/image\.png$/);
    expect(bergfex.icon_url).toContain('home-assistant/brands');
    expect(bergfex.screenshot_url).toBeUndefined();
    expect(bergfex.hacs_name).toBe('Bergfex');
  });
});

describe('imageCandidates', () => {
  it('looks in the repo root for cards and in the brand folder first for integrations', () => {
    expect(imageCandidates('lovelace-radar-card', 'icon').slice(0, 2)).toEqual([
      'icon.png',
      'icon.jpg',
    ]);
    expect(imageCandidates('sea-temperatures', 'icon').slice(0, 2)).toEqual([
      'custom_components/sea-temperatures/brand/icon.png',
      'custom_components/sea-temperatures/brand/icon.jpg',
    ]);
    expect(imageCandidates('sea-temperatures', 'icon')).toContain(
      'custom_components/seatemperatures/brand/icon.png',
    );
  });
});

describe('latestReleaseDate', () => {
  const rel = (published_at: string | null, prerelease = false, draft = false) => ({
    published_at,
    prerelease,
    draft,
  });

  it('takes the newest stable release, skipping newer pre-releases and drafts', () => {
    expect(
      latestReleaseDate([
        rel(null, false, true),
        rel('2026-10-05T10:00:00Z', true),
        rel('2026-10-03T10:00:00Z'),
        rel('2026-09-01T10:00:00Z'),
      ]),
    ).toBe('2026-10-03T10:00:00Z');
  });

  it('falls back to the newest pre-release when there is no stable release', () => {
    expect(latestReleaseDate([rel('2026-10-05T10:00:00Z', true)])).toBe('2026-10-05T10:00:00Z');
  });

  it('is undefined without any published release', () => {
    expect(latestReleaseDate([])).toBeUndefined();
    expect(latestReleaseDate([rel(null, false, true)])).toBeUndefined();
  });
});
