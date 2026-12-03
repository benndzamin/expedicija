const { contextBridge, ipcRenderer } = require("electron");

function subscribe(channel, cb) {
  const listener = (_event, msg) => cb(msg);
  ipcRenderer.on(channel, listener);
  return () => ipcRenderer.removeListener(channel, listener);
}

contextBridge.exposeInMainWorld("api", {
  // Operater -> glavni proces
  otvoriVozaca: () => ipcRenderer.send("otvori-vozaca"),
  zatvoriVozaca: () => ipcRenderer.send("zatvori-vozaca"),
  posaljiVozacu: (msg) => ipcRenderer.send("operater->vozac", msg),
  naPorukuVozaca: (cb) => subscribe("vozac->operater", cb),
  // Ekran za vozača
  posaljiOperateru: (msg) => ipcRenderer.send("vozac->operater", msg),
  naPorukuOperatera: (cb) => subscribe("operater->vozac", cb),
});
