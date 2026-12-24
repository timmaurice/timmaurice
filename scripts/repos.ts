import type { Repository } from '@/types';
import { GITHUB_USERNAME, EXCLUDED_REPOS } from '@/config';

const GITHUB_API = 'https://api.github.com';
const RAW_URL = `https://raw.githubusercontent.com/${GITHUB_USERNAME}`;
const BRANDS_URL =
  'https://raw.githubusercontent.com/home-assistant/brands/master/custom_integrations';
const BRANDS_DOMAINS_URL = 'https://brands.home-assistant.io/domains.json';
const HA_TOPICS = ['home-assistant', 'homeassistant', 'hacs'];
const PAGE_SIZE = 100;

/**
 * Fetches JSON and throws on any failure: a failed run keeps the page that is already
 * deployed, while a skipped error would publish wrong numbers for a day.
 *
 * @param {string} url The URL to fetch.
 * @returns {Promise<T>} The parsed body.
 */
async function getJson<T>(url: string): Promise<T> {
  // Set in the deploy workflow; without it GitHub allows 60 requests per hour.
  const token = import.meta.env.GITHUB_TOKEN;
  const headers: Record<string, string> =
    token && url.startsWith(GITHUB_API) ? { Authorization: `Bearer ${token}` } : {};
  const response = await fetch(url, { headers, signal: AbortSignal.timeout(15_000) });
  if (!response.ok) throw new Error(`${url}: HTTP ${response.status}`);
  return response.json();
}

/**
 * Fetches every page of a GitHub list.
 *
 * @param {string} url The list URL without a query string.
 * @returns {Promise<T[]>} All items.
 */
async function getAllPages<T>(url: string): Promise<T[]> {
  const items: T[] = [];
  for (let page = 1; ; page++) {
    const batch = await getJson<T[]>(`${url}?per_page=${PAGE_SIZE}&page=${page}`);
    items.push(...batch);
    if (batch.length < PAGE_SIZE) return items;
  }
}

/**
 * Lists the relative paths where an icon or screenshot may live, in priority order.
 *
 * @param {string} repoName Repository name, used to tell cards from integrations.
 * @param {'icon' | 'screenshot'} type Whether to look for an 'icon' or a 'screenshot'.
 * @returns {string[]} Candidate paths relative to the repository root.
 */
export function imageCandidates(repoName: string, type: 'icon' | 'screenshot'): string[] {
  const isCard = repoName.includes('-card') || repoName.includes('lovelace-');
  const domain = repoName.replace('lovelace-', '').replace('-card', '');

  const names = type === 'icon' ? ['icon', 'logo'] : ['screenshot', 'preview', 'image'];
  const paths = isCard
    ? ['', 'assets/', 'images/']
    : [
        `custom_components/${domain}/brand/`,
        `custom_components/${domain.replace(/-/g, '')}/brand/`,
        '',
        'branding/',
        'frontend/',
      ];

  return paths.flatMap((path) =>
    names.flatMap((name) => ['.png', '.jpg'].map((ext) => `${path}${name}${ext}`)),
  );
}

interface Release {
  published_at: string | null;
  draft: boolean;
  prerelease: boolean;
  assets?: { download_count: number }[];
}

/**
 * Returns the publish date of the latest release: the newest stable one, or the newest
 * pre-release when there is no stable release. Drafts are ignored.
 *
 * @param {Release[]} releases Releases, newest first (as the GitHub API returns them).
 * @returns {string | undefined} ISO timestamp, or undefined without any published release.
 */
export function latestReleaseDate(releases: Release[]): string | undefined {
  const published = releases.filter((release) => !release.draft && release.published_at);
  return (
    (published.find((release) => !release.prerelease) ?? published[0])?.published_at ?? undefined
  );
}

/**
 * Fetches everything the page shows about one repository.
 *
 * @param {Repository} repo The repository as the GitHub API returns it.
 * @param {Set<string>} brandDomains Domains with an icon in home-assistant/brands.
 * @returns {Promise<Repository>} Only the fields the page needs.
 */
async function describeRepo(repo: Repository, brandDomains: Set<string>): Promise<Repository> {
  const api = `${GITHUB_API}/repos/${GITHUB_USERNAME}/${repo.name}`;
  const raw = `${RAW_URL}/${repo.name}/${repo.default_branch}`;
  const [releases, listing] = await Promise.all([
    getAllPages<Release>(`${api}/releases`),
    getJson<{ tree: { path: string }[] }>(`${api}/git/trees/${repo.default_branch}?recursive=1`),
  ]);
  const files = new Set(listing.tree.map((file) => file.path));
  const hacs = files.has('hacs.json') ? await getJson<{ name?: string }>(`${raw}/hacs.json`) : {};

  const findImage = (type: 'icon' | 'screenshot') => {
    const path = imageCandidates(repo.name, type).find((candidate) => files.has(candidate));
    return path && `${raw}/${path}`;
  };
  const domain = repo.name.replace('lovelace-', '').replace('-card', '');

  return {
    id: repo.id,
    name: repo.name,
    description: repo.description,
    html_url: repo.html_url,
    stargazers_count: repo.stargazers_count,
    updated_at: repo.updated_at,
    topics: repo.topics,
    default_branch: repo.default_branch,
    hacs_name: hacs.name,
    released_at: latestReleaseDate(releases),
    download_count: releases
      .flatMap((release) => release.assets ?? [])
      .reduce((total, asset) => total + asset.download_count, 0),
    icon_url: brandDomains.has(domain) ? `${BRANDS_URL}/${domain}/icon.png` : findImage('icon'),
    screenshot_url: findImage('screenshot'),
  };
}

/**
 * Fetches all Home Assistant repositories of the configured user with their release
 * data and images. Archived repos are retired and leave the store on their own.
 *
 * @returns {Promise<Repository[]>} The repositories the page lists.
 */
export async function fetchRepositories(): Promise<Repository[]> {
  const [all, brands] = await Promise.all([
    getAllPages<Repository>(`${GITHUB_API}/users/${GITHUB_USERNAME}/repos`),
    getJson<{ custom: string[] }>(BRANDS_DOMAINS_URL),
  ]);
  const brandDomains = new Set(brands.custom);
  return Promise.all(
    all
      .filter(
        (repo) =>
          !repo.archived &&
          !EXCLUDED_REPOS.includes(repo.name) &&
          repo.topics?.some((topic) => HA_TOPICS.includes(topic)),
      )
      .map((repo) => describeRepo(repo, brandDomains)),
  );
}
