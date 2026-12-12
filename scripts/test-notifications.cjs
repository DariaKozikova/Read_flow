const { app, Notification, shell } = require('electron');
const path = require('node:path');
const fs = require('node:fs');
const appId = 'ua.readingflow.desktop.development';
if (process.platform !== 'win32') {
  console.error('This check is for Windows.');
  app.exit(1);
} else {
  app.setAppUserModelId(appId);
  app
    .whenReady()
    .then(() => {
      const directory = path.join(
        app.getPath('appData'),
        'Microsoft',
        'Windows',
        'Start Menu',
        'Programs',
      );
      const shortcut = path.join(directory, 'ReadingFlow Development.lnk');
      fs.mkdirSync(directory, { recursive: true });
      if (
        !shell.writeShortcutLink(shortcut, 'create', {
          target: process.execPath,
          args: `"${path.resolve('.')}"`,
          cwd: path.resolve('.'),
          description: 'ReadingFlow development',
          appUserModelId: appId,
        })
      ) {
        console.error('Could not register the Start Menu shortcut.');
        app.exit(1);
        return;
      }
      console.log(`Registered ${appId}: ${shortcut}`);
      if (!Notification.isSupported()) {
        console.error('Native notifications are not supported.');
        app.exit(1);
        return;
      }
      const notification = new Notification({
        title: 'ReadingFlow',
        body: 'Перевірка системного нагадування: час дати очам відпочинок.',
      });
      notification.on('show', () => {
        console.log(
          'Windows emitted show; waiting for possible delivery failure.',
        );
        setTimeout(() => {
          console.log(
            'No delivery failure reported. Confirm the banner visually before marking this check passed.',
          );
          app.quit();
        }, 4000);
      });
      notification.on('failed', (_event, error) => {
        console.error(`FAIL: ${error}`);
        app.exit(1);
      });
      notification.on('click', () => app.quit());
      setTimeout(() => notification.show(), 1000);
      setTimeout(() => {
        console.error('No display confirmation within 15 seconds.');
        app.exit(1);
      }, 15000);
    })
    .catch((error) => {
      console.error(error);
      app.exit(1);
    });
}
