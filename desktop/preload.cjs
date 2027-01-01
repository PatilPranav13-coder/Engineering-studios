const { contextBridge, ipcRenderer } = require("electron");
contextBridge.exposeInMainWorld("desktop", {
  aiModels: () => ipcRenderer.invoke("ai-models"),
  aiGenerate: (input) => ipcRenderer.invoke("ai-generate", input),
  aiCancel: () => ipcRenderer.invoke("ai-cancel"),
  updates: () => ipcRenderer.invoke("updates"),
  recoveries: () => ipcRenderer.invoke("recovery-list"),
  recover: (id) => ipcRenderer.invoke("recovery-read", id),
  checkpoint: (id, text) => ipcRenderer.invoke("recovery-write", id, text),
  forget: (id) => ipcRenderer.invoke("recovery-forget", id),
  open: () => ipcRenderer.invoke("open"),
  geometry: () => ipcRenderer.invoke("geometry"),
  save: (data, key, name, step = false, occupied = []) =>
    ipcRenderer
      .invoke("save", data, key, name, step, occupied)
      .then((result) => {
        if (result?.error) throw Error(result.error);
        return result;
      }),
  study: (step, settings, progress) => {
    const listener = (_, message) => progress(message);
    ipcRenderer.on("study-status", listener);
    return ipcRenderer
      .invoke("study", step, settings)
      .finally(() => ipcRenderer.removeListener("study-status", listener));
  },
  cancelStudy: () => ipcRenderer.invoke("cancel-study"),
  discard: () => ipcRenderer.invoke("discard"),
  fullscreen: () => ipcRenderer.invoke("fullscreen"),
});
