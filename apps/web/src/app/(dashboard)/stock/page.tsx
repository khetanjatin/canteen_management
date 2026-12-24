import { StockWorkspacePanel } from '@/components/workspace/stock-workspace-panel';
import { loadStockPageData } from '@/lib/workspace/page-loader';

export default async function StockPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const initialData = await loadStockPageData(await searchParams);
  return (
    <StockWorkspacePanel key={initialData.canteen.id} initialData={initialData} routeMode="flat" />
  );
}
