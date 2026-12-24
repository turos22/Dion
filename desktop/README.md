# Dion desktop (Wails v3)

Embute o build de `web/` e guarda o token de renovação no chaveiro do SO
(serviço `dion`, usuário `renovacao`). A URL do servidor fica em
`$XDG_CONFIG_HOME/dion/desktop.json` (Linux) ou `%AppData%\dion\desktop.json`
(Windows); sem ela, o app pede a URL na primeira abertura.

Pré-requisitos (Linux): `gtk4-devel`, `webkitgtk6.0-devel`, `wails3`.

```bash
wails3 build      # ou: wails3 task build → bin/dion-desktop
```

## CORS

O servidor precisa aceitar a origem do webview em `DION_ORIGENS_PERMITIDAS`:

- Linux/macOS: `wails://localhost`
- Windows: `http://wails.localhost`
