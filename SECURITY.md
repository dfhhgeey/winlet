# Security Policy / Политика безопасности

## Supported Versions / Поддерживаемые версии

Only the latest `1.x` release of **Winlet** receives security fixes and updates.
Обновления и исправления безопасности выпускаются только для последней версии `1.x`.

## Reporting a Vulnerability / Как сообщить об уязвимости

Please **do not** open a public issue for security vulnerabilities. Report them privately via GitHub Security Advisories:
https://github.com/dfhhgeey/winlet/security/advisories/new

Пожалуйста, **не публикуйте** уязвимости в открытых Issues. Используйте приватную форму GitHub Security Advisories:
https://github.com/dfhhgeey/winlet/security/advisories/new

## Windows SmartScreen & Unsigned Binaries / Предупреждения SmartScreen

Official release installers and portable builds are not signed with a paid EV code-signing certificate, so Windows SmartScreen may show an unrecognized app warning on first launch. You can verify the SHA-256 digest listed on the GitHub Releases page or build directly from source:

```powershell
pnpm install
pnpm tauri build
```

## Local Network Services / Локальные сервисы

- **AI Agents hook** listens strictly on loopback (`127.0.0.1:17825`).
- **Phone LAN Bridge** is disabled by default and only starts on your private network when manually enabled inside the **Phone** tab.
