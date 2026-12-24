import { SalesWorkspacePanel } from '@/components/workspace/sales-workspace-panel';
import { loadSalesPageData } from '@/lib/workspace/page-loader';

export default async function CanteenSalesPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { id } = await params;
  const initialData = await loadSalesPageData(await searchParams, id);
  return (
    <SalesWorkspacePanel
      key={initialData.canteen.id}
      initialData={initialData}
      routeMode="per_canteen"
    />
  );
}
