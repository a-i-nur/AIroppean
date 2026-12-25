const { randomUUID } = require('node:crypto');
const fs = require('node:fs/promises');
const {
  childPath, ensureDirectory, openDirectory, readFile, readProjectFiles, taskDataSchema, withWorkspace,
} = require('./workspace');

const maxDataBytes = 1024 * 1024;
const writes = new Map();
const transfers = new Set();

function projectKey({ dev, ino }, id) {
  return dev + ':' + ino + ':' + id;
}

async function readData(directory, filename) {
  const bytes = await readFile(directory, filename, maxDataBytes);
  const data = JSON.parse(bytes.toString('utf8'));
  if (data?.schemaVersion !== 1 || !Array.isArray(data.tasks)) throw new Error('Invalid task data');

  const ids = new Set();
  for (const task of data.tasks) {
    if (typeof task?.id !== 'string' || !task.id.trim() || ids.has(task.id) ||
        typeof task.title !== 'string' || !task.title.trim() || typeof task.done !== 'boolean') {
      throw new Error('Invalid task record');
    }
    ids.add(task.id);
  }
  return { bytes, data };
}

async function writeNewFile(directory, filename, bytes) {
  const destination = childPath(directory, filename);
  const file = await fs.open(destination, 'wx', 0o600);
  try {
    try {
      await file.writeFile(bytes);
      await file.sync();
    } finally {
      await file.close();
    }
  } catch (error) {
    await fs.unlink(destination);
    throw error;
  }
}

async function replaceData(directory, filename, bytes) {
  const temporary = '.airoppean-' + randomUUID();
  await writeNewFile(directory, temporary, bytes);
  try {
    await fs.rename(childPath(directory, temporary), childPath(directory, filename));
  } catch (error) {
    await fs.unlink(childPath(directory, temporary));
    throw error;
  }
}

function taskRecords({ id, scope }) {
  const filename = id + '.json';
  const key = projectKey(scope, id);

  function withData(operation) {
    return withWorkspace(scope.folder, async (root) => {
      const { dev, ino } = await root.stat();
      if (dev !== scope.dev || ino !== scope.ino) throw new Error('Workspace moved');
      return openDirectory(childPath(root, 'data'), operation);
    });
  }

  return {
    async read() {
      await writes.get(key)?.catch(() => {});
      return withData(async (directory) => {
        const { data } = await readData(directory, filename);
        return data.tasks.map(({ id, title, done }) => ({ id, title, done }));
      });
    },
    setDone(taskId, done) {
      if (typeof taskId !== 'string' || !taskId.trim() || taskId.length > maxDataBytes ||
          typeof done !== 'boolean') throw new Error('Invalid task change');
      const pending = (writes.get(key) ?? Promise.resolve()).catch(() => {}).then(() => withData(async (directory) => {
        const { data } = await readData(directory, filename);
        const task = data.tasks.find((record) => record.id === taskId);
        if (!task) throw new Error('Unknown task');
        if (task.done === done) return;
        task.done = done;
        const bytes = Buffer.from(JSON.stringify(data) + '\n');
        if (bytes.length > maxDataBytes) throw new Error('Task data exceeds the size limit');
        await replaceData(directory, filename, bytes);
      }));
      writes.set(key, pending);
      return pending.finally(() => {
        if (writes.get(key) === pending) writes.delete(key);
      });
    },
  };
}

function pendingStorage() {
  return [...writes.values(), ...transfers];
}

function trackTransfer(transfer) {
  transfers.add(transfer);
  return transfer.finally(() => transfers.delete(transfer));
}

async function readTransfer(folder, selectedId) {
  return withWorkspace(folder, async (root) => {
    const project = await openDirectory(childPath(root, 'apps'), async (apps) => {
      if (selectedId !== undefined) return readProjectFiles(apps, selectedId);
      const entries = await fs.readdir(childPath(apps, '.'));
      if (entries.length !== 1) throw new Error('Expected exactly one exported project');
      return readProjectFiles(apps, entries[0]);
    });

    const key = projectKey(await root.stat(), project.id);
    await writes.get(key)?.catch(() => {});
    try {
      const { bytes } = await openDirectory(childPath(root, 'data'), (directory) =>
        readData(directory, project.id + '.json'));
      return { ...project, data: bytes };
    } catch (error) {
      if (error.code !== 'ENOENT' || project.dataSchema === taskDataSchema) throw error;
      return project;
    }
  });
}

async function requireUnused(filename) {
  try {
    await fs.lstat(filename);
  } catch (error) {
    if (error.code === 'ENOENT') return;
    throw error;
  }
  throw Object.assign(new Error('Project ID already exists'), { code: 'EEXIST' });
}

async function installProject(root, { id, html, manifest, data }) {
  const appsPath = childPath(root, 'apps');
  const dataPath = childPath(root, 'data');
  await ensureDirectory(appsPath);
  await ensureDirectory(dataPath);
  await openDirectory(appsPath, (apps) => openDirectory(dataPath, async (records) => {
    const destination = childPath(apps, id);
    const filename = id + '.json';
    const dataFile = childPath(records, filename);
    await requireUnused(dataFile);
    await fs.mkdir(destination);
    try {
      await openDirectory(destination, async (project) => {
        await writeNewFile(project, 'index.html', html);
        let dataCreated = false;
        try {
          if (data) {
            await writeNewFile(records, filename, data);
            dataCreated = true;
          }
          // The manifest publishes the project to the workspace list after both files are in place.
          await writeNewFile(project, 'manifest.json', manifest);
        } catch (error) {
          if (dataCreated) await fs.unlink(dataFile);
          await fs.unlink(childPath(project, 'index.html'));
          throw error;
        }
      });
    } catch (error) {
      await fs.rmdir(destination);
      throw error;
    }
  }));
}

async function exportProject(workspace, id, parent) {
  const project = await readTransfer(workspace, id);
  const folderName = id + '-export';
  await withWorkspace(parent, async (root) => {
    const destination = childPath(root, folderName);
    await fs.mkdir(destination, 0o700);
    try {
      await openDirectory(destination, (bundle) => installProject(bundle, project));
    } catch (error) {
      await openDirectory(destination, async (bundle) => {
        for (const name of ['apps', 'data']) {
          await fs.rmdir(childPath(bundle, name)).catch((failure) => {
            if (failure.code !== 'ENOENT') throw failure;
          });
        }
      });
      await fs.rmdir(destination);
      throw error;
    }
  });
  return folderName;
}

async function importProject(source, workspace) {
  const project = await readTransfer(source);
  await withWorkspace(workspace, (root) => installProject(root, project));
  return project.name;
}

module.exports = { exportProject, importProject, pendingStorage, taskRecords, trackTransfer };
