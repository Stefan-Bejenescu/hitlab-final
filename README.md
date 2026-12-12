# Hitlab

A board for planning UGC seeding videos for a song, with three Dots that work on it: **Echo** (audio), **Byte** (data and strategy) and **Cut** (video).

```
npm start          # http://localhost:4180
npm test           # end-to-end tests with a stand-in CLI (no model calls)
npm run migrate    # rebuild data/knowledge.db from the old app's data/kb
```

Needs Node 24+. The Dots run through **Claude Code** (`claude`), signed in to your plan. No API key is used, and none reaches the CLI.

## How it fits together
- `public/`: the page. `board.js` is the canvas, `tools.js` the sidebar instruments, `chat.js` the Dots' chat, `cards.js` the label/artist/audience cards.
- `server/main.ts`: routes. `store.ts`: boards and assets in `data/db.json`; saves merge with what a Dot did meanwhile.
- `server/knowledge/`: one SQLite file, `data/knowledge.db`. It holds entities, facts (with basis and source), relations and digests, plus full-text search. `pack()` gives a Dot a token-budgeted brief on an entity. Set `EMBED_URL`/`EMBED_MODEL` (Ollama API) for semantic search, then run `node scripts/embed-facts.ts`.
- `server/agent/`: one turn is one `claude -p` process with only that Dot's tools, served over MCP on 127.0.0.1 with a per-turn token. `tools.ts` holds the tools, `dots.ts` the personas, `recipes/*.md` the jobs the sidebar runs, and `turns.ts` the threads and queue.
- `server/media.ts` + `python/`: song analysis (librosa), footage analysis (OpenCV), sync and rendering (FFmpeg).
- `server/providers/`: Tavily (research; quotes are checked against the page before a fact is filed) and Soundcharts (live numbers, never stored).

## .env
`TAVILY_API_KEY`, `SOUNDCHARTS_*`, optional `FFMPEG`, `FFPROBE`, `MEDIA_PYTHON`, `DOT_MODEL`, `EMBED_URL`, `LAN`/`LAN_KEY`.
