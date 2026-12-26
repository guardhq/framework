# Contributing
Thanks for wanting to contribute to `@guardhq/framework`! Bug fixes, docs changes and new ideas are all welcome.

If you have a question, ask in the [support server](https://discord.gg/invite/vamQMmYBNN). For bugs and feature requests, open an [issue on GitHub](https://github.com/guardhq/framework/issues).


## Getting Started
You need Node.js 22.13+ and pnpm 11.
```bash
git clone https://github.com/guardhq/framework.git
cd framework
pnpm install
```

### Available Scripts
| Command              | Description                                                |
| -------------------- | ---------------------------------------------------------- |
| `pnpm build`         | Builds `src/` into `build/` (ESM, CommonJS and types).     |
| `pnpm typecheck`     | Type checks `src/` and `tests/`, including the type tests. |
| `pnpm lint`          | Runs ESLint.                                               |
| `pnpm test`          | Builds and runs the unit tests.                            |
| `pnpm check:package` | Checks the package can be imported from ESM and CommonJS.  |
| `pnpm dev`           | Runs the example bot in `tests/` straight from `src/`.     |

Run the type checker, linter and tests before you open a pull request.


### Running the Example Bot
`pnpm dev` needs a bot token in a `.env` file in the project root:
```env
DISCORD_TOKEN=your-bot-token
DEV_GUILD_ID=your-test-server-id # Optional, registers the example slash commands there
```


## Project Structure
```bash
src/
├── core/        # FrameworkClient, FrameworkError, and MemoryCooldownStore
├── modules/     # Loading, reloading, and running each kind of component
├── runtime/     # createBot(), createShards(), the shard helpers, and bot modules
├── builders/    # SlashCommand(), Component(), Listener(), and the other builders
├── extensions/  # The built-in Message extension
├── types/       # Public types
└── utils/       # Validation, replies, checks, and file helpers

tests/
├── unit/        # Unit tests using node:test, run against the build
├── fixtures/    # A bot that the sharding tests run as real processes
├── types/       # Type tests checked by pnpm typecheck
└── index.ts     # Example bot used by pnpm dev
```


## Guidelines
- **Never crash the bot:** Errors from a bot's own code should end up on an `error` event, not as an unhandled rejection.
- **No logging:** Use `emitDebug()` or `emitClientError()` instead of `console` in `src/`. The exceptions are `console.error` when nothing listens for errors, and `createBot()` and `createShards()`, which log to `console` unless they get a `logger`. `ModuleStore` and `DiscordStore` only use the logger they are given.
- **Errors have codes:** Add the message to `src/core/FrameworkError.ts` and throw a `FrameworkError`, or a `FrameworkTypeError` for invalid options.
- **Private internals:** Keep `FrameworkClient`'s internals in `#private` fields, so subclasses can use any name.
- **Test your changes:** Add tests for bug fixes and new behavior. `tests/unit/helpers.js` has helpers to write component files to a temp folder and fake interactions.
- **Update the docs:** Update `README.md` and `CHANGELOG.md`, with a migration note for breaking changes.


## Pull Requests
- Branch off `master` and keep each PR focused on one change.
- Add tests and update documentation where needed.
- Run the checks before pushing:
  ```bash
  pnpm typecheck && pnpm lint && pnpm test
  ```
- Fill in the PR template, and say what changed and why.
