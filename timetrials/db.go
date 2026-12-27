package timetrials

import (
	"database/sql"
	"sync"

	"encore.dev/storage/sqldb"

	"encore.app/shared"
	"encore.app/timetrials/sqlc"
)

// db is this service's handle on the shared "lightwing" database.
var db = sqldb.Named("lightwing")

func init() {
	shared.RegisterDB(&db)
}

var (
	stdMu   sync.Mutex
	stdPool *sql.DB
)

func std() *sql.DB {
	stdMu.Lock()
	defer stdMu.Unlock()
	if stdPool == nil {
		connStr := sqldb.RegisterStdlibDriver(db)
		pool, err := sql.Open("encore", connStr)
		if err != nil {
			panic("timetrials: open stdlib db: " + err.Error())
		}
		stdPool = pool
	}
	return stdPool
}

func resetStdPool() {
	stdMu.Lock()
	defer stdMu.Unlock()
	if stdPool != nil {
		_ = stdPool.Close()
		stdPool = nil
	}
}

func q() *sqlc.Queries {
	return sqlc.New(std())
}
