const prefix = "fukan-search-";

async function remove(root: FileSystemDirectoryHandle, name: string) {
  for (let attempt = 0; ; attempt++) {
    try {
      await root.removeEntry(name);
      return;
    } catch (error) {
      if (error instanceof DOMException && error.name === "NotFoundError")
        return;
      if (attempt === 8) throw error;
      await new Promise((resolve) => setTimeout(resolve, 150));
    }
  }
}

async function recover() {
  if (!navigator.storage?.getDirectory || !navigator.locks) return;
  const root = await navigator.storage.getDirectory();
  for await (const name of root.keys()) {
    if (
      !name.startsWith(prefix) ||
      !/^[0-9a-f-]{36}\.tmp$/.test(name.slice(prefix.length))
    )
      continue;
    await navigator.locks.request(name, { ifAvailable: true }, async (lock) => {
      if (lock) await remove(root, name);
    });
  }
}

void recover().catch((error) =>
  console.warn("Could not clear interrupted searches", error),
);

export async function withDiskFile(
  run: (file: FileSystemFileHandle) => Promise<void>,
) {
  if (!navigator.storage?.getDirectory || !navigator.locks)
    throw Error("Disk search requires browser storage on HTTPS or localhost.");
  const name = prefix + crypto.randomUUID() + ".tmp";
  const root = await navigator.storage.getDirectory();
  await navigator.locks.request(name, async () => {
    const file = await root.getFileHandle(name, { create: true });
    try {
      await run(file);
    } finally {
      await remove(root, name);
    }
  });
}
