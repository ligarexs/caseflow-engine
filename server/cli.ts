import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createLanServer, listLanAddresses } from './lanServer';

async function main() {
  const host = process.env.HOST || '0.0.0.0';
  const port = Number(process.env.PORT) || 3000;
  const currentDir = path.dirname(fileURLToPath(import.meta.url));
  const distDir = path.resolve(currentDir, '../dist');

  if (!existsSync(path.join(distDir, 'index.html'))) {
    console.warn(
      'Внимание: каталог dist/ не найден. Запустите сначала `npm run lan:build`, чтобы собрать клиент.'
    );
  }

  const handle = await createLanServer({ distDir, host, port });
  const addresses = listLanAddresses();

  console.log(`\nCaseFlow LAN-сервер запущен на порту ${handle.port}`);
  console.log(`Локальный адрес (ноутбук): http://localhost:${handle.port}`);
  if (addresses.length > 0) {
    console.log('Доступные адреса Wi-Fi / LAN для телефонов и ТВ:');
    for (const item of addresses) {
      console.log(`  • [${item.name}] http://${item.address}:${handle.port}`);
    }
  } else {
    console.log('Сетевые интерфейсы IPv4 не обнаружены — проверьте подключение к Wi-Fi.');
  }
  console.log('Нажмите Ctrl+C для остановки сервера.\n');

  const shutdown = () => {
    void handle.close().then(() => process.exit(0));
  };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

void main();
