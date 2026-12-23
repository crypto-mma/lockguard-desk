// Wallets entered on the screen, kept in the ledger database so watching survives a restart.
// Holds validated 56-character G... public addresses and nothing else.

export class WatchStore {
  constructor(db) {
    db.exec('CREATE TABLE IF NOT EXISTS watched_wallets (id INTEGER PRIMARY KEY AUTOINCREMENT, public_key TEXT NOT NULL UNIQUE)');
    this.stmtList = db.prepare('SELECT public_key FROM watched_wallets ORDER BY id');
    this.stmtAdd = db.prepare('INSERT OR REPLACE INTO watched_wallets (public_key) VALUES (?)');
    this.stmtRemove = db.prepare('DELETE FROM watched_wallets WHERE public_key = ?');
  }

  /** Oldest first; entering a wallet again moves it to the end. */
  list() {
    return this.stmtList.all().map((row) => row.public_key);
  }

  add(publicKey) {
    this.stmtAdd.run(publicKey);
  }

  remove(publicKey) {
    return this.stmtRemove.run(publicKey).changes > 0;
  }
}
