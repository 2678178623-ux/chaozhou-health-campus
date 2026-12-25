import { defineConfig } from 'vite';
import { fileURLToPath } from 'node:url';

const [githubOwner, githubRepository] = (process.env.GITHUB_REPOSITORY ?? '').split('/');
const isGitHubUserSite = Boolean(
  githubOwner && githubRepository && githubRepository.toLowerCase() === `${githubOwner}.github.io`.toLowerCase(),
);
const base = githubRepository ? (isGitHubUserSite ? '/' : `/${githubRepository}/`) : '/';

export default defineConfig({
  base,
  build: {
    rollupOptions: {
      input: {
        main: fileURLToPath(new URL('./index.html', import.meta.url)),
        'dorm-027': fileURLToPath(new URL('./dorm-027.html', import.meta.url)),
      },
    },
  },
});
