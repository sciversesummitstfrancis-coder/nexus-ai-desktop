pub mod migrations;
pub mod models;

use rusqlite::Connection;
use std::path::Path;

pub struct Db {
    pub conn: Connection,
}

impl Db {
    pub fn open(path: &Path) -> Result<Self, rusqlite::Error> {
        let conn = Connection::open(path)?;
        conn.execute_batch(
            "PRAGMA journal_mode=WAL;
             PRAGMA foreign_keys=ON;
             PRAGMA busy_timeout=5000;
             PRAGMA synchronous=NORMAL;
             PRAGMA cache_size=-1024;
             PRAGMA temp_store=FILE;
             PRAGMA mmap_size=0;
             PRAGMA wal_autocheckpoint=200;",
        )?;
        migrations::run(&conn)?;
        Ok(Self { conn })
    }
}
