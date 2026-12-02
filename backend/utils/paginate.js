export async function fetchAllRows(query, pageSize = 1000) {
  const rows = [];
  let start = 0;

  while (true) {
    const { data, error } = await query.range(start, start + pageSize - 1);
    if (error) throw error;
    rows.push(...data);
    if (data.length < pageSize) return rows;
    start += pageSize;
  }
}
