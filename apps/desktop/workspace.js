const { randomUUID } = require('node:crypto');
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

const taskDataSchema = 'task-list-v1';

async function readProject(directory, id) {
  const manifest = await readFile(directory, 'manifest.json', maxManifestBytes);
  const fields = JSON.parse(manifest.toString('utf8'));
  if (fields?.schemaVersion !== 1 || fields.id !== id || fields.entry !== entryName ||
      typeof fields.name !== 'string' || !fields.name.trim() ||
      (fields.dataSchema !== undefined && fields.dataSchema !== taskDataSchema)) {
    throw new Error('Invalid project manifest');
  }
  return { id, name: fields.name.trim(), dataSchema: fields.dataSchema, manifest };
}

async function withWorkspace(folder, operation) {
  if (process.platform !== 'linux') throw new Error('Expected a Linux workspace');
  // The explicitly selected workspace may itself be reached via a symlink.
  return openDirectory(await fs.realpath(folder), operation);
}

function withApps(folder, operation) {
  return withWorkspace(folder, (root) => openDirectory(childPath(root, 'apps'), operation));
}

const agentInstructions = `# Workspace instructions

Read [Workspace quick start](README.md) for the application format.

- Put each new project in its own directory under \`apps/\` and use a unique ID.
- Keep the project in that directory. Preserve other projects and the user's data.
- Use self-contained HTML and synthetic examples. Keep credentials and personal information out of project files.
`;

const quickStart = `# AIroppean workspace

1. Write a task in AIroppean and choose **Copy for agent**. Paste the result into your local coding agent.
2. Place the new project in \`apps/<id>/\`. Use lowercase letters, digits and hyphens for the ID. Create \`manifest.json\` with \`schemaVersion\` set to 1, \`id\` equal to the directory name, a display name in \`name\`, and \`entry\` set to \`index.html\`.
3. Create \`index.html\` with inline JavaScript and CSS. The isolated desktop preview opens this single file and blocks network and filesystem access.
4. Back in AIroppean, choose **Refresh projects**, then open the project from the list.

The \`data/\` directory is reserved for user data.
`;

async function instructionExists(filename) {
  try {
    const stat = await fs.lstat(filename);
    if (!stat.isFile()) throw new Error('Expected a regular instruction file');
    return true;
  } catch (error) {
    if (error.code === 'ENOENT') return false;
    throw error;
  }
}

async function createInstruction(root, name, text) {
  const filename = childPath(root, name);
  if (await instructionExists(filename)) return;

  // Stage the complete text before publishing it, then link it without replacing a user file.
  const temporary = childPath(root, '.airoppean-' + randomUUID());
  const file = await fs.open(temporary, 'wx', 0o600);
  try {
    try {
      await file.writeFile(text);
    } finally {
      await file.close();
    }
    await fs.link(temporary, filename);
  } catch (error) {
    if (error.code !== 'EEXIST' || !await instructionExists(filename)) throw error;
  } finally {
    await fs.unlink(temporary);
  }
}

async function ensureDirectory(directory) {
  try {
    await fs.mkdir(directory);
  } catch (error) {
    if (error.code !== 'EEXIST') throw error;
  }
}

async function prepareWorkspace(folder) {
  await withWorkspace(folder, async (root) => {
    for (const name of ['apps', 'data']) {
      const directory = childPath(root, name);
      await ensureDirectory(directory);
      await openDirectory(directory, () => {});
    }

    for (const [name, text] of [['AGENTS.md', agentInstructions], ['README.md', quickStart]]) {
      await createInstruction(root, name, text);
    }
  });
}

function agentPrompt(folder, task) {
  return [
    'Work in this AIroppean workspace: ' + JSON.stringify(folder),
    'Read its AGENTS.md before making changes. If it is missing or linked, ask the user before continuing.',
    'Create a new project under apps/<id>/ with a unique ID using lowercase letters, digits and hyphens.',
    'Write a manifest.json with schemaVersion: 1, id matching the directory name, a display name in name, and entry: "index.html".',
    'Write a self-contained index.html with inline JavaScript and CSS. Preserve other projects and user data.',
    '',
    'Task:',
    task,
  ].join('\n');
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
            async (directory) => {
              const { id, name } = await readProject(directory, entry.name);
              return { id, name };
            }));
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

function readProjectFiles(apps, id) {
  if (typeof id !== 'string' || !projectId.test(id)) throw new Error('Invalid project ID');
  return openDirectory(childPath(apps, id), async (directory) => {
    const project = await readProject(directory, id);
    return { ...project, html: await readFile(directory, entryName, maxEntryBytes) };
  });
}

async function readProjectEntry(folder, id) {
  return withWorkspace(folder, async (root) => {
    const project = await openDirectory(childPath(root, 'apps'), (apps) => readProjectFiles(apps, id));
    const { dev, ino } = await root.stat();
    return { ...project, scope: { folder, dev, ino } };
  });
}

module.exports = {
  agentPrompt, childPath, ensureDirectory, listProjects, openDirectory, prepareWorkspace, readFile,
  readProjectEntry, readProjectFiles, taskDataSchema, withWorkspace,
};
