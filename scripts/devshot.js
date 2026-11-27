'use strict';

/**
 * Отладочный хук (включается переменной окружения STILUS_SHOT).
 * Открывает окно, при необходимости выполняет сценарий из файла,
 * сохраняет скриншот и закрывает приложение.
 */
module.exports = function attach({ win, app, fs }) {
  const shotPath = process.env.STILUS_SHOT;
  if (!shotPath) return;

  win.webContents.on('did-finish-load', async () => {
    const wait = (ms) => new Promise((r) => setTimeout(r, ms));
    win.webContents.on('console-message', (_e, level, message, line, source) => {
      console.log('CONSOLE[' + level + '] ' + message + ' (' + source + ':' + line + ')');
    });
    await wait(Number(process.env.STILUS_SHOT_DELAY || 6000));

    const evalFile = process.env.STILUS_EVAL_FILE;
    if (evalFile) {
      try {
        const code = fs.readFileSync(evalFile, 'utf8');
        const result = await win.webContents.executeJavaScript(code, true);
        console.log('EVAL_RESULT ' + JSON.stringify(result));
      } catch (err) {
        console.log('EVAL_ERROR ' + err.message);
      }
      await wait(Number(process.env.STILUS_EVAL_DELAY || 1500));
    }

    try {
      const image = await win.webContents.capturePage();
      fs.writeFileSync(shotPath, image.toPNG());
      console.log('SHOT_SAVED ' + shotPath);
    } catch (err) {
      console.log('SHOT_ERROR ' + err.message);
    }
    // app.exit обходит обработчик закрытия с диалогом о несохранённых изменениях
    app.exit(0);
  });
};
