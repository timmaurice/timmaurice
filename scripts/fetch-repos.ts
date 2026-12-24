// Prints the data of the page as JSON: `bun run data` writes it to public/repos.json.
import { fetchRepositories } from './repos';

console.log(JSON.stringify(await fetchRepositories()));
