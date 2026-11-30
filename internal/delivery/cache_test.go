package delivery

import (
	"context"
	"errors"
	"fmt"
	"io"
	"strings"
	"testing"
	"time"

	"github.com/jackc/pgx/v5"

	"github.com/visheshgubrani/clipmux/internal/db"
	"github.com/visheshgubrani/clipmux/internal/storage"
)

func TestALoadThatRacesAnInvalidationIsntKept(t *testing.T) {
	h := &Handler{Now: time.Now}
	h.cache = newCache(h.Now)
	var seen []string
	h.OnCacheLookup(func(table string, hit bool) { seen = append(seen, fmt.Sprintf("%s:%v", table, hit)) })
	loads := 0
	get := func(during func()) {
		_, _ = lookup(h.cache, "output", func() map[string]cached[servedOutput] { return h.cache.outputs }, "out_1", func() (servedOutput, error) {
			loads++
			if during != nil {
				during()
			}
			return servedOutput{Output: db.Output{ID: "out_1", Status: "writing"}}, nil
		})
	}
	get(func() { h.Invalidate("pid_1") }) // the output commits while it loads
	get(nil)
	if loads != 2 {
		t.Fatalf("loads = %d: a value read before an invalidation was cached", loads)
	}
	get(nil)
	if loads != 2 {
		t.Fatalf("loads = %d: a clean load wasn't cached", loads)
	}
	if got := strings.Join(seen, " "); got != "output:false output:false output:true" {
		t.Fatalf("lookups reported %s", got)
	}
}

func TestUnknownIDsAreRememberedBriefly(t *testing.T) {
	now := time.Unix(1_700_000_000, 0)
	h := &Handler{Now: func() time.Time { return now }}
	h.cache = newCache(h.Now)
	loads := 0
	miss := func() error {
		_, err := lookup(h.cache, "route", func() map[string]cached[db.GetRouteRow] { return h.cache.routes }, "pid_new", func() (db.GetRouteRow, error) {
			loads++
			return db.GetRouteRow{}, pgx.ErrNoRows
		})
		return err
	}
	_ = miss()
	if err := miss(); !errors.Is(err, pgx.ErrNoRows) || loads != 1 {
		t.Fatalf("a cached miss: %v after %d loads", err, loads)
	}
	now = now.Add(UnknownTTL + time.Millisecond)
	_ = miss()
	if loads != 2 {
		t.Fatal("an unknown ID was remembered past UnknownTTL")
	}
}

// countingGets counts the reads that reach the store.
type countingGets struct {
	*storage.Filesystem
	gets int
}

func (s *countingGets) Get(ctx context.Context, key string) (io.ReadCloser, error) {
	s.gets++
	return s.Filesystem.Get(ctx, key)
}

// An output's files never change, so its master playlist is read from the
// store once, and an invalidation (a commit, a track) doesn't drop it.
func TestAMasterPlaylistIsReadOnce(t *testing.T) {
	fs, err := storage.OpenFilesystem(t.TempDir(), storage.FilesystemOptions{})
	if err != nil {
		t.Fatal(err)
	}
	ctx := context.Background()
	if err := fs.Put(ctx, "media/ast_1/out_1/master.m3u8", strings.NewReader("#EXTM3U\n")); err != nil {
		t.Fatal(err)
	}
	store := &countingGets{Filesystem: fs}
	h := &Handler{Now: time.Now}
	h.cache = newCache(h.Now)
	for range 2 {
		raw, err := h.cache.master(ctx, store, "ast_1", "out_1")
		if err != nil || raw != "#EXTM3U\n" {
			t.Fatalf("master = %q, %v", raw, err)
		}
		h.Invalidate("pid_1")
	}
	if store.gets != 1 {
		t.Fatalf("store read %d times, want 1", store.gets)
	}
}
