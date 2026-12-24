const { constants } = require('node:fs');
const fs = require('node:fs/promises');
const path = require('node:path');
const { buffer } = require('node:stream/consumers');

const maxManifestBytes = 64 * 1024;

async function readProject(appsPath, id) {
  try {
    const file = await fs.open(
      path.join(appsPath, id, 'manifest.json'),
      constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK,
    );
    try {
      if (!(await file.stat()).isFile()) return null;

      const contents = await buffer(file.createReadStream({ end: maxManifestBytes, autoClose: false }));
      if (contents.length > maxManifestBytes) return null;
      const manifest = JSON.parse(contents.toString('utf8'));
      if (manifest?.schemaVersion === 1 && manifest.id === id &&
          manifest.entry === 'index.html' && typeof manifest.name === 'string' &&
          manifest.name.trim()) {
        return manifest.name.trim();
      }
    } finally {
      await file.close();
    }
  } catch (error) {
    // A missing, unreadable or malformed manifest should not hide other projects.
    if (!(error instanceof SyntaxError) && !error.code) throw error;
  }
  return null;
}

async function listProjects(folder) {
  const workspace = await fs.readdir(folder, { withFileTypes: true });
  const apps = workspace.find((entry) => entry.name === 'apps');
  if (!apps) return [];
  if (!apps.isDirectory()) throw new Error('Expected an apps directory');

  const appsPath = path.join(folder, 'apps');
  const entries = await fs.readdir(appsPath, { withFileTypes: true });
  const projects = [];
  for (const entry of entries) {
    if (!entry.isDirectory() || !/^[a-z0-9-]+$/.test(entry.name)) continue;
    const name = await readProject(appsPath, entry.name);
    if (name) projects.push(name);
  }
  return projects.sort((first, second) => first.localeCompare(second));
}

module.exports = { listProjects };
