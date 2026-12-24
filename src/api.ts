import type { Repository } from '@/types';

/**
 * Loads the repositories. The deploy workflow writes them to repos.json once a day
 * (see scripts/repos.ts), so visitors need no request to the GitHub API.
 *
 * @returns {Promise<Repository[]>} The repositories the page lists.
 */
export async function loadRepositories(): Promise<Repository[]> {
  const response = await fetch(`${import.meta.env.BASE_URL}repos.json`);
  if (!response.ok) throw new Error(`Could not load the project list (HTTP ${response.status}).`);
  return response.json();
}
