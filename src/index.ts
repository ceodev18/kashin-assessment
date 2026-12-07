import { buildApp } from "./app.js";
import { openDatabase } from "./db/client.js";

const port = Number(process.env.PORT ?? 3000);
const dbPath = process.env.DATABASE_PATH ?? "data/minipay.sqlite";
const db = openDatabase(dbPath);
const app = await buildApp({ db, logger: true });
await app.listen({ port, host: "127.0.0.1" });
