/** debuggerから実mainへ注入する。関数外の値には依存せず、配布アプリ内の依存を使う。 */
export function prepareRecordingMain(require, { origin, observePreviews = false }) {
  const { app, session } = require('electron');
  // 内蔵版が先に初期化されても、アプリが npm 版の Agent を設定することを確認する。
  void fetch('data:,initialize-native-dispatcher');
  const { Agent, MockAgent, getGlobalDispatcher, setGlobalDispatcher } = require('undici');
  const agent = new MockAgent();
  agent.disableNetConnect();
  agent
    .get('https://live.nicovideo.jp')
    .intercept({ path: '/watch/lv42', method: 'GET' })
    .reply(302, '', { headers: { location: `${origin}/watch` } })
    .persist();
  setGlobalDispatcher(agent);
  const counts = { watch: 0, segments: 0 };
  const localOrigins = new Set([new URL(origin).origin]);
  globalThis.__nlrTest.allowNetworkOrigin = (url) => localOrigins.add(new URL(url).origin);
  globalThis.__nlrTest.agent = agent;
  globalThis.__nlrTest.networkDispatches = counts;

  // パッケージ状態は維持する。自動更新だけは通信を始めさせず、本番キャッシュにも触れない。
  const { autoUpdater } = require('electron-updater');
  autoUpdater.checkForUpdates = async () => null;
  autoUpdater.quitAndInstall = () => {
    throw new Error('Unexpected update installation');
  };
  app.setPath('userData', process.env.NLR_USER_DATA);
  app.whenReady().then(() => {
    // bootstrap 前に通信先を制限する。Dispatcher を再設定すると本体の fetch の配線ミスを見逃す。
    const real = getGlobalDispatcher();
    if (!(real instanceof Agent)) throw new Error('main が npm 版 Agent を設定していません');
    const dispatch = real.dispatch.bind(real);
    real.dispatch = (options, handler) => {
      if (!localOrigins.has(String(options.origin))) return agent.dispatch(options, handler);
      if (options.path === '/watch') counts.watch += 1;
      if (options.path.startsWith('/segment-')) counts.segments += 1;
      return dispatch(options, handler);
    };
    session.defaultSession.webRequest.onBeforeRequest((details, callback) => {
      const protocol = new URL(details.url).protocol;
      callback({ cancel: !['file:', 'data:', 'devtools:'].includes(protocol) });
    });
  });

  // 応答を差し替えず、rendererの購読・解除が実IPCへ届いた順序を記録する。
  if (observePreviews) {
    const { BrowserWindow, ipcMain } = require('electron');
    const handle = ipcMain.handle;
    globalThis.__nlrTest.previewRequests = [];
    globalThis.__nlrTest.events = new (require('node:events').EventEmitter)();
    ipcMain.handle = function (channel, listener) {
      if (channel !== 'recording:preview') return handle.call(this, channel, listener);
      return handle.call(this, channel, (event, ...args) => {
        const result = listener(event, ...args);
        // 初回描画とウィンドウの表示は前後する。非表示中の要求は本体が購読を受け付けない。
        const window = BrowserWindow.fromWebContents(event.sender);
        const shown = !!window && window.isVisible() && !window.isMinimized();
        globalThis.__nlrTest.previewRequests.push({ visible: args[1], shown });
        globalThis.__nlrTest.events.emit('preview');
        return result;
      });
    };
  }
}
