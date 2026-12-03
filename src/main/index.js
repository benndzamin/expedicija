const { app, BrowserWindow, Menu, ipcMain, screen } = require("electron");
const { join } = require("node:path");
const { is } = require("@electron-toolkit/utils");

const icon = join(__dirname, "../../resources/icon.png");

Menu.setApplicationMenu(null);

let mainWindow = null;
let driverWindow = null;

function loadRenderer(win, hash) {
  if (is.dev && process.env["ELECTRON_RENDERER_URL"]) {
    win.loadURL(process.env["ELECTRON_RENDERER_URL"] + (hash ? `#${hash}` : ""));
  } else {
    win.loadFile(join(__dirname, "../renderer/index.html"), hash ? { hash } : {});
  }
}

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1680,
    height: 1000,
    minWidth: 1366,
    minHeight: 860,
    show: false,
    autoHideMenuBar: true,
    backgroundColor: "#ECE9D8",
    icon,
    webPreferences: {
      preload: join(__dirname, "../preload/index.js"),
      sandbox: false,
    },
  });

  mainWindow.once("ready-to-show", () => {
    mainWindow.show();
  });

  // Zatvaranje glavnog prozora zatvara i ekran za vozača.
  mainWindow.on("closed", () => {
    mainWindow = null;
    if (driverWindow && !driverWindow.isDestroyed()) driverWindow.close();
  });

  loadRenderer(mainWindow);
}

// Ekran za vozača: na drugom monitoru preko cijelog ekrana, a ako postoji
// samo jedan monitor (razvoj) - običan prozor.
function createDriverWindow(hash = "vozac") {
  const primary = screen.getPrimaryDisplay();
  const secondary = screen.getAllDisplays().find((d) => d.id !== primary.id);

  const bounds = secondary
    ? secondary.bounds
    : { width: 1024, height: 768 };

  driverWindow = new BrowserWindow({
    ...bounds,
    show: false,
    fullscreen: !!secondary,
    frame: !secondary,
    autoHideMenuBar: true,
    backgroundColor: "#ffffff",
    title: "Ekspedicija - vozač",
    icon,
    webPreferences: {
      autoplayPolicy: "no-user-gesture-required",
      // Skeniranje ne smije usporiti kad je fokus na prozoru operatera.
      backgroundThrottling: false,
      preload: join(__dirname, "../preload/index.js"),
      sandbox: false,
    },
  });

  driverWindow.once("ready-to-show", () => {
    driverWindow.show();
  });

  driverWindow.on("closed", () => {
    driverWindow = null;
  });

  loadRenderer(driverWindow, hash);
}

// Dugme "Skeniraj QR kod" kod operatera: pokreće skeniranje na ekranu za
// vozača (ako je u međuvremenu zatvoren, otvara ga ponovo).
ipcMain.on("otvori-vozaca", () => {
  if (driverWindow && !driverWindow.isDestroyed()) {
    driverWindow.show();
    driverWindow.focus();
    driverWindow.webContents.send("operater->vozac", { type: "skeniraj" });
    return;
  }
  createDriverWindow("vozac-skeniraj");
});

ipcMain.on("zatvori-vozaca", () => {
  if (driverWindow && !driverWindow.isDestroyed()) driverWindow.close();
});

ipcMain.on("vozac->operater", (_event, msg) => {
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send("vozac->operater", msg);
  }
});

ipcMain.on("operater->vozac", (_event, msg) => {
  if (driverWindow && !driverWindow.isDestroyed()) {
    driverWindow.webContents.send("operater->vozac", msg);
  }
});

app.whenReady().then(() => {
  createWindow();
  // Ekran za vozača se otvara odmah uz ekspediciju (početni ekran s logom).
  createDriverWindow();

  app.on("activate", () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createWindow();
    }
  });
});

app.on("window-all-closed", () => {
  if (process.platform !== "darwin") {
    app.quit();
  }
});
