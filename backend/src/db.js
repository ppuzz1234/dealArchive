/* DB 어댑터 — DATABASE_URL 이 있으면 Postgres(pg 풀, 운영 Supabase), 없으면 PGlite(내장 Postgres, 로컬 파일).
   두 드라이버 모두 같은 SQL과 같은 { rows } 결과 형태를 쓰므로 라우트는 드라이버를 의식하지 않는다. */
import "dotenv/config";
import path from "node:path";
import fs from "node:fs";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DATABASE_URL = process.env.DATABASE_URL || "";

/* DB_SCHEMA — 테이블을 둘 스키마. 비워 두면 접속 계정의 기본 스키마(보통 public)를 쓴다.
   다른 서비스와 같은 DB를 쓸 때(운영: Barbell 의 Supabase) 이 값으로 테이블을 분리한다.
   search_path 를 이 스키마 하나로만 잡으므로, 이름을 한정하지 않은 모든 SQL(db:reset 의 drop 포함)이 이 스키마 안에서만 동작한다. */
const SCHEMA = (process.env.DB_SCHEMA || "").trim();
if (SCHEMA && !/^[a-z_][a-z0-9_]*$/.test(SCHEMA)) {
  throw new Error(`DB_SCHEMA 값이 올바르지 않습니다: "${SCHEMA}" (영문 소문자·숫자·밑줄만, 숫자로 시작 불가)`);
}
const SET_PATH = SCHEMA ? `set search_path to "${SCHEMA}"` : "";

let driver;

if (DATABASE_URL) {
  const pg = (await import("pg")).default;
  const isLocal = /@(localhost|127\.0\.0\.1)[:/]/.test(DATABASE_URL);
  const pool = new pg.Pool({
    connectionString: DATABASE_URL,
    ssl: isLocal ? false : { rejectUnauthorized: false },
    max: 5,
  });
  // 풀이 새 연결을 열 때마다 search_path 를 잡는다. Session pooler 는 연결마다 세션이 유지된다.
  // 설정이 끝난 뒤에 쿼리를 보내도록 연결별로 그 완료를 기억해 두고 기다린다
  // (한 연결에 쿼리를 겹쳐 보내는 방식은 pg 9 에서 없어진다).
  const ready = new WeakMap();
  if (SET_PATH) pool.on("connect", (client) => ready.set(client, client.query(SET_PATH)));
  const withClient = async (fn) => {
    const client = await pool.connect();
    try {
      await ready.get(client);
      return await fn(client);
    } finally {
      client.release();
    }
  };
  driver = {
    kind: "postgres",
    schema: SCHEMA,
    query: (text, params) => withClient((c) => c.query(text, params)),
    exec: (sql) => withClient((c) => c.query(sql)),
    close: () => pool.end(),
    tx: (fn) =>
      withClient(async (client) => {
        try {
          await client.query("begin");
          const out = await fn({ query: (t, p) => client.query(t, p) });
          await client.query("commit");
          return out;
        } catch (e) {
          await client.query("rollback");
          throw e;
        }
      }),
  };
} else {
  const { PGlite } = await import("@electric-sql/pglite");
  const dataDir = process.env.PGLITE_DIR || path.resolve(__dirname, "../.data/pglite");
  fs.mkdirSync(path.dirname(dataDir), { recursive: true });
  const db = new PGlite(dataDir);
  await db.waitReady;
  if (SET_PATH) await db.exec(SET_PATH); // PGlite 는 연결이 하나라 한 번이면 된다
  driver = {
    kind: "pglite",
    schema: SCHEMA,
    dataDir,
    query: (text, params) => db.query(text, params),
    exec: (sql) => db.exec(sql),
    close: () => db.close(),
    tx:(fn) => db.transaction((t) => fn({ query: (q, p) => t.query(q, p) })),
  };
}

export const db = driver;
export const query = (text, params) => driver.query(text, params);
