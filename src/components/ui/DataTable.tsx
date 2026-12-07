"use client";

import { Box } from "@mui/material";
import {
  DataGrid,
  type GridColDef,
  type GridPaginationModel,
  type GridRowsProp,
} from "@mui/x-data-grid";

type DataTableProps = {
  rows: GridRowsProp;
  columns: GridColDef[];
  loading?: boolean;
  autoHeight?: boolean;
  pageSize?: number;
  rowCount?: number;
  paginationMode?: "client" | "server";
  paginationModel?: GridPaginationModel;
  onPaginationModelChange?: (model: GridPaginationModel) => void;
  onRowDoubleClick?: (id: string) => void;
};

export function DataTable({
  rows,
  columns,
  loading = false,
  autoHeight = true,
  pageSize = 5,
  rowCount,
  paginationMode = "client",
  paginationModel,
  onPaginationModelChange,
  onRowDoubleClick,
}: DataTableProps) {
  return (
    <Box sx={{ width: "100%" }}>
      <DataGrid
        rows={rows}
        columns={columns}
        loading={loading}
        autoHeight={autoHeight}
        disableRowSelectionOnClick
        pageSizeOptions={[5, 10, 25]}
        paginationMode={paginationMode}
        rowCount={rowCount}
        paginationModel={paginationModel}
        onPaginationModelChange={onPaginationModelChange}
        onRowDoubleClick={(params) =>
          onRowDoubleClick?.(String(params.id))
        }
        initialState={
          paginationModel
            ? undefined
            : {
                pagination: { paginationModel: { pageSize, page: 0 } },
              }
        }
        sx={{
          border: 0,
          "& .MuiDataGrid-columnHeaders": {
            bgcolor: "action.hover",
          },
        }}
      />
    </Box>
  );
}
