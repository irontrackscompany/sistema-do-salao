const { app, BrowserWindow, Menu, ipcMain, shell } = require('electron');
const path = require('path');

app.commandLine.appendSwitch('no-sandbox');
app.disableHardwareAcceleration();

if (process.env.NODE_ENV !== 'production') console.log('Main process starting...');

// ---------------------------------------------------------
// CONFIGURAÇÃO
// ---------------------------------------------------------

// IMPORTANTE: Altere esta URL para a URL real do seu projeto na Vercel
const PROD_URL = 'https://sistema-do-salao-six.vercel.app'; 
const DEV_URL = 'http://localhost:3000';

if (process.env.NODE_ENV !== 'production') console.log('URLs defined');

// Resolução da Janela
  const WINDOW_CONFIG = {
    width: 1280,
    height: 800,
    minWidth: 1024,
    minHeight: 768,
    center: true,
    show: false, // Inicia oculto para carregar o splash primeiro
    icon: path.join(__dirname, '../public/logo.png'), // Ícone da janela (Windows/Linux)
    webPreferences: {
      nodeIntegration: false,
      contextIsolation: true,
      preload: path.join(__dirname, 'preload.js') 
    },
    backgroundColor: '#ffffff',
    titleBarStyle: 'hiddenInset' // Estilo Mac nativo moderno
  };

if (process.env.NODE_ENV !== 'production') console.log('Window config defined');

let mainWindow;
let splashWindow;

// ---------------------------------------------------------
// FUNÇÕES AUXILIARES
// ---------------------------------------------------------

function createSplashWindow() {
  if (process.env.NODE_ENV !== 'production') console.log('Creating splash window...');
  try {
    splashWindow = new BrowserWindow({
      width: 400,
      height: 400,
      transparent: false,
      frame: false,
      alwaysOnTop: true,
      resizable: false,
      center: true,
      webPreferences: {
        nodeIntegration: true // Necessário para arquivos locais simples
      }
    });
    if (process.env.NODE_ENV !== 'production') console.log('Splash window instance created');

    splashWindow.loadFile(path.join(__dirname, 'pages', 'splash.html'));
    if (process.env.NODE_ENV !== 'production') console.log('Splash window loaded file');
    
    splashWindow.on('closed', () => {
      splashWindow = null;
    });
    if (process.env.NODE_ENV !== 'production') console.log('Splash window created successfully');
  } catch (error) {
    console.error('Error creating splash window:', error);
  }
}

function createMainWindow() {
  if (process.env.NODE_ENV !== 'production') console.log('Creating main window...');
  try {
    mainWindow = new BrowserWindow(WINDOW_CONFIG);
    if (process.env.NODE_ENV !== 'production') console.log('Main window instance created');

    // Define a URL baseada no ambiente
    const startUrl = !app.isPackaged ? DEV_URL : PROD_URL;
    if (process.env.NODE_ENV !== 'production') console.log('Start URL:', startUrl);

    // Carrega a URL
    loadContent(startUrl);

    // Evento: Quando o conteúdo termina de carregar
    mainWindow.once('ready-to-show', () => {
      if (process.env.NODE_ENV !== 'production') console.log('Main window ready to show');
      if (splashWindow) {
        splashWindow.close();
      }
      mainWindow.show();
      mainWindow.focus();
    });

    // Tratamento de falha de carregamento (Offline)
    mainWindow.webContents.on('did-fail-load', (event, errorCode, errorDescription) => {
      if (process.env.NODE_ENV !== 'production') console.log('Falha ao carregar:', errorDescription);
      // Ignora cancelamentos de navegação (ex: redirects)
      if (errorCode === -3) return; 
      
      mainWindow.loadFile(path.join(__dirname, 'pages', 'offline.html'));
    });

    // Abre links externos no navegador padrão e não dentro do app
    mainWindow.webContents.setWindowOpenHandler(({ url }) => {
      if (url.includes('accounts.google.com') || url.includes('/auth/v1') || url.includes('supabase')) {
        return { 
          action: 'allow',
          overrideBrowserWindowOptions: {
            autoHideMenuBar: true,
            parent: mainWindow,
            modal: true, 
          }
        };
      }

      if (url.startsWith('http')) {
        shell.openExternal(url);
        return { action: 'deny' };
      }
      return { action: 'allow' };
    });

    mainWindow.on('closed', () => {
      mainWindow = null;
    });

    setupMenu();
    console.log('Main window created successfully');
  } catch (error) {
    console.error('Error creating main window:', error);
  }
}

// Função para carregar o conteúdo
function loadContent(url) {
  if (process.env.NODE_ENV !== 'production') console.log('Loading content:', url);
  if (!app.isPackaged) {
    // Modo Desenvolvimento: Aguarda o servidor Next.js estar pronto
    mainWindow.loadURL(url).catch((err) => {
      if (process.env.NODE_ENV !== 'production') console.log('Servidor Next.js não está pronto, tentando novamente em 1s...');
      setTimeout(() => loadContent(url), 1000);
    });
  } else {
    // Modo Produção: Carrega direto
    mainWindow.loadURL(url).catch(err => {
      if (process.env.NODE_ENV !== 'production') console.log('Erro ao carregar URL inicial, indo para offline:', err);
      mainWindow.loadFile(path.join(__dirname, 'pages', 'offline.html'));
    });
  }
}

function setupMenu() {
  if (process.env.NODE_ENV !== 'production') console.log('Setting up menu...');
  // Menu Minimalista para Mac
  const template = [
    {
      label: app.name,
      submenu: [
        { role: 'about', label: 'Sobre o Sistema' },
        { type: 'separator' },
        { role: 'services' },
        { type: 'separator' },
        { role: 'hide' },
        { role: 'hideOthers' },
        { role: 'unhide' },
        { type: 'separator' },
        { role: 'quit', label: 'Sair' }
      ]
    },
    {
      label: 'Editar',
      submenu: [
        { role: 'undo' },
        { role: 'redo' },
        { type: 'separator' },
        { role: 'cut' },
        { role: 'copy' },
        { role: 'paste' },
        { role: 'selectAll' }
      ]
    },
    {
      label: 'Visualizar',
      submenu: [
        { role: 'reload', label: 'Recarregar' },
        { role: 'forceReload' },
        ...(process.env.NODE_ENV !== 'production' ? [{ role: 'toggleDevTools' }] : []),
        { type: 'separator' },
        { role: 'resetZoom' },
        { role: 'zoomIn' },
        { role: 'zoomOut' },
        { type: 'separator' },
        { role: 'togglefullscreen' }
      ]
    },
    {
      label: 'Janela',
      submenu: [
        { role: 'minimize' },
        { role: 'zoom' },
        { type: 'separator' },
        { role: 'front' }
      ]
    }
  ];

  const menu = Menu.buildFromTemplate(template);
  Menu.setApplicationMenu(menu);
  if (process.env.NODE_ENV !== 'production') console.log('Menu setup complete');
}

// ---------------------------------------------------------
// CICLO DE VIDA DO APP
// ---------------------------------------------------------

if (process.env.NODE_ENV !== 'production') console.log('Setting up app listeners...');

app.whenReady().then(() => {
  if (process.env.NODE_ENV !== 'production') console.log('App ready callback started');
  createSplashWindow();
  
  // Pequeno delay artificial para garantir que o splash apareça e o app carregue um pouco
  setTimeout(() => {
    if (process.env.NODE_ENV !== 'production') console.log('Timeout finished, creating main window');
    createMainWindow();
  }, 1500);

  app.on('activate', () => {
    if (process.env.NODE_ENV !== 'production') console.log('App activated');
    if (BrowserWindow.getAllWindows().length === 0) {
      createMainWindow();
    }
  });
});

app.on('window-all-closed', () => {
  if (process.env.NODE_ENV !== 'production') console.log('All windows closed');
  if (process.platform !== 'darwin') {
    app.quit();
  }
});

// ---------------------------------------------------------
// IPC (Comunicação entre páginas locais e processo principal)
// ---------------------------------------------------------

ipcMain.on('retry-connection', () => {
  if (process.env.NODE_ENV !== 'production') console.log('Retry connection IPC received');
  const targetUrl = !app.isPackaged ? DEV_URL : PROD_URL;
  loadContent(targetUrl);
});
if (process.env.NODE_ENV !== 'production') console.log('Main process initialization complete');
