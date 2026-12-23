//go:build integration

package repository

import (
	"context"
	"fmt"
	"testing"
	"time"

	"github.com/Wei-Shaw/sub2api/internal/service"
	"github.com/stretchr/testify/require"
)

func upstreamAccount(t *testing.T, name string) int64 {
	t.Helper()
	var id int64
	require.NoError(t, integrationDB.QueryRow(`INSERT INTO accounts(name,platform,type) VALUES($1,'openai','apikey') RETURNING id`, name).Scan(&id))
	return id
}

func TestUpstreamSupplier(t *testing.T) {
	ctx := context.Background()
	s := service.NewUpstreamService(NewUpstreamRepository(integrationDB))
	name := fmt.Sprintf("yf-%d", time.Now().UnixNano())
	a, b, c, d := upstreamAccount(t, name), upstreamAccount(t, name), upstreamAccount(t, name), upstreamAccount(t, name)
	save := func(n string, ids ...int64) (int64, error) {
		return s.Save(ctx, 0, service.SupplierInput{Name: n, AccountIDs: ids})
	}
	_, err := save(name)
	require.Error(t, err)
	id, err := save(" "+name+" ", c, b, a, a)
	require.NoError(t, err)
	list, err := s.Suppliers(ctx, id)
	require.NoError(t, err)
	require.Len(t, list, 1)
	require.Equal(t, name, list[0].Name)
	require.Len(t, list[0].Accounts, 3)
	_, err = save("YF"+name[2:], d)
	require.ErrorIs(t, err, service.ErrSupplierConflict)
	options, err := s.Options(ctx, name, 0, 1, 2)
	require.NoError(t, err)
	require.Len(t, options, 1)
	options, err = s.Options(ctx, name, id, 2, 2)
	require.NoError(t, err)
	require.Len(t, options, 2)
	errs := make(chan error, 2)
	for _, suffix := range []string{"X", "Y"} {
		go func() { _, e := save(name+suffix, d); errs <- e }()
	}
	e1, e2 := <-errs, <-errs
	require.NotEqual(t, e1 == nil, e2 == nil)
	edit := service.SupplierInput{Version: 1, Name: name + " changed", AccountIDs: []int64{a, d}}
	_, err = s.Save(ctx, id, edit)
	require.ErrorIs(t, err, service.ErrSupplierConflict)
	list, err = s.Suppliers(ctx, id)
	require.NoError(t, err)
	require.Equal(t, name, list[0].Name)
	require.Len(t, list[0].Accounts, 3)
	edit.AccountIDs = []int64{a, b}
	_, err = s.Save(ctx, id, edit)
	require.NoError(t, err)
	_, err = s.Save(ctx, id, edit)
	require.ErrorIs(t, err, service.ErrSupplierConflict)
	_, err = save(name+" reuse", c)
	require.NoError(t, err)
	_, err = integrationDB.Exec(`UPDATE accounts SET deleted_at=now() WHERE id=$1`, b)
	require.NoError(t, err)
	list, err = s.Suppliers(ctx, id)
	require.NoError(t, err)
	require.Len(t, list[0].Accounts, 1)
	edit.Version = 2
	_, err = s.Save(ctx, id, edit)
	require.Error(t, err)
}
