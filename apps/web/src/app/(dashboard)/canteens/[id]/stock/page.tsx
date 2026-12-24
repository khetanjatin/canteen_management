import { StockWorkspacePanel } from '@/components/workspace/stock-workspace-panel';
import { loadStockPageData } from '@/lib/workspace/page-loader';

export default async function CanteenStockPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { id } = await params;
  const initialData = await loadStockPageData(await searchParams, id);
  return (
    <StockWorkspacePanel
      key={initialData.canteen.id}
      initialData={initialData}
      routeMode="per_canteen"
    />
  );
}
