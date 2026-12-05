# Privacy policy

COdo runs on your machine. It does not include analytics, telemetry, crash reporting, or advertising, and it does not create an account or a user profile.

## What leaves your machine

COdo talks to the network only for things you ask it to do:

- **Model providers.** When you configure a provider and send a request, your prompt, the files and context the session includes, and the conversation history go to that provider's API. You choose the provider, the model, and the API key or subscription. Their privacy policy governs what they do with it.
- **Tools and integrations you enable.** If you enable an MCP server, a search provider, a plugin, or a login-based service, requests go to whatever that integration points at.
- **Your own commands.** Anything a session runs, such as `git push` or a curl request, uses the network exactly as that command would outside COdo.

Nothing else is sent. There is no central COdo server collecting usage, and no data is transferred to the project maintainer.

## What is stored on your machine

Sessions, configuration, credentials for the providers you add, and project data live in COdo's config directory and in your project. Credentials are stored locally. You can delete them at any time by removing the config directory or the individual entry.

## Third-party components

COdo is built on OpenCode (MIT) and includes third-party open source libraries and, in the desktop app, an Electron runtime. Each component's own license and privacy terms apply to it. The bundled notices are in NOTICES.md.

## Contact

Open an issue at https://github.com/Mosalah4351/COdo/issues.
