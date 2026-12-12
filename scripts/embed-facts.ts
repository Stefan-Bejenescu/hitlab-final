// Fills the optional semantic vectors for every fact that has none. Needs EMBED_URL (an Ollama-compatible server).
import { kb } from "../server/knowledge/db.ts";
import { embedFacts, embeddingsOn } from "../server/knowledge/embed.ts";
if (!embeddingsOn()) { console.log("Set EMBED_URL (and EMBED_MODEL) in .env first."); process.exit(1); }
const ids = (kb().prepare("SELECT id FROM fact WHERE id NOT IN (SELECT fact FROM embedding)").all() as any[]).map((r) => r.id);
console.log(`Embedding ${ids.length} facts…`);
for (let i = 0; i < ids.length; i += 512) { await embedFacts(ids.slice(i, i + 512)); console.log(Math.min(ids.length, i + 512)); }
