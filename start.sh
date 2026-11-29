#!/usr/bin/env bash
# Запуск Stilus на Linux и macOS.
#
# Это пара к start.bat: сама программа от системы не зависит, различается
# только способ запуска. Здесь ничего не копируется и не чинится — на Linux
# обходных путей Windows (кириллица в пути, ELECTRON_RUN_AS_NODE) не нужно,
# а `--no-sandbox` scripts/launch.js добавляет сам.
#
# Если файл пришёл без права на выполнение (git на Windows его не хранит):
#   chmod +x start.sh

set -u

cd "$(dirname "$0")" || exit 1

if ! command -v node >/dev/null 2>&1; then
  echo "Не найден Node.js. Поставьте его: https://nodejs.org" >&2
  echo "В дистрибутивах: apt install nodejs npm | dnf install nodejs | pacman -S nodejs npm" >&2
  exit 1
fi

if [ ! -d node_modules/electron ]; then
  echo "Electron не установлен. Выполните в папке проекта:" >&2
  echo "  npm install" >&2
  exit 1
fi

exec node scripts/launch.js "$@"
