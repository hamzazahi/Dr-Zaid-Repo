import { TablePagination } from '@mui/material';
import { colors } from '../../theme/theme';

// The pager that sits under a long table. Takes the object usePagedRows
// returns, so a page wires it up in one line and every table behaves the same.
export default function TablePager({ pager, label = 'Rows per page' }) {
  if (pager.total <= pager.rowsPerPage && pager.page === 0) return null;
  return (
    <TablePagination
      component="div"
      count={pager.total}
      page={pager.page}
      rowsPerPage={pager.rowsPerPage}
      onPageChange={pager.onPageChange}
      onRowsPerPageChange={pager.onRowsPerPageChange}
      rowsPerPageOptions={[25, 50, 100]}
      labelRowsPerPage={label}
      sx={{
        borderTop: `1px solid ${colors.border}`,
        '& .MuiTablePagination-toolbar': { minHeight: 48 },
        '& .MuiTablePagination-selectLabel, & .MuiTablePagination-displayedRows': {
          fontSize: '0.8rem', color: colors.textSecondary, margin: 0,
        },
      }}
    />
  );
}
