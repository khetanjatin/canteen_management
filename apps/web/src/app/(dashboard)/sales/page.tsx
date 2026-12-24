import { SalesWorkspacePanel } from '@/components/workspace/sales-workspace-panel';
import { loadSalesPageData } from '@/lib/workspace/page-loader';

export default async function SalesPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const initialData = await loadSalesPageData(await searchParams);
  return (
    <SalesWorkspacePanel key={initialData.canteen.id} initialData={initialData} routeMode="flat" />
  );
}
