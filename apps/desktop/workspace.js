const { constants } = require('node:fs');
const fs = require('node:fs/promises');
const path = require('node:path');
const { buffer } = require('node:stream/consumers');

const maxManifestBytes = 64 * 1024;
const maxEntryBytes = 4 * 1024 * 1024;
const projectId = /^[a-z0-9-]+$/;
const entryName = 'index.html';

function childPath(directory, name) {
  // On Linux this resolves relative to the open directory, even if it is renamed.
  return path.join('/proc/self/fd', String(directory.fd), name);
}

async function openDirectory(filename, operation) {
  const directory = await fs.open(filename, constants.O_RDONLY | constants.O_DIRECTORY | constants.O_NOFOLLOW);
  try {
    return await operation(directory);
  } finally {
    await directory.close();
  }
}

async function readFile(directory, name, limit) {
  const file = await fs.open(childPath(directory, name),
    constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
  try {
    const stat = await file.stat();
    if (!stat.isFile() || stat.nlink !== 1 || stat.size > limit) {
      throw new Error('Expected a regular file within the size limit');
    }
    const contents = await buffer(file.createReadStream({ end: limit, autoClose: false }));
    if (contents.length > limit) throw new Error('File exceeds the size limit');
    return contents;
  } finally {
    await file.close();
  }
}

async function readProject(directory, id) {
  const manifest = JSON.parse((await readFile(directory, 'manifest.json', maxManifestBytes)).toString('utf8'));
  if (manifest?.schemaVersion !== 1 || manifest.id !== id || manifest.entry !== entryName ||
      typeof manifest.name !== 'string' || !manifest.name.trim()) {
    throw new Error('Invalid project manifest');
  }
  return { id, name: manifest.name.trim() };
}

async function withApps(folder, operation) {
  if (process.platform !== 'linux') throw new Error('Expected a Linux workspace');
  // The explicitly selected workspace may itself be reached via a symlink.
  return openDirectory(await fs.realpath(folder), (root) => openDirectory(childPath(root, 'apps'), operation));
}

async function listProjects(folder) {
  try {
    return await withApps(folder, async (apps) => {
      const entries = await fs.readdir('/proc/self/fd/' + apps.fd, { withFileTypes: true });
      const projects = [];
      for (const entry of entries) {
        if (!entry.isDirectory() || !projectId.test(entry.name)) continue;
        try {
          projects.push(await openDirectory(childPath(apps, entry.name),
            (directory) => readProject(directory, entry.name)));
        } catch {
          // A project may disappear or have an invalid manifest while listing.
        }
      }
      return projects.sort((first, second) => first.name.localeCompare(second.name));
    });
  } catch (error) {
    if (error.code === 'ENOENT' && error.path?.endsWith('/apps')) return [];
    throw error;
  }
}

async function readProjectEntry(folder, id) {
  if (typeof id !== 'string' || !projectId.test(id)) throw new Error('Invalid project ID');
  return withApps(folder, (apps) => openDirectory(childPath(apps, id), async (directory) => {
    const project = await readProject(directory, id);
    return { ...project, html: await readFile(directory, entryName, maxEntryBytes) };
  }));
}

module.exports = { listProjects, readProjectEntry };
