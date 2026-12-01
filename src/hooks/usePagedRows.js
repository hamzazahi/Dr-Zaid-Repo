import { useMemo, useState } from 'react';

// Show a page of rows at a time.
//
// Every table in the app rendered every row it had. With a few records that is
// invisible; with a real clinic's history it is not - 600 invoices took nearly
// three seconds to put on screen, which is what "clicking takes time" was.
// The browser has to build and lay out a DOM node for every cell before it can
// paint anything, so the cost grows with the clinic.
export const usePagedRows = (rows, initialPerPage = 25) => {
  const [page, setPage] = useState(0);
  const [rowsPerPage, setRowsPerPage] = useState(initialPerPage);
  const total = rows.length;

  // Filtering or searching returns to the first page: staying on page 7 of a
  // list that now has two entries shows an empty table. Adjusting during
  // render rather than in an effect avoids a second render pass.
  const [seenTotal, setSeenTotal] = useState(total);
  if (seenTotal !== total) {
    setSeenTotal(total);
    setPage(0);
  }

  // Guard a page that no longer exists (rows removed while paging).
  const lastPage = Math.max(0, Math.ceil(total / rowsPerPage) - 1);
  const safePage = Math.min(page, lastPage);

  const paged = useMemo(
    () => rows.slice(safePage * rowsPerPage, safePage * rowsPerPage + rowsPerPage),
    [rows, safePage, rowsPerPage],
  );

  return {
    paged,
    total,
    page: safePage,
    rowsPerPage,
    onPageChange: (_e, next) => setPage(next),
    onRowsPerPageChange: (e) => { setRowsPerPage(parseInt(e.target.value, 10)); setPage(0); },
  };
};
